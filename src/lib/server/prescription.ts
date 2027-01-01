import 'server-only';
import type { TransactionScope } from '@/application/ports/transaction-manager';
import { AuditEvent } from '@/domain/audit/audit-event';
import { type Clinic, isClinicInfoComplete } from '@/domain/clinic/clinic';
import type { PrescriptionSignatureRepository } from '@/domain/clinical/clinical-repositories';
import {
  EMPTY_PRESCRIPTION_MESSAGE,
  NursingPrescription,
  type PrescriptionContent,
} from '@/domain/clinical/nursing-prescription';
import { prescriberMatchesCertificateHolder } from '@/domain/clinical/prescription-signature';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/shared/errors';
import { getRepositories } from '@/infrastructure/container';
import { sessionActor } from '@/lib/audit-actor';
import { assertClinicalResourceAccessible } from '@/lib/auth/clinical-resource-scope';
import type { Session } from '@/lib/auth/session';
import {
  sessionScope,
  writeClinicId,
  writeScope,
} from '@/lib/auth/tenant-scope';
import { letterheadOf } from '@/lib/documents/letterhead-pdf';
import {
  prescriptionIssuer,
  renderPrescriptionPdf,
} from '@/lib/documents/prescription-pdf';
import type {
  CarePlanDetailDto,
  ClinicInfoDto,
  PrescriptionSummaryDto,
} from '@/lib/dto';
import { formatDate } from '@/lib/format';
import { carePlanDetailFrom, getCarePlanDetailFor } from './data/care-plan';
import { clinicInfoFrom } from './data/clinic-info';
import { signingConfig } from './prescription-signature';

/**
 * Receituário de enfermagem (#956, ADR-116). Emitir grava o conteúdo impresso
 * (timbre, paciente, intervenções NIC com frequência, observações e
 * prescritora) com o número `RCT-`; baixar de novo reproduz exatamente o
 * emitido. Se o plano mudar, a próxima emissão ganha outro número. Nada mais do
 * prontuário entra: sem diagnóstico, avaliação nem foto. Leitura no escopo da
 * empresa e com R4 do Profissional; a emissão é o evento de auditoria `create`.
 */

export { EMPTY_PRESCRIPTION_MESSAGE };

export const CLINIC_INCOMPLETE_MESSAGE =
  'Complete os dados cadastrais (CNPJ ou CPF, responsável técnico e registro) em Configurações antes de emitir o receituário.';
export const RECEITUARIO_ROLE_MESSAGE =
  'Receituário é emitido só por Admin ou Profissional';
export const ANONYMIZED_PRESCRIPTION_MESSAGE =
  'O conteúdo deste receituário foi removido pela retenção de dados.';

/** Trava e trilha: o tipo de documento é o mesmo das outras emissões (ADR-082). */
const RESOURCE_TYPE = 'receituario';

export interface PrescriptionPdf {
  bytes: Uint8Array;
  fileName: string;
}

export const toPrescriptionSummary = (
  prescription: NursingPrescription,
): PrescriptionSummaryDto => ({
  id: prescription.id,
  documentNumber: prescription.documentNumber,
  issuedAt: prescription.issuedAt.toISOString(),
});

/**
 * Resumos com a assinatura ICP-Brasil (#958): `signedAt` só no assinado e
 * `canSign` só para quem pode assinar agora (a prescritora, com o recurso
 * ligado). Sem assinatura nem recurso, o resumo é o de sempre.
 */
export async function withSignatures(
  repos: { prescriptionSignatures: PrescriptionSignatureRepository },
  prescriptions: NursingPrescription[],
  signer: {
    session: Session;
    enabled: boolean;
    clinic: Clinic | null;
  } | null = null,
): Promise<PrescriptionSummaryDto[]> {
  const signatures = await repos.prescriptionSignatures.findByPrescriptionIds(
    prescriptions.map((prescription) => prescription.id),
  );
  const signedAt = new Map<string, string>(
    signatures.map((signature) => [
      signature.prescriptionId,
      signature.signedAt.toISOString(),
    ]),
  );
  return prescriptions.map((prescription) => {
    const summary = toPrescriptionSummary(prescription);
    const signed = signedAt.get(prescription.id);
    if (signed) return { ...summary, signedAt: signed };
    const canSign =
      signer?.enabled === true &&
      prescription.issuedBy === signer.session.subject &&
      SIGNER_ROLES.has(signer.session.role) &&
      clinicCanSign(signer.clinic, prescription);
    return canSign ? { ...summary, canSign: true } : summary;
  });
}

/**
 * Na etapa atual (ADR-119), só a autônoma com CPF assina, e só receituário
 * emitido no nome e conselho dela: os mesmos bloqueios do início da assinatura.
 */
function clinicCanSign(
  clinic: Clinic | null,
  prescription: NursingPrescription,
): boolean {
  if (clinic?.kind !== 'individual' || !clinic.cpf) return false;
  if (prescription.content === null) return false;
  return prescriberMatchesCertificateHolder(prescription.content.signer, {
    name: clinic.professionalName,
    registry: clinic.professionalRegistry,
  });
}

const SIGNER_ROLES: ReadonlySet<Session['role']> = new Set([
  'profissional',
  'company_admin',
]);

/** PDF assinado quando há; senão, desenhado do conteúdo congelado. */
export async function deliveredPrescriptionPdf(
  repos: { prescriptionSignatures: PrescriptionSignatureRepository },
  content: PrescriptionContent,
  prescription: NursingPrescription,
): Promise<PrescriptionPdf> {
  const signed = await repos.prescriptionSignatures.readSignedPdf(
    prescription.id,
  );
  if (signed) {
    return {
      bytes: signed,
      fileName: `receituario-${prescription.documentNumber}-assinado.pdf`,
    };
  }
  return prescriptionPdf(content, prescription);
}

function assertPrintable(
  clinic: ClinicInfoDto,
  detail: CarePlanDetailDto,
): void {
  if (!isClinicInfoComplete(clinic)) {
    throw new ValidationError(CLINIC_INCOMPLETE_MESSAGE);
  }
  if (detail.interventions.length === 0) {
    throw new ValidationError(EMPTY_PRESCRIPTION_MESSAGE);
  }
}

async function signerFor(
  tx: TransactionScope,
  clinic: ClinicInfoDto,
  professionalId: string | null,
): Promise<PrescriptionContent['signer']> {
  // Assina quem prescreveu o plano; sem ele, o responsável técnico (#94, DOC-11).
  const professional = professionalId
    ? await tx.professionals.findById(professionalId)
    : null;
  if (professional) {
    return { name: professional.fullName, registry: professional.registry };
  }
  return {
    name: clinic.professionalName as string,
    registry: clinic.professionalRegistry,
  };
}

/**
 * Monta, do plano como está agora, o que vai ser impresso. Lê tudo pela
 * transação e só depois da trava do plano: duas emissões concorrentes nunca
 * congelam um plano lido antes da outra gravar (#998).
 */
async function currentContent(
  tx: TransactionScope,
  clinicId: string,
  carePlanId: string,
  freeText: string | null,
): Promise<{ patientId: string; content: PrescriptionContent }> {
  const detail = await carePlanDetailFrom(tx, carePlanId);
  const clinic = clinicInfoFrom(await tx.clinics.findById(clinicId));
  assertPrintable(clinic, detail);
  const patientId = detail.plan.patientId;
  // Trava a linha do paciente: a anonimização da retenção espera ou já
  // passou. Anonimizado no meio do caminho não grava o nome.
  const holder = await tx.patients.findByIdForUpdate(patientId);
  if (holder?.isAnonymized !== false) {
    throw new NotFoundError('Paciente', patientId);
  }
  const signer = await signerFor(tx, clinic, detail.plan.professionalId);
  return {
    patientId,
    content: {
      issuer: prescriptionIssuer(clinic),
      city: clinic.city,
      patientName: holder.fullName,
      items: detail.interventions.map((intervention) => ({
        label: intervention.interventionLabel,
        frequency: intervention.frequency,
      })),
      freeText,
      signer,
      // Timbre entra no congelado (ADR-116, #1077): mudar a cor ou o rodapé
      // gera outro número; sem timbre a chave não existe e nada muda.
      ...letterheadOf(clinic),
    },
  };
}

/**
 * Emite o receituário. Clicar de novo sem mudar nada devolve o último emitido
 * (mesmo número); a trava por plano impede que duas abas gerem dois números.
 */
export async function issuePrescriptionFor(
  session: Session,
  carePlanId: string,
  freeText: string | null,
): Promise<PrescriptionSummaryDto> {
  // Ato clínico: o Atendente não emite (a família clínica já o barra na rota).
  if (session.role === 'atendente') {
    throw new ForbiddenError(RECEITUARIO_ROLE_MESSAGE);
  }
  // Fora da transação só o portão: R4 do Profissional e a leitura auditada do
  // plano (404 cedo). O conteúdo é lido de novo dentro, depois da trava.
  await getCarePlanDetailFor(session, carePlanId);
  const clinicId = writeClinicId(session);
  const { transactions } = await getRepositories(writeScope(session));
  return transactions.run(async (tx) => {
    await tx.auditEvents.lockResource(RESOURCE_TYPE, carePlanId);
    const { patientId, content } = await currentContent(
      tx,
      clinicId,
      carePlanId,
      freeText,
    );
    const [latest] = await tx.nursingPrescriptions.findByCarePlanId(carePlanId);
    if (latest?.hasSameContent(content)) return toPrescriptionSummary(latest);

    const prescription = NursingPrescription.create({
      carePlanId,
      patientId,
      issuedBy: session.subject,
      content,
    });
    await tx.nursingPrescriptions.save(prescription);
    await tx.auditEvents.save(
      AuditEvent.create({
        clinicId,
        ...sessionActor(session),
        action: 'create',
        resourceType: RESOURCE_TYPE,
        resourceId: prescription.id,
        patientId,
        detail: 'emissão de documento',
      }),
    );
    return toPrescriptionSummary(prescription);
  });
}

/** Receituários já emitidos do plano, do mais novo para o mais antigo. */
export async function listPrescriptionsFor(
  session: Session,
  carePlanId: string,
): Promise<PrescriptionSummaryDto[]> {
  const repos = await getRepositories(sessionScope(session));
  await assertClinicalResourceAccessible(
    session,
    'carePlan',
    carePlanId,
    repos,
  );
  // Plano de outra empresa = 404, como na emissão (não uma lista vazia).
  if (!(await repos.carePlans.findById(carePlanId))) {
    throw new NotFoundError('Plano de cuidados', carePlanId);
  }
  const prescriptions =
    await repos.nursingPrescriptions.findByCarePlanId(carePlanId);
  const enabled = signingConfig() !== null;
  return withSignatures(repos, prescriptions, {
    session,
    enabled,
    clinic: enabled
      ? await repos.clinics.findById(writeClinicId(session))
      : null,
  });
}

/** PDF de um receituário emitido, desenhado do conteúdo gravado na emissão. */
export async function renderPrescriptionFor(
  session: Session,
  carePlanId: string,
  prescriptionId: string,
): Promise<PrescriptionPdf> {
  const repos = await getRepositories(sessionScope(session));
  await assertClinicalResourceAccessible(
    session,
    'carePlan',
    carePlanId,
    repos,
  );
  const prescription =
    await repos.nursingPrescriptions.findById(prescriptionId);
  if (!prescription || prescription.carePlanId !== carePlanId) {
    throw new NotFoundError('Receituário', prescriptionId);
  }
  if (!prescription.content) {
    throw new ValidationError(ANONYMIZED_PRESCRIPTION_MESSAGE);
  }
  return deliveredPrescriptionPdf(repos, prescription.content, prescription);
}

/** Desenha o PDF do conteúdo gravado na emissão: nunca do plano atual. */
export async function prescriptionPdf(
  content: PrescriptionContent,
  prescription: NursingPrescription,
): Promise<PrescriptionPdf> {
  const bytes = await renderPrescriptionPdf({
    ...content,
    issuedOn: formatDate(prescription.issuedAt.toISOString()),
    documentNumber: prescription.documentNumber,
  });
  return { bytes, fileName: `receituario-${prescription.documentNumber}.pdf` };
}
