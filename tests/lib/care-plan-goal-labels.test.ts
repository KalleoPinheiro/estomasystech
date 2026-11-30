import { describe, expect, it } from 'vitest';
import {
  CARE_PLAN_GOAL_LEVEL_LABELS,
  CARE_PLAN_GOAL_STATUS_BADGE,
  CARE_PLAN_GOAL_STATUS_LABELS,
  goalAreaSummary,
} from '@/lib/care-plan-goal-labels';

describe('Feature: rótulos das metas do plano (PRO-RN-56)', () => {
  it('Dado os níveis e situações, Quando rotular, Então mostra o prazo de referência e a cor do selo', () => {
    expect(CARE_PLAN_GOAL_LEVEL_LABELS).toEqual({
      seguranca: 'Segurança (até 15 dias)',
      transicao: 'Transição e treino (15 a 45 dias)',
      reabilitacao: 'Reabilitação (acima de 45 dias)',
    });
    expect(CARE_PLAN_GOAL_STATUS_LABELS).toEqual({
      atingida: 'Atingida',
      'em-andamento': 'Em andamento',
      'prazo-vencido': 'Prazo vencido',
    });
    expect(CARE_PLAN_GOAL_STATUS_BADGE).toEqual({
      atingida: 'completed',
      'em-andamento': 'scheduled',
      'prazo-vencido': 'no_show',
    });
  });

  it('Dado meta de área, Quando resumir, Então mostra partida e alvo em cm² e a última medida quando houver', () => {
    const area = {
      baselineMm2: 400,
      baselineAt: '2026-11-28T12:00:00.000Z',
      reductionPercent: 30,
      targetMm2: 280,
      latestMm2: null,
    };
    expect(goalAreaSummary(area)).toBe(
      'Reduzir 30% da área: de 4 cm² para 2,8 cm²',
    );
    expect(goalAreaSummary({ ...area, latestMm2: 333 })).toBe(
      'Reduzir 30% da área: de 4 cm² para 2,8 cm² · última medida 3,33 cm²',
    );
  });
});
