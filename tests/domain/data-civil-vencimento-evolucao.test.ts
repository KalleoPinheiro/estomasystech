import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evolutionDays } from '@/domain/clinical/wound-profile';
import { SupplyBatch } from '@/domain/inventory/supply-batch';
import { civilDaysUntil, endOfCivilDay } from '@/domain/shared/time-zone';

/**
 * Datas civis (#1044, ADR-073): a validade do lote e o início da condição são gravados à
 * meia-noite UTC do dia digitado, que em São Paulo ainda é 21h do dia anterior.
 */
const VALIDADE_01_08 = new Date('2026-08-01T00:00:00.000Z');
const sp = (iso: string) => new Date(`${iso}-03:00`);

const lote = () =>
  SupplyBatch.create({
    supplyId: 'sup-1',
    quantity: 5,
    expiresAt: VALIDADE_01_08,
  });

beforeEach(() => {
  vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Feature: lote vale até o fim do dia da validade (#1044)', () => {
  it('Dado validade 01/08, Quando são 31/07 às 22h em SP, Então ainda não venceu', () => {
    expect(lote().isExpired(sp('2026-07-31T22:00:00'))).toBe(false);
  });

  it('Dado validade 01/08, Quando são 01/08 às 23h59 em SP, Então ainda não venceu', () => {
    expect(lote().isExpired(sp('2026-08-01T23:59:00'))).toBe(false);
  });

  it('Dado validade 01/08, Quando chega 02/08 às 00h em SP, Então venceu', () => {
    expect(lote().isExpired(sp('2026-08-02T00:00:00'))).toBe(true);
  });

  it('Dado validade 01/08, Então o fim do dia é 02/08 00h em SP', () => {
    expect(endOfCivilDay(VALIDADE_01_08).toISOString()).toBe(
      '2026-08-02T03:00:00.000Z',
    );
  });

  it('Dado validade 01/08, Quando faltam 30 dias para o fim do dia, Então entra no aviso; antes, não', () => {
    expect(lote().expiresWithinDays(30, sp('2026-07-03T00:00:00'))).toBe(true);
    expect(lote().expiresWithinDays(30, sp('2026-07-02T23:00:00'))).toBe(false);
  });
});

describe('Feature: tempo de evolução em dias de calendário (#1044)', () => {
  it('Dado início 01/08, Quando é 02/08 às 22h em SP, Então conta 1 dia', () => {
    expect(evolutionDays(VALIDADE_01_08, sp('2026-08-02T22:00:00'))).toBe(1);
  });

  it('Dado início 01/08, Quando é 01/08 às 23h em SP, Então conta 0 dia', () => {
    expect(evolutionDays(VALIDADE_01_08, sp('2026-08-01T23:00:00'))).toBe(0);
  });

  it('Dado início 01/08, Quando é 31/07 às 22h em SP, Então dia civil futuro dá -1 e o tempo não fica negativo', () => {
    expect(civilDaysUntil(VALIDADE_01_08, sp('2026-07-31T22:00:00'))).toBe(-1);
    expect(evolutionDays(VALIDADE_01_08, sp('2026-07-31T22:00:00'))).toBe(0);
  });

  it('Dado início 01/08, Quando é 30/10 às 21h30 em SP, Então conta 90 dias, sem o dia a mais', () => {
    expect(evolutionDays(VALIDADE_01_08, sp('2026-10-30T21:30:00'))).toBe(90);
  });
});
