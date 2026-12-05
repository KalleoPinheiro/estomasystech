import type { UserRole } from '../auth/user-role';
import { isValidCpf, normalizeCpf } from '../shared/cpf';
import { ForbiddenError, ValidationError } from '../shared/errors';

/**
 * Regras de domínio da assinatura digital ICP-Brasil no receituário (#958, ADR-119).
 * Tudo aqui é puro: não acessa rede, banco nem sistema de arquivos.
 */

export type SignaturePolicy = 'AD-RB' | 'AD-RT' | 'AD-RA';
export type PscProvider = 'vidaas';

/**
 * Prova da assinatura (ADR-119 § 3): só metadados, nunca chave privada, PIN ou
 * token. O PDF assinado anda à parte, cifrado em repouso.
 */
export interface PrescriptionSignatureMetadata {
  prescriptionId: string;
  /** Sujeito da sessão que concluiu a assinatura (a prescritora). */
  signedBy: string;
  /** SHA-256 (hex) do PDF final assinado. */
  signedPdfSha256: string;
  signerCertSubject: string;
  signerCertSerial: string;
  signerCertIssuer: string;
  signaturePolicy: SignaturePolicy;
  pscProvider: PscProvider;
  signedAt: Date;
  tsaTimestampAt: Date | null;
}

export interface CanSignPrescriptionInput {
  actorRole: UserRole;
  actorSubject: string;
  issuedBy: string;
  isAnonymized: boolean;
  alreadySigned: boolean;
}

/** Apenas a profissional que emitiu o receituário pode assiná-lo, uma única vez. */
export function assertCanSignPrescription(
  input: CanSignPrescriptionInput,
): void {
  const isClinicSigner =
    input.actorRole === 'profissional' || input.actorRole === 'company_admin';
  if (!isClinicSigner) {
    throw new ForbiddenError(
      'Apenas profissional ou responsável clínica pode assinar receituários',
    );
  }
  if (input.actorSubject !== input.issuedBy) {
    throw new ForbiddenError(
      'Somente a profissional que emitiu o receituário pode assiná-lo com seu certificado',
    );
  }
  if (input.isAnonymized) {
    throw new ValidationError(
      'Receituário anonimizado pela retenção não pode ser assinado',
    );
  }
  if (input.alreadySigned) {
    throw new ValidationError(
      'Este receituário já possui assinatura digital ICP-Brasil',
    );
  }
}

/**
 * Na PoC (#958, ADR-119), usa o CPF cifrado da profissional autônoma (ADR-115).
 * Clínicas multi-profissional entram na Fase 2 com CPF por profissional.
 */
export function resolveExpectedSignerCpf(clinic: {
  kind: 'company' | 'individual';
  cpf: string | null;
}): string {
  if (clinic.kind !== 'individual') {
    throw new ValidationError(
      'Na etapa atual, a assinatura ICP-Brasil está habilitada para profissional autônoma com CPF cadastrado',
    );
  }
  if (!clinic.cpf) {
    throw new ValidationError(
      'Cadastre o CPF em Configurações antes de assinar receituários com ICP-Brasil',
    );
  }
  return normalizeCpf(clinic.cpf);
}

export interface SignerIdentity {
  name: string | null;
  registry: string | null;
}

const normalizeRegistry = (registry: string | null): string =>
  (registry ?? '').replace(/[^0-9a-z]/gi, '').toUpperCase();

const normalizeName = (name: string | null): string =>
  (name ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * O nome e o conselho congelados no receituário são da titular do CPF (a
 * autônoma, ADR-115)? Compara pelo conselho quando os dois têm; senão, pelo nome.
 */
export function prescriberMatchesCertificateHolder(
  frozen: SignerIdentity,
  holder: SignerIdentity,
): boolean {
  const frozenRegistry = normalizeRegistry(frozen.registry);
  const holderRegistry = normalizeRegistry(holder.registry);
  if (frozenRegistry && holderRegistry) {
    return frozenRegistry === holderRegistry;
  }
  const frozenName = normalizeName(frozen.name);
  return frozenName !== '' && frozenName === normalizeName(holder.name);
}

/** O PDF não pode nomear uma profissional e levar o certificado de outra (ADR-119). */
export function assertPrescriberIsCertificateHolder(
  frozen: SignerIdentity,
  holder: SignerIdentity,
): void {
  if (!prescriberMatchesCertificateHolder(frozen, holder)) {
    throw new ForbiddenError(
      'O receituário foi emitido em nome de outra profissional; só a titular do CPF cadastrado pode assiná-lo',
    );
  }
}

function splitSubjectRdns(subject: string): {
  separator: '\n' | ',';
  rdns: string[];
} {
  const separator = subject.includes('\n') ? '\n' : ',';
  const rdns = subject
    .split(separator)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return { separator, rdns };
}

/** Extrai CPF válido do Subject do certificado (serialNumber ou CN:CPF). */
export function extractCpfFromSubject(subject: string): string | null {
  const { rdns } = splitSubjectRdns(subject);
  for (const rdn of rdns) {
    const serial = /^serialNumber=(?:CPF:)?(\d{11})$/i.exec(rdn);
    if (serial && isValidCpf(serial[1])) return serial[1];
    const cn = /^CN=[^:]+:(\d{11})$/i.exec(rdn);
    if (cn && isValidCpf(cn[1])) return cn[1];
  }
  return null;
}

/**
 * Remove o CPF de `signer_cert_subject` após retenção de 20 anos (EQP-RN-08 / ADR-119),
 * preservando nome e atributos da profissional sem manter o identificador pessoal.
 */
export function stripCpfFromCertSubject(subject: string): string {
  const { separator, rdns } = splitSubjectRdns(subject);
  const cleaned = rdns
    .filter((part) => !part.toLowerCase().startsWith('serialnumber='))
    .map((part) =>
      part.toUpperCase().startsWith('CN=')
        ? part.replace(/:\d{11}$/, '')
        : part,
    );
  return cleaned.join(separator === '\n' ? '\n' : ', ');
}

/** Identificador exibido ao usuário no app do PSC: sem nome de paciente nem dado clínico. */
export function signatureDocumentAlias(documentNumber: string): string {
  return `Receituario ${documentNumber}.pdf`;
}
