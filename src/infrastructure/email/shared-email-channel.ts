import { createHash } from 'node:crypto';
import {
  type EmailGateway,
  type EmailKind,
  type EmailMessage,
  NullEmailGateway,
} from '@/application/ports/email-gateway';
import type { Clinic } from '@/domain/clinic/clinic';
import { SharedRateLimiter } from '@/lib/auth/rate-limit';
import { logError } from '@/lib/log-error';
import { logger } from '@/lib/observability/logger';
import { getDb } from '../persistence/drizzle/db';
import { DrizzleRateLimitStore } from '../persistence/drizzle/drizzle-rate-limit-store';
import { ResendEmailGateway } from './resend-email-gateway';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Abaixo dos 100/dia do plano grátis do Resend: a folga fica para os alertas ao operador. */
const DEFAULT_DAILY_LIMIT = 90;
const DEFAULT_CLINIC_DAILY_LIMIT = 50;
/** Parte do teto só de convite e senha: um lote de lembretes não a consome. */
const ACCESS_SHARE = 0.2;
/** "Esqueci a senha" não exige login: uma conta só não gasta a fatia de acesso das outras. */
const ACCESS_PER_RECIPIENT = 3;
/** Parte da fatia de acesso que a redefinição pela tela de login usa; o resto é da equipe. */
const SELF_SERVICE_SHARE = 0.5;
const SENDER_NAME_MAX_LENGTH = 60;
const BARE_ADDRESS = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

export interface SharedEmailConfig {
  apiKey: string;
  /** Só o endereço: o nome do remetente é o da empresa. */
  address: string;
  dailyLimit: number;
  clinicDailyLimit: number;
}

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

/**
 * Canal compartilhado (ADR-125). Variáveis próprias, e não
 * `RESEND_API_KEY`/`EMAIL_FROM`: sem ligá-las, empresa sem canal não envia.
 */
export function sharedEmailConfigFromEnv(): SharedEmailConfig | null {
  const apiKey = process.env.SHARED_EMAIL_API_KEY;
  const address = process.env.SHARED_EMAIL_ADDRESS?.trim();
  if (!apiKey || !address) return null;
  if (!BARE_ADDRESS.test(address)) {
    logger.error(
      'SHARED_EMAIL_ADDRESS precisa ser só o endereço (sem nome) — canal compartilhado desativado',
    );
    return null;
  }
  return {
    apiKey,
    address,
    dailyLimit: positiveInt(
      process.env.SHARED_EMAIL_DAILY_LIMIT,
      DEFAULT_DAILY_LIMIT,
    ),
    clinicDailyLimit: positiveInt(
      process.env.SHARED_EMAIL_CLINIC_DAILY_LIMIT,
      DEFAULT_CLINIC_DAILY_LIMIT,
    ),
  };
}

/** A clínica sem canal próprio envia pela plataforma? As telas dizem por onde o e-mail sai. */
export const isSharedEmailOn = (): boolean =>
  sharedEmailConfigFromEnv() !== null;

/**
 * "Nome da empresa via EstomaSysTech" com o endereço da plataforma. O nome é
 * texto digitado: sai sem o que fecharia as aspas, abriria outro endereço ou
 * quebraria o cabeçalho.
 */
export function sharedSender(clinicName: string, address: string): string {
  const name = clinicName
    .replace(/[\p{Cc}\p{Cf}"<>@\\]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SENDER_NAME_MAX_LENGTH)
    .trim();
  return name
    ? `"${name} via EstomaSysTech" <${address}>`
    : `"EstomaSysTech" <${address}>`;
}

/** Teto diário atingido: nada foi enviado. Quem chama trata como falha de envio. */
export class SharedEmailQuotaError extends Error {
  constructor(clinicId: string, kind: EmailKind) {
    super(
      `Canal compartilhado: teto diário de e-mail atingido (clínica ${clinicId}, ${kind})`,
    );
    this.name = 'SharedEmailQuotaError';
  }
}

/**
 * Um limitador por contador e teto, por processo: refazê-lo a cada request
 * podaria a tabela em todo envio e perderia a reserva em memória.
 */
const limiters = new Map<string, SharedRateLimiter>();

function limiterFor(name: string, max: number): SharedRateLimiter {
  const key = `${name}:${max}`;
  const existing = limiters.get(key);
  if (existing) return existing;
  const created = new SharedRateLimiter(name, max, DAY_MS);
  limiters.set(key, created);
  return created;
}

/** Fatia do teto de cada tipo; as duas somam o teto. Com teto 1, só o acesso envia. */
function shareOf(limit: number, kind: EmailKind): number {
  const access = Math.max(1, Math.floor(limit * ACCESS_SHARE));
  return kind === 'access' ? access : limit - access;
}

/** Metade da fatia de acesso, para cima: com uma vaga só, quem chega primeiro usa. */
const selfServiceShareOf = (limit: number): number =>
  Math.ceil(shareOf(limit, 'access') * SELF_SERVICE_SHARE);

interface Quota {
  name: string;
  key: string;
  max: number;
}

/**
 * O teto vale por dia UTC, como a cota do Resend: o dia entra na chave do
 * contador. Com 24 h a partir do primeiro envio, o lote de hoje podia cair no
 * teto do lote de ontem.
 */
const today = (): string => new Date().toISOString().slice(0, 10);

/** O contador guarda o resumo do endereço, não o endereço. */
const recipientKey = (to: string): string =>
  createHash('sha256').update(to.trim().toLowerCase()).digest('hex');

/** Devolve a vaga de um envio recusado por outro teto. */
async function release({ name, key }: Quota): Promise<void> {
  try {
    const store = new DrizzleRateLimitStore(await getDb());
    await store.hit(`${name}:${key}`, DAY_MS, Date.now(), -1);
  } catch (error) {
    logError(`Canal compartilhado: falha ao devolver a vaga (${name})`, error);
  }
}

/** Ocupa uma vaga em cada teto, na ordem; o primeiro que recusa devolve as anteriores. */
async function reserve(quotas: Quota[]): Promise<boolean> {
  for (const [index, { name, key, max }] of quotas.entries()) {
    if (max > 0 && (await limiterFor(name, max).allow(key))) continue;
    await Promise.all(quotas.slice(0, index).map(release));
    return false;
  }
  return true;
}

/**
 * Envio pela conta da plataforma em nome de uma empresa sem canal próprio. O
 * teto da empresa vem antes do total: a que estourou o dela não gasta o das
 * outras.
 */
class SharedEmailGateway implements EmailGateway {
  constructor(
    private readonly gateway: EmailGateway,
    private readonly config: SharedEmailConfig,
    private readonly clinicId: string,
    private readonly replyTo: string | null,
  ) {}

  isEnabled(): Promise<boolean> {
    return this.gateway.isEnabled();
  }

  async send(message: EmailMessage): Promise<void> {
    const kind = message.kind ?? 'notice';
    if (!(await reserve(this.quotas(kind, message)))) {
      throw new SharedEmailQuotaError(this.clinicId, kind);
    }
    await this.gateway.send({
      ...message,
      replyTo: message.replyTo ?? this.replyTo ?? undefined,
    });
  }

  private quotas(kind: EmailKind, message: EmailMessage): Quota[] {
    const { clinicDailyLimit, dailyLimit } = this.config;
    const day = today();
    const shared = [
      {
        name: `shared-email-clinic-${kind}`,
        key: `${day}:${this.clinicId}`,
        max: shareOf(clinicDailyLimit, kind),
      },
      {
        name: `shared-email-total-${kind}`,
        key: `${day}:all`,
        max: shareOf(dailyLimit, kind),
      },
    ];
    if (kind !== 'access') return shared;
    return [
      {
        name: 'shared-email-recipient',
        key: `${day}:${recipientKey(message.to)}`,
        max: ACCESS_PER_RECIPIENT,
      },
      ...(message.selfService ? this.selfServiceQuotas(day) : []),
      ...shared,
    ];
  }

  private selfServiceQuotas(day: string): Quota[] {
    const { clinicDailyLimit, dailyLimit } = this.config;
    return [
      {
        name: 'shared-email-clinic-self-service',
        key: `${day}:${this.clinicId}`,
        max: selfServiceShareOf(clinicDailyLimit),
      },
      {
        name: 'shared-email-total-self-service',
        key: `${day}:all`,
        max: selfServiceShareOf(dailyLimit),
      },
    ];
  }
}

/**
 * Gateway de uma empresa **sem canal próprio** (ADR-125). Desligado, ou com a
 * empresa suspensa, é o nulo. A empresa só é lida com o canal ligado.
 */
export async function sharedEmailGateway(
  clinicId: string,
  loadClinic: () => Promise<Clinic | null>,
): Promise<EmailGateway> {
  const config = sharedEmailConfigFromEnv();
  if (!config) return new NullEmailGateway();
  const clinic = await loadClinic();
  if (!clinic || clinic.isSuspended) return new NullEmailGateway();
  return new SharedEmailGateway(
    new ResendEmailGateway({
      apiKey: config.apiKey,
      from: sharedSender(clinic.name, config.address),
    }),
    config,
    clinicId,
    clinic.contactEmail,
  );
}
