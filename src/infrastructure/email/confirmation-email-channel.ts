import { createHash } from 'node:crypto';
import type {
  ConfirmationEmailChannel,
  ConfirmationEmailSlot,
} from '@/application/ports/confirmation-email';
import { SharedRateLimiter } from '@/lib/auth/rate-limit';
import { logError } from '@/lib/log-error';
import { getDb } from '../persistence/drizzle/db';
import { DrizzleRateLimitStore } from '../persistence/drizzle/drizzle-rate-limit-store';
import { ResendEmailGateway } from './resend-email-gateway';
import { type SharedEmailConfig, sharedSender } from './shared-email-channel';

const DAY_MS = 24 * 60 * 60 * 1000;
const PER_ADDRESS = 1;
/** Fora do teto do canal compartilhado: pedido não gasta vaga de convite nem de senha. */
export const CONFIRMATIONS_PER_DAY = 10;

const ADDRESS_LIMITER = 'access-request-address';
const TOTAL_LIMITER = 'access-request-total';
const store = async () => new DrizzleRateLimitStore(await getDb());
const perAddress = new SharedRateLimiter(
  ADDRESS_LIMITER,
  PER_ADDRESS,
  DAY_MS,
  store,
);
const total = new SharedRateLimiter(
  TOTAL_LIMITER,
  CONFIRMATIONS_PER_DAY,
  DAY_MS,
  store,
);

async function giveBack(...keys: string[]): Promise<void> {
  try {
    const counter = await store();
    await Promise.all(
      keys.map((key) => counter.hit(key, DAY_MS, Date.now(), -1)),
    );
  } catch (error) {
    logError('Pedido de acesso: falha ao devolver a vaga', error);
  }
}

/**
 * Confirmação do pedido de acesso pela conta do canal compartilhado (ADR-125),
 * com contadores próprios por dia UTC, como a cota do Resend. O contador guarda
 * o resumo do endereço, não o endereço.
 */
export function confirmationEmailChannel(
  config: SharedEmailConfig,
): ConfirmationEmailChannel {
  const gateway = new ResendEmailGateway({
    apiKey: config.apiKey,
    from: sharedSender('', config.address),
  });
  return {
    async reserve(to): Promise<ConfirmationEmailSlot | null> {
      const day = new Date().toISOString().slice(0, 10);
      const digest = createHash('sha256').update(to).digest('hex');
      const address = `${day}:${digest}`;
      const all = `${day}:all`;
      // O endereço vem antes: repetir o mesmo e-mail não gasta o total do dia.
      if (!(await perAddress.allow(address))) return null;
      if (!(await total.allow(all))) {
        await giveBack(`${ADDRESS_LIMITER}:${address}`);
        return null;
      }
      return {
        send: (message) => gateway.send({ to, ...message }),
        release: () =>
          giveBack(`${ADDRESS_LIMITER}:${address}`, `${TOTAL_LIMITER}:${all}`),
      };
    },
  };
}
