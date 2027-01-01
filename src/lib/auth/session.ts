import { createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'estomasystech_session';
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

/** Atributos padrão do cookie de sessão (única fonte para login por senha e OAuth). */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

/**
 * Atributos do cookie que expira (logout, fim de fluxo): os mesmos `Secure`,
 * `HttpOnly` e `SameSite` do cookie que ele apaga, para que nenhum
 * `Set-Cookie` da resposta fique fora do padrão (#381).
 */
export function expiredCookieOptions() {
  return { ...sessionCookieOptions(), maxAge: 0 };
}

const sign = (secret: string, payload: string): string =>
  createHmac('sha256', secret).update(payload).digest('hex');

import type { UserAccount } from '@/domain/auth/user-account';
import { USER_ROLES, type UserRole } from '@/domain/auth/user-role';

export type { UserRole };
export { USER_ROLES };

export interface Session {
  expiresAtMs: number;
  /** E-mail da conta logada. Não vai para a trilha de auditoria: lá entra `accountId` (ADR-112). */
  subject: string;
  /** Id da conta logada: o ator gravado na trilha de auditoria (ADR-112). */
  accountId: string;
  /** Papel de acesso — um dos 6 valores do catálogo (ADR-003). */
  role: UserRole;
  /** Empresa da sessão; `null` só no papel de sistema (acesso cross-empresa). */
  clinicId: string | null;
  /** Profissional vinculado à conta (só quando role === "profissional"), para o escopo dinâmico do R4. */
  professionalId: string | null;
  /**
   * Versão das sessões da conta no momento do login (#194, ADR-005). Ausente
   * em token antigo = 0. Diferente de `user_accounts.session_version` = revogada.
   */
  sessionVersion?: number;
}

export function createSessionToken(
  secret: string,
  expiresAtMs: number,
  subject = 'local',
  role: UserRole = 'company_admin',
  clinicId: string | null = null,
  professionalId: string | null = null,
  sessionVersion = 0,
  /** Sem o id da conta o token nasce recusado: não há quem gravar na trilha (ADR-112). */
  accountId?: string,
): string {
  const payload = Buffer.from(
    JSON.stringify({
      exp: expiresAtMs,
      sub: subject,
      role,
      clinicId,
      professionalId,
      sv: sessionVersion,
      aid: accountId,
    }),
  ).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

/** Token de uma conta real, com a validade padrão: o que login, segundo fator e renovação emitem. */
export function accountSessionToken(
  secret: string,
  account: Pick<
    UserAccount,
    'id' | 'email' | 'role' | 'clinicId' | 'professionalId'
  >,
  sessionVersion: number,
): string {
  return createSessionToken(
    secret,
    Date.now() + SESSION_TTL_MS,
    account.email,
    account.role,
    account.clinicId,
    account.professionalId,
    sessionVersion,
    account.id,
  );
}

function hasValidSignature(
  secret: string,
  payload: string,
  signature: string,
): boolean {
  const expectedBuffer = Buffer.from(sign(secret, payload));
  const signatureBuffer = Buffer.from(signature);
  return (
    signatureBuffer.length === expectedBuffer.length &&
    timingSafeEqual(signatureBuffer, expectedBuffer)
  );
}

/** Nulo/ausente é válido (compat com tokens antigos); string é o único outro valor aceito. */
function isNullableString(value: unknown): value is string | null | undefined {
  return value === null || value === undefined || typeof value === 'string';
}

const isUserRole = (value: unknown): value is UserRole =>
  USER_ROLES.includes(value as UserRole);

/** Inteiro seguro a partir de 0; texto, fração e negativo invalidam o token. */
const isSessionVersion = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

interface TokenIdentity {
  exp: number;
  sub: string;
  role: UserRole;
  aid: string;
}

/**
 * Validade, e-mail, papel e id da conta são obrigatórios. Cookie anterior à
 * emenda do ADR-112 não tem o id da conta (`aid`): a pessoa entra de novo.
 */
const hasIdentity = (
  parsed: Record<string, unknown>,
): parsed is Record<string, unknown> & TokenIdentity =>
  typeof parsed.exp === 'number' &&
  typeof parsed.sub === 'string' &&
  isUserRole(parsed.role) &&
  typeof parsed.aid === 'string' &&
  parsed.aid !== '';

function parsePayload(payload: string): Session | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    if (!hasIdentity(parsed)) {
      return null;
    }
    if (
      !isNullableString(parsed.clinicId) ||
      !isNullableString(parsed.professionalId)
    ) {
      return null;
    }
    // Token anterior ao #194 não tem `sv`: vale como versão 0.
    const sessionVersion = parsed.sv ?? 0;
    if (!isSessionVersion(sessionVersion)) {
      return null;
    }
    return {
      expiresAtMs: parsed.exp,
      subject: parsed.sub,
      accountId: parsed.aid,
      role: parsed.role,
      clinicId: parsed.clinicId ?? null,
      professionalId: parsed.professionalId ?? null,
      sessionVersion,
    };
  } catch {
    return null;
  }
}

export function verifySessionToken(
  secret: string,
  token: string | undefined,
  nowMs: number = Date.now(),
): Session | null {
  if (!token) {
    return null;
  }
  const separator = token.indexOf('.');
  if (separator <= 0) {
    return null;
  }
  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  if (!hasValidSignature(secret, payload, signature)) {
    return null;
  }
  const session = parsePayload(payload);
  return session && session.expiresAtMs > nowMs ? session : null;
}

export interface AuthConfig {
  /** Segredo de assinatura da sessão — única variável que a autenticação exige. */
  secret: string;
}

/**
 * Não existe mais senha mestre (ADR-004): toda credencial vive em
 * `user_accounts`, e a configuração de autenticação se resume ao segredo que
 * assina o cookie de sessão.
 */
export function getAuthConfig(): AuthConfig | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return null;
  }
  return { secret };
}

/** Comparação de segredo em tempo constante (evita timing attack). */
export function passwordMatches(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }
  return timingSafeEqual(expectedBuffer, providedBuffer);
}
