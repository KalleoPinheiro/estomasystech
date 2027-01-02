import { startOfZonedDay } from '../shared/time-zone';

/**
 * Primeiro dia aceito como data de pagamento (FIN-RN-21). É trava de digitação
 * (ano 0202), não prazo: recebimento antigo de verdade continua valendo.
 */
export const EARLIEST_PAYMENT_DAY = '2000-01-01';

/** `true` quando o pagamento é anterior ao primeiro dia aceito, no fuso da clínica. */
export function isPaymentDateTooOld(paidAt: Date): boolean {
  return paidAt < startOfZonedDay(2000, 1, 1);
}
