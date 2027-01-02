import {
  type EmailGateway,
  type EmailKind,
  type EmailMessage,
  NullEmailGateway,
} from '@/application/ports/email-gateway';
import type { Clinic } from '@/domain/clinic/clinic';
import { SharedRateLimiter } from '@/lib/auth/rate-limit';
import { logger } from '@/lib/observability/logger';
import { ResendEmailGateway } from './resend-email-gateway';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Abaixo dos 100/dia do plano grátis do Resend: a folga fica para os alertas ao operador. */
const DEFAULT_DAILY_LIMIT = 90;
const DEFAULT_CLINIC_DAILY_LIMIT = 50;
/** Parte do teto só de convite e senha: um lote de lembretes não a consome. */
const ACCESS_SHARE = 0.2;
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

/** Fatia do teto de cada tipo; as duas somam o teto, e cada uma tem ao menos 1. */
function shareOf(limit: number, kind: EmailKind): number {
  const access = Math.max(1, Math.floor(limit * ACCESS_SHARE));
  return kind === 'access' ? access : Math.max(1, limit - access);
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
    if (!(await this.withinQuota(kind))) {
      throw new SharedEmailQuotaError(this.clinicId, kind);
    }
    await this.gateway.send({
      ...message,
      replyTo: message.replyTo ?? this.replyTo ?? undefined,
    });
  }

  private async withinQuota(kind: EmailKind): Promise<boolean> {
    const { clinicDailyLimit, dailyLimit } = this.config;
    return (
      (await limiterFor(
        `shared-email-clinic-${kind}`,
        shareOf(clinicDailyLimit, kind),
      ).allow(this.clinicId)) &&
      (await limiterFor(
        `shared-email-total-${kind}`,
        shareOf(dailyLimit, kind),
      ).allow('all'))
    );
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
