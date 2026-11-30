import { describe, expect, it } from 'vitest';
import {
  AREA_GOAL_DEFAULT_LEVEL,
  CarePlanGoal,
  goalLevelForDeadline,
  suggestedGoalDraft,
} from '@/domain/clinical/care-plan-goal';

// Meio-dia UTC: o mesmo dia em UTC e em São Paulo, qualquer que seja o fuso da suíte.
const NOW = new Date('2026-11-30T12:00:00Z');
const BASELINE = {
  areaMm2: 400,
  measuredAt: new Date('2026-11-28T12:00:00Z'),
};

describe('Feature: nível da meta de área acompanha o prazo (#1082, PRO-RN-56)', () => {
  it.each([
    ['2026-11-30', 'seguranca'],
    ['2026-12-15', 'seguranca'],
    ['2026-12-16', 'transicao'],
    ['2026-12-28', 'transicao'],
    ['2027-01-14', 'transicao'],
    ['2027-01-15', 'reabilitacao'],
    ['2027-01-29', 'reabilitacao'],
  ] as const)(
    'Dado prazo %s, Quando calcular o nível, Então é %s',
    (deadline, level) => {
      expect(goalLevelForDeadline(deadline, NOW)).toBe(level);
    },
  );

  it('Dado 23h30 em São Paulo (dia seguinte em UTC), Quando calcular, Então conta a partir do dia da clínica', () => {
    const previous = process.env.APP_TIMEZONE;
    process.env.APP_TIMEZONE = 'America/Sao_Paulo';
    try {
      const lateEvening = new Date('2026-12-01T02:30:00Z');
      expect(goalLevelForDeadline('2026-12-15', lateEvening)).toBe('seguranca');
      expect(goalLevelForDeadline('2026-12-16', lateEvening)).toBe('transicao');
    } finally {
      process.env.APP_TIMEZONE = previous;
    }
  });

  it('Dado meta de área sem prazo, Quando criar, Então vem em transição com 4 semanas', () => {
    const goal = CarePlanGoal.create(
      { level: 'seguranca', kind: 'area', baseline: BASELINE },
      NOW,
    );
    expect(AREA_GOAL_DEFAULT_LEVEL).toBe('transicao');
    expect(goal.deadline).toBe('2026-12-28');
    expect(goal.level).toBe('transicao');
  });

  it.each([
    ['2026-12-10', 'seguranca'],
    ['2027-01-14', 'transicao'],
    ['2027-02-20', 'reabilitacao'],
  ] as const)(
    'Dado meta de área com prazo %s e nível contraditório, Quando criar, Então o nível é %s',
    (deadline, level) => {
      const other = level === 'seguranca' ? 'reabilitacao' : 'seguranca';
      const goal = CarePlanGoal.create(
        { level: other, kind: 'area', baseline: BASELINE, deadline },
        NOW,
      );
      expect(goal.level).toBe(level);
    },
  );

  it('Dado meta escrita, Quando criar com prazo longo, Então mantém o nível escolhido', () => {
    const goal = CarePlanGoal.create(
      {
        level: 'seguranca',
        kind: 'livre',
        description: 'Zero vazamento',
        deadline: '2027-03-01',
      },
      NOW,
    );
    expect(goal.level).toBe('seguranca');
  });

  describe('Cenário: sugestão do formulário', () => {
    it('Dado tipo sem nível escolhido, Quando sugerir, Então usa o padrão do tipo', () => {
      expect(suggestedGoalDraft('livre', null, NOW)).toEqual({
        level: 'seguranca',
        deadline: '2026-12-15',
      });
      expect(suggestedGoalDraft('area', null, NOW)).toEqual({
        level: 'transicao',
        deadline: '2026-12-28',
      });
    });

    it.each([
      ['seguranca', '2026-12-15'],
      ['transicao', '2027-01-14'],
      ['reabilitacao', '2027-01-29'],
    ] as const)(
      'Dado nível %s escolhido, Quando sugerir, Então o prazo de referência cai na mesma faixa',
      (level, deadline) => {
        for (const kind of ['livre', 'area'] as const) {
          const draft = suggestedGoalDraft(kind, level, NOW);
          expect(draft).toEqual({ level, deadline });
          expect(goalLevelForDeadline(draft.deadline, NOW)).toBe(level);
        }
      },
    );
  });
});
