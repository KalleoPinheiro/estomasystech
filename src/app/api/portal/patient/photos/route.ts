import type { NextRequest } from 'next/server';
import { AddOwnConditionPhoto } from '@/application/portal/add-own-condition-photo';
import { resolvePortalPatient } from '@/application/portal/portal-identity';
import { MAX_PHOTO_BYTES } from '@/domain/clinical/condition-photo';
import { ConsentRecord } from '@/domain/consent/consent-record';
import type { Patient } from '@/domain/patient/patient';
import {
  ConsentRequiredError,
  NotFoundError,
  ValidationError,
} from '@/domain/shared/errors';
import { getRepositories, type Services } from '@/infrastructure/container';
import { fail, handleRequest } from '@/lib/api-response';
import { recordAudit } from '@/lib/audit';
import { portalActorNoun } from '@/lib/auth/portal-actor';
import {
  type PatientPortalSession,
  requirePatientPortalSession,
} from '@/lib/auth/require-session';
import { writeScope } from '@/lib/auth/tenant-scope';
import { acceptedTemplates, CONSENT_DOCUMENTS } from '@/lib/consent-documents';

type ParsedPhotoUpload =
  | { ok: true; file: File; conditionId: string; patientNote: string | null }
  | { ok: false; response: ReturnType<typeof fail> };

function normalizePatientNote(note: FormDataEntryValue | null): string | null {
  return typeof note === 'string' && note ? note.slice(0, 500) : null;
}

async function parsePhotoUploadForm(
  request: NextRequest,
): Promise<ParsedPhotoUpload> {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  const conditionId = form?.get('conditionId');
  if (
    !(file instanceof File) ||
    typeof conditionId !== 'string' ||
    !conditionId
  ) {
    return {
      ok: false,
      response: fail("Envie 'file' e 'conditionId' (multipart/form-data)", 400),
    };
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return { ok: false, response: fail('Imagem excede o limite de 5 MB', 400) };
  }
  return {
    ok: true,
    file,
    conditionId,
    patientNote: normalizePatientNote(form?.get('note') ?? null),
  };
}

async function resolveActivePatientCondition(
  services: Services,
  session: PatientPortalSession,
  conditionId: string,
): Promise<Patient> {
  // Sem titular vinculado, a resposta é a mesma de condição alheia (404).
  const patient = await resolvePortalPatient(services, session).catch(
    () => null,
  );
  const condition = await services.conditions.findById(conditionId);
  // Escopo da sessão: só condição do próprio paciente, e ativa.
  if (!patient || !condition || condition.patientId !== patient.id) {
    throw new NotFoundError('Condição', conditionId);
  }
  if (condition.status !== 'active') {
    throw new ValidationError('Condição já resolvida — fale com a clínica');
  }
  return patient;
}

function imageConsentErrorMessage(role: PatientPortalSession['role']): string {
  return role === 'guardian'
    ? 'Consentimento pendente — o termo de imagem precisa estar aceito no portal (pelo paciente ou, se menor, por você) antes do envio de fotos'
    : 'Consentimento pendente — aceite o termo de imagem no portal antes de enviar fotos';
}

async function ensureImageConsentAccepted(
  consentRecords: Services['consentRecords'],
  patient: Patient,
  role: PatientPortalSession['role'],
): Promise<void> {
  // Gate de consentimento (COMP3-01): tratamento de imagem exige o termo de
  // imagem aceito (à parte do TCLE, #216) — sem aceite vigente, nada é gravado.
  const consents = await consentRecords.findByPatientId(patient.id);
  const status = ConsentRecord.resolveStatus(
    consents,
    acceptedTemplates(CONSENT_DOCUMENTS.image),
    'image',
    patient,
  );
  if (!status.accepted) {
    throw new ConsentRequiredError(imageConsentErrorMessage(role));
  }
}

/**
 * Monitoramento remoto (O4.2): paciente envia foto da própria condição ativa.
 * Mesmo pipeline do F6 (magic bytes, 5 MB, storage privado); entra na fila de
 * triagem da equipe como origem "patient".
 */
export async function POST(request: NextRequest) {
  const guard = requirePatientPortalSession(request);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const upload = await parsePhotoUploadForm(request);
  if (!upload.ok) return upload.response;

  return handleRequest(async () => {
    const services = await getRepositories(writeScope(session));
    const patient = await resolveActivePatientCondition(
      services,
      session,
      upload.conditionId,
    );
    await ensureImageConsentAccepted(
      services.consentRecords,
      patient,
      session.role,
    );

    // Cota diária (#213): conferida e gravada na mesma transação (#363),
    // depois do consentimento.
    const photo = await new AddOwnConditionPhoto(
      services.photoStorage,
      services.transactions,
    ).execute({
      patientId: patient.id,
      conditionId: upload.conditionId,
      data: new Uint8Array(await upload.file.arrayBuffer()),
      patientNote: upload.patientNote,
    });

    recordAudit(services.auditEvents, session, {
      action: 'create',
      resourceType: 'photo',
      resourceId: photo.id,
      patientId: patient.id,
      detail: `envio remoto do ${portalActorNoun(session)}`,
    });
    return { id: photo.id, triageStatus: photo.triageStatus };
  });
}
