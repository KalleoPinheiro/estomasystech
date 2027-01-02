import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EARLIEST_PAYMENT_DAY,
  isPaymentDateTooOld,
} from '@/domain/billing/payment-date';
import { zonedDateKey } from '@/domain/shared/time-zone';

describe('Feature: primeiro dia aceito no pagamento (DEV-275)', () => {
  beforeEach(() => vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo'));
  afterEach(() => vi.unstubAllEnvs());

  const FIRST_INSTANT = new Date('2000-01-01T02:00:00.000Z');

  it('Dado o primeiro instante de 01/01/2000 na clínica, Então aceita e é o dia anunciado na tela', () => {
    expect(isPaymentDateTooOld(FIRST_INSTANT)).toBe(false);
    expect(zonedDateKey(FIRST_INSTANT)).toBe(EARLIEST_PAYMENT_DAY);
  });

  it.each([
    new Date(FIRST_INSTANT.getTime() - 1),
    new Date('0202-01-15T15:00:00.000Z'),
    new Date('0026-01-15T15:00:00.000Z'),
  ])('Dado um instante anterior (%s), Então é antigo demais', (date) => {
    expect(isPaymentDateTooOld(date)).toBe(true);
  });
});
