import { describe, expect, it } from 'vitest';
import { aggregateProduction } from '@/application/reports/production';
import type {
  BillingRef,
  CommissionRule,
  ProducedSession,
} from '@/domain/billing/commission';
import { buildStatement } from '@/domain/billing/commission-payout';

const NOW = new Date('2026-12-31T12:00:00Z');
const paid: BillingRef = {
  status: 'paid',
  issuedAt: new Date('2026-12-10T12:00:00Z'),
  dueDate: null,
};
const FIXED: CommissionRule = { kind: 'fixed', centsPerSession: 5000 };

const session = (
  appointmentId: string,
  overrides: Partial<ProducedSession> = {},
): ProducedSession => ({
  appointmentId,
  professionalId: 'prof-1',
  procedure: 'Curativo',
  sessionDate: new Date('2026-12-10T12:00:00Z'),
  listPriceCents: 0,
  invoice: null,
  package: null,
  ...overrides,
});

describe('Feature: consulta de valor zero não gera repasse de valor fixo (DEV-257)', () => {
  it('Dada consulta de valor zero, Quando montar o extrato de valor fixo, Então ela não entra no repasse', () => {
    const statement = buildStatement([session('zero')], [], FIXED, NOW);

    expect(statement.payable).toEqual([]);
    expect(statement.payableCents).toBe(0);
  });

  it('Dadas uma consulta de valor zero e uma de um centavo, Quando montar o extrato, Então só a que tem valor gera o fixo', () => {
    const statement = buildStatement(
      [
        session('zero'),
        session('centavo', { listPriceCents: 1, invoice: paid }),
      ],
      [],
      FIXED,
      NOW,
    );

    expect(statement.payable.map((item) => item.appointmentId)).toEqual([
      'centavo',
    ]);
    expect(statement.payableCents).toBe(5000);
  });

  it('Dada consulta de valor zero, Quando abrir o relatório, Então a sessão conta e o repasse fixo é zero', () => {
    const { byProfessional } = aggregateProduction(
      [session('zero')],
      NOW,
      () => FIXED,
    );

    expect(byProfessional).toEqual([
      {
        professionalId: 'prof-1',
        count: 1,
        revenueCents: 0,
        releasedCommissionCents: 0,
        pendingCommissionCents: 0,
      },
    ]);
  });

  it('Dada consulta de valor zero coberta por plano pago, Quando montar o extrato de valor fixo, Então também não gera repasse', () => {
    const statement = buildStatement(
      [
        session('plano', {
          package: { priceCents: 50000, totalSessions: 5, invoice: paid },
        }),
      ],
      [],
      FIXED,
      NOW,
    );

    expect(statement.payableCents).toBe(0);
  });
});
