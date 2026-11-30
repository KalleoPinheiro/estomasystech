import 'server-only';
import type { UserRole } from '@/domain/auth/user-role';
import { ForbiddenError, NotFoundError } from '@/domain/shared/errors';
import { getRepositories } from '@/infrastructure/container';
import { assertPatientLinkedForProfessionalWrite } from '@/lib/auth/professional-patient-scope';
import { CLINICAL_ROLES } from '@/lib/auth/route-family';
import type { Session } from '@/lib/auth/session';
import type { TenantScope } from '@/lib/auth/tenant-scope';
import type { DocumentType } from './document-issuance';

/**
 * R4 na emissão de documento (#636, ADR-089): antes de gravar o evento de
 * emissão, o recurso do documento é resolvido por `documentType`+`resourceId`
 * no escopo da empresa, para TODOS os papéis (#674). Recurso inexistente ou de
 * outra empresa é `404` (o escopo não o enxerga); Profissional sem vínculo com
 * o paciente do recurso é `403`. Documento com conteúdo clínico (relatório e
 * plano de cuidados) é `403` para o Atendente, como a aba clínica (#1045); o
 * comprovante de repasse também (#1049), como a leitura dele. Os demais, com
 * recurso válido, o Admin e o Atendente emitem sem mudança. A tentativa negada
 * não grava.
 */

/**
 * Documentos com conteúdo clínico (#1045, ACE-RN-69): só os papéis de
 * `CLINICAL_ROLES` abrem a página e emitem. Declaração de comparecimento,
 * termo de consentimento, recibo e repasse não trazem dado clínico.
 */
export const CLINICAL_DOCUMENT_TYPES: readonly DocumentType[] = [
  'relatorio',
  'plano-cuidados',
];

/**
 * Comprovante de repasse (#1049): mesma matriz da leitura em
 * `getPayoutReceiptFor`. Admin emite qualquer um; Profissional só o próprio
 * (conferido em `assertOwnerAllowed`); Atendente `403`, na página e na emissão.
 */
export const PAYOUT_RECEIPT_ROLES: readonly UserRole[] = [
  'company_admin',
  'profissional',
];

const CLINICAL_DENIAL = {
  roles: CLINICAL_ROLES,
  message: 'Documento com conteúdo clínico: o seu papel não tem acesso',
};

/** Papéis que emitem cada documento restrito; o tipo ausente fica aberto à equipe. */
const ISSUER_ROLES: Partial<
  Record<DocumentType, { roles: readonly UserRole[]; message: string }>
> = {
  relatorio: CLINICAL_DENIAL,
  'plano-cuidados': CLINICAL_DENIAL,
  repasse: {
    roles: PAYOUT_RECEIPT_ROLES,
    message: 'Comprovante de repasse: o seu papel não tem acesso',
  },
};

type Repositories = Awaited<ReturnType<typeof getRepositories>>;

/** O que prende o recurso a quem pode emiti-lo: um paciente, ou o profissional do repasse. */
type Owner = { patientId: string } | { professionalId: string };

interface Target {
  resourceId: string;
  invoiceId?: string | undefined;
}

type OwnerResolver = (
  repos: Repositories,
  target: Target,
) => Promise<Owner | null>;

const patientOwner = (patientId: string | undefined): Owner | null =>
  patientId === undefined ? null : { patientId };

const OWNER_RESOLVERS: Record<DocumentType, OwnerResolver> = {
  atestado: async (repos, { resourceId }) =>
    patientOwner((await repos.appointments.findById(resourceId))?.patientId),
  consentimento: async (repos, { resourceId }) =>
    patientOwner((await repos.patients.findById(resourceId))?.id),
  'plano-cuidados': async (repos, { resourceId }) =>
    patientOwner((await repos.carePlans.findById(resourceId))?.patientId),
  relatorio: async (repos, { resourceId }) =>
    patientOwner((await repos.conditions.findById(resourceId))?.patientId),
  // `invoiceId` ausente já foi barrado em `authorizeDocumentIssuance`.
  recibo: async (repos, { invoiceId }) =>
    patientOwner(
      (await repos.invoices.findById(invoiceId as string))?.patientId,
    ),
  repasse: async (repos, { resourceId }) => {
    const payout = await repos.commissionPayouts.findById(resourceId);
    return payout ? { professionalId: payout.professionalId } : null;
  },
};

const ENTITY_LABEL: Record<DocumentType, string> = {
  atestado: 'Consulta',
  consentimento: 'Paciente',
  'plano-cuidados': 'Plano de cuidados',
  relatorio: 'Condição',
  recibo: 'Fatura',
  repasse: 'Repasse',
};

async function assertOwnerAllowed(
  session: Session,
  owner: Owner,
  repos: Repositories,
): Promise<void> {
  if ('professionalId' in owner) {
    // `professionalId` nulo da sessão nunca é igual ao do repasse.
    if (session.professionalId !== owner.professionalId) {
      throw new ForbiddenError(
        'Profissional só pode emitir o próprio comprovante de repasse',
      );
    }
    return;
  }
  await assertPatientLinkedForProfessionalWrite(
    session,
    owner.patientId,
    repos.professionalPatientLinks,
  );
}

export async function authorizeDocumentIssuance(
  session: Session,
  scope: TenantScope,
  documentType: DocumentType,
  target: Target,
): Promise<void> {
  // Recibo sem fatura é entrada inválida (400), tratada pela própria emissão.
  if (documentType === 'recibo' && target.invoiceId === undefined) return;

  const repos = await getRepositories(scope);
  const owner = await OWNER_RESOLVERS[documentType](repos, target);
  if (!owner) {
    throw new NotFoundError(ENTITY_LABEL[documentType], target.resourceId);
  }
  // Mínimo necessário (#1045, #1049). O 404 do recurso vem antes, para todos os papéis (#674).
  const restricted = ISSUER_ROLES[documentType];
  if (restricted && !restricted.roles.includes(session.role)) {
    throw new ForbiddenError(restricted.message);
  }
  // O vínculo R4 é só do Profissional; Admin e Atendente só precisam do recurso.
  if (session.role !== 'profissional') return;
  await assertOwnerAllowed(session, owner, repos);
}
