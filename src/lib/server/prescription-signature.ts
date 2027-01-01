import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { AuditEvent } from '@/domain/audit/audit-event';
import type { Clinic } from '@/domain/clinic/clinic';
import type { NursingPrescription } from '@/domain/clinical/nursing-prescription';
import {
  assertCanSignPrescription,
  assertPrescriberIsCertificateHolder,
  type PrescriptionSignatureMetadata,
  resolveExpectedSignerCpf,
  signatureDocumentAlias,
} from '@/domain/clinical/prescription-signature';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/shared/errors';
import { currentDataCipher, getRepositories } from '@/infrastructure/container';
import {
  type PrescriptionSigningConfig,
  prescriptionSigningConfigFromEnv,
} from '@/infrastructure/signature/signature-config';
import { sessionActor } from '@/lib/audit-actor';
import { assertClinicalResourceAccessible } from '@/lib/auth/clinical-resource-scope';
import type { Session } from '@/lib/auth/session';
import {
  sessionScope,
  writeClinicId,
  writeScope,
} from '@/lib/auth/tenant-scope';
import {
  embedCmsInPreparedPdf,
  preparePrescriptionForPades,
} from '@/lib/documents/pades-pdf';
import { verifyPadesPdf } from '@/lib/documents/pades-verify';
import { formatDate } from '@/lib/format';
import { logError } from '@/lib/log-error';

/**
 * Assinatura ICP-Brasil do receituário pela profissional que o emitiu (#958,
 * ADR-119): OAuth2 + PKCE no VIDaaS, só o hash SHA-256 sai do servidor, o PDF
 * PAdES (AD-RB) é montado e conferido aqui e guardado cifrado. O início devolve
 * a URL do PSC e o estado do fluxo, que vai num cookie cifrado; o retorno troca
 * o `code`, assina, verifica e grava. Nenhum token fica guardado.
 */

export const SIGNATURE_FLOW_COOKIE = 'estomasystech_icp_signature';
export const SIGNATURE_FLOW_TTL_SECONDS = 600;
export const SIGNING_UNAVAILABLE_MESSAGE =
  'Assinatura digital ICP-Brasil não está configurada neste ambiente.';

const RESOURCE_TYPE = 'receituario';

/** Motivos que voltam na URL; a tela traduz por uma lista fechada, nunca texto bruto. */
export type SignatureFailureReason =
  | 'nao_configurado'
  | 'fluxo_invalido'
  | 'negado'
  | 'nao_permitido'
  | 'ja_assinado'
  | 'falha_provedor'
  | 'cpf_divergente'
  | 'assinatura_invalida';

export interface SignatureFlowState {
  state: string;
  codeVerifier: string;
  subject: string;
  carePlanId: string;
  prescriptionId: string;
  patientId: string;
  startedAt: number;
}

export type SigningResult =
  | { ok: true }
  | { ok: false; reason: SignatureFailureReason };

interface Signable {
  prescription: NursingPrescription;
  expectedCpf: string;
}

/** Ligado só com VIDaaS, `APP_URL` e âncoras configurados (ADR-119). */
export function signingConfig(): PrescriptionSigningConfig | null {
  return prescriptionSigningConfigFromEnv();
}

const base64Url = (bytes: Buffer): string => bytes.toString('base64url');

export function sealSignatureFlow(flow: SignatureFlowState): string {
  return currentDataCipher().encrypt(JSON.stringify(flow));
}

const FLOW_KEYS = [
  'state',
  'codeVerifier',
  'subject',
  'carePlanId',
  'prescriptionId',
  'patientId',
] as const;

/** Cookie adulterado, de outra chave ou vencido = fluxo inválido. */
export function openSignatureFlow(
  value: string | undefined,
  now: Date = new Date(),
): SignatureFlowState | null {
  // Só envelope autenticado: `decrypt` devolve texto em claro como veio (dado
  // legado do banco), e um cookie em claro forjaria o fluxo inteiro.
  if (!value?.startsWith('v1.')) return null;
  let flow: Partial<Record<string, unknown>>;
  try {
    flow = JSON.parse(currentDataCipher().decrypt(value)) ?? {};
  } catch {
    return null;
  }
  const complete =
    FLOW_KEYS.every((key) => typeof flow[key] === 'string' && flow[key]) &&
    typeof flow.startedAt === 'number';
  if (!complete) return null;
  const age = now.getTime() - (flow.startedAt as number);
  if (age < 0 || age > SIGNATURE_FLOW_TTL_SECONDS * 1000) return null;
  return flow as unknown as SignatureFlowState;
}

/**
 * Tudo o que precisa valer para assinar, relido no início e no retorno: R4,
 * receituário do plano, quem emitiu, não anonimizado, não assinado e CPF da
 * autônoma cadastrado (ADR-115).
 */
async function loadSignable(
  session: Session,
  carePlanId: string,
  prescriptionId: string,
): Promise<Signable> {
  const repos = await getRepositories(sessionScope(session));
  await assertClinicalResourceAccessible(
    session,
    'carePlan',
    carePlanId,
    repos,
  );
  const prescription =
    await repos.nursingPrescriptions.findById(prescriptionId);
  if (prescription?.carePlanId !== carePlanId) {
    throw new NotFoundError('Receituário', prescriptionId);
  }
  const existing =
    await repos.prescriptionSignatures.findByPrescriptionId(prescriptionId);
  assertCanSignPrescription({
    actorRole: session.role,
    actorSubject: session.subject,
    issuedBy: prescription.issuedBy,
    isAnonymized: prescription.content === null,
    alreadySigned: existing !== null,
  });
  const clinic = await repos.clinics.findById(writeClinicId(session));
  const expectedCpf = resolveExpectedSignerCpf({
    kind: clinic?.kind ?? 'company',
    cpf: clinic?.cpf ?? null,
  });
  // Daqui em diante há autônoma com CPF e conteúdo não anonimizado (checados
  // acima). Nome e conselho impressos precisam ser da titular do certificado.
  const holder = clinic as Clinic;
  assertPrescriberIsCertificateHolder(
    (prescription.content as NonNullable<NursingPrescription['content']>)
      .signer,
    { name: holder.professionalName, registry: holder.professionalRegistry },
  );
  return { prescription, expectedCpf };
}

/**
 * Início: confere tudo, gera `state` e o par PKCE (`S256`) e devolve a URL do
 * VIDaaS com o estado selado para o cookie.
 */
export async function beginPrescriptionSigning(
  session: Session,
  carePlanId: string,
  prescriptionId: string,
  config: PrescriptionSigningConfig,
  now: Date = new Date(),
): Promise<{ authorizeUrl: string; sealedFlow: string }> {
  // O CPF já é exigido aqui (autônoma com CPF), mas só é comparado no retorno.
  const { prescription } = await loadSignable(
    session,
    carePlanId,
    prescriptionId,
  );
  const state = base64Url(randomBytes(16));
  const codeVerifier = base64Url(randomBytes(32));
  const codeChallenge = base64Url(
    createHash('sha256').update(codeVerifier).digest(),
  );
  const authorizeUrl = config.gateway.buildAuthorizeUrl({
    state,
    codeChallenge,
    redirectUri: config.redirectUri,
    // Sem `login_hint`: o CPF ficaria na URL (histórico do navegador e logs).
  });
  const sealedFlow = sealSignatureFlow({
    state,
    codeVerifier,
    subject: session.subject,
    carePlanId,
    prescriptionId,
    patientId: prescription.patientId,
    startedAt: now.getTime(),
  });
  return { authorizeUrl, sealedFlow };
}

function reasonOf(error: unknown): SignatureFailureReason {
  if (error instanceof ForbiddenError || error instanceof ValidationError) {
    return /já possui assinatura/.test(error.message)
      ? 'ja_assinado'
      : 'nao_permitido';
  }
  return 'fluxo_invalido';
}

async function signRemotely(
  config: PrescriptionSigningConfig,
  flow: SignatureFlowState,
  code: string,
  signable: Signable,
  signedAt: Date,
): Promise<Uint8Array> {
  const { prescription } = signable;
  const content = prescription.content as NonNullable<
    NursingPrescription['content']
  >;
  const prepared = await preparePrescriptionForPades(
    {
      ...content,
      issuedOn: formatDate(prescription.issuedAt.toISOString()),
      documentNumber: prescription.documentNumber,
    },
    signedAt,
  );
  const { accessToken } = await config.gateway.exchangeCode({
    code,
    codeVerifier: flow.codeVerifier,
    redirectUri: config.redirectUri,
  });
  const { cmsDer } = await config.gateway.signHash({
    accessToken,
    hashId: prescription.id,
    alias: signatureDocumentAlias(prescription.documentNumber),
    sha256Base64: prepared.sha256Base64,
  });
  return embedCmsInPreparedPdf(prepared.preparedPdf, cmsDer);
}

/** Grava a prova e a trilha na mesma transação, com a trava do receituário. */
async function persistSignature(
  session: Session,
  prescription: NursingPrescription,
  metadata: PrescriptionSignatureMetadata,
  signedPdf: Uint8Array,
): Promise<boolean> {
  const { transactions } = await getRepositories(writeScope(session));
  return transactions.run(async (tx) => {
    await tx.auditEvents.lockResource(RESOURCE_TYPE, prescription.id);
    if (await tx.prescriptionSignatures.findByPrescriptionId(prescription.id)) {
      return false;
    }
    await tx.auditEvents.save(
      AuditEvent.create({
        clinicId: writeClinicId(session),
        ...sessionActor(session),
        action: 'create',
        resourceType: RESOURCE_TYPE,
        resourceId: prescription.id,
        patientId: prescription.patientId,
        detail: 'assinatura digital ICP-Brasil',
      }),
    );
    await tx.prescriptionSignatures.save(metadata, signedPdf);
    return true;
  });
}

export interface SigningCallback {
  code: string | null;
  state: string | null;
  error: string | null;
}

/**
 * Retorno do VIDaaS: confere o `state` e a sessão de quem começou, relê as
 * regras, assina o hash, verifica o PAdES (cadeia, vigência e CPF da
 * prescritora) e só então grava. Devolve o motivo em vez de lançar.
 */
export async function completePrescriptionSigning(
  session: Session,
  flow: SignatureFlowState,
  callback: SigningCallback,
  config: PrescriptionSigningConfig,
  now: Date = new Date(),
): Promise<SigningResult> {
  const fail = (reason: SignatureFailureReason): SigningResult => ({
    ok: false,
    reason,
  });
  if (callback.error) return fail('negado');
  if (
    !callback.code ||
    callback.state !== flow.state ||
    session.subject !== flow.subject
  ) {
    return fail('fluxo_invalido');
  }
  let signable: Signable;
  try {
    signable = await loadSignable(
      session,
      flow.carePlanId,
      flow.prescriptionId,
    );
  } catch (error) {
    return fail(reasonOf(error));
  }
  let signedPdf: Uint8Array;
  try {
    signedPdf = await signRemotely(config, flow, callback.code, signable, now);
  } catch (error) {
    // `logError` tira e-mail e número longo da mensagem (#202, #212).
    logError('Assinatura ICP-Brasil: o provedor falhou', error);
    return fail('falha_provedor');
  }
  let verified: ReturnType<typeof verifyPadesPdf>;
  try {
    verified = verifyPadesPdf({
      pdfBytes: signedPdf,
      expectedSignerCpf: signable.expectedCpf,
      trustedCaPems: config.trustedCaPems,
      now,
    });
  } catch (error) {
    return fail(
      /CPF do certificado/.test((error as Error).message)
        ? 'cpf_divergente'
        : 'assinatura_invalida',
    );
  }
  return saveSigned(session, signable, verified, signedPdf, config, now);
}

/** Erro de regra na gravação (anonimizado no meio do caminho) vira motivo. */
async function saveSigned(
  session: Session,
  signable: Signable,
  verified: ReturnType<typeof verifyPadesPdf>,
  signedPdf: Uint8Array,
  config: PrescriptionSigningConfig,
  now: Date,
): Promise<SigningResult> {
  let saved: boolean;
  try {
    saved = await persistSignature(
      session,
      signable.prescription,
      {
        prescriptionId: signable.prescription.id,
        signedBy: session.subject,
        signedPdfSha256: verified.signedPdfSha256,
        signerCertSubject: verified.signerCertSubject,
        signerCertSerial: verified.signerCertSerial,
        signerCertIssuer: verified.signerCertIssuer,
        signaturePolicy: 'AD-RB',
        pscProvider: config.gateway.provider,
        signedAt: now,
        tsaTimestampAt: null,
      },
      signedPdf,
    );
  } catch (error) {
    if (error instanceof ValidationError) {
      return { ok: false, reason: reasonOf(error) };
    }
    throw error;
  }
  return saved ? { ok: true } : { ok: false, reason: 'ja_assinado' };
}
