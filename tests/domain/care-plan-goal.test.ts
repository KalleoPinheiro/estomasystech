import { describe, expect, it } from 'vitest';
import {
  AREA_GOAL_DEFAULT_DAYS,
  AREA_GOAL_DEFAULT_PERCENT,
  CARE_PLAN_GOAL_TEXT_MAX,
  CarePlanGoal,
  type CarePlanGoalProps,
  dateKeyPlusDays,
  GOAL_LEVEL_DEFAULT_DAYS,
  isDateKey,
  suggestedGoalDeadline,
} from '@/domain/clinical/care-plan-goal';
import { ValidationError } from '@/domain/shared/errors';

// Meio-dia UTC: o mesmo dia em UTC e em São Paulo, qualquer que seja o fuso da suíte.
const NOW = new Date('2026-11-30T12:00:00Z');
const BASELINE = {
  areaMm2: 400,
  measuredAt: new Date('2026-11-28T12:00:00Z'),
};

const livre = (over: Partial<CarePlanGoalProps> = {}) =>
  CarePlanGoal.create(
    {
      level: 'seguranca',
      kind: 'livre',
      description: 'Zero vazamento entre trocas',
      ...over,
    },
    NOW,
  );

const area = (over: Partial<CarePlanGoalProps> = {}) =>
  CarePlanGoal.create(
    { level: 'transicao', kind: 'area', baseline: BASELINE, ...over },
    NOW,
  );

describe('Feature: metas do plano em três níveis (PRO-RN-56)', () => {
  describe('Cenário: datas civis', () => {
    it('Dado AAAA-MM-DD, Quando validar, Então aceita só dia que existe no calendário', () => {
      expect(isDateKey('2026-12-15')).toBe(true);
      expect(isDateKey('2028-02-29')).toBe(true);
      expect(isDateKey('2026-02-29')).toBe(false);
      expect(isDateKey('2026-13-01')).toBe(false);
      expect(isDateKey('2026-04-31')).toBe(false);
      expect(isDateKey('15/12/2026')).toBe(false);
      expect(isDateKey('2026-12-15T00:00')).toBe(false);
      expect(isDateKey('x2026-12-15')).toBe(false);
    });

    it('Dado um instante, Quando somar dias, Então conta a partir do dia no fuso da clínica', () => {
      expect(dateKeyPlusDays(NOW, 0)).toBe('2026-11-30');
      expect(dateKeyPlusDays(NOW, 15)).toBe('2026-12-15');
      expect(dateKeyPlusDays(NOW, 31)).toBe('2026-12-31');
      expect(dateKeyPlusDays(NOW, 32)).toBe('2027-01-01');
    });

    it('Dado nível e tipo, Quando sugerir o prazo, Então usa 15, 45 e 60 dias e 4 semanas na meta de área', () => {
      expect(GOAL_LEVEL_DEFAULT_DAYS).toEqual({
        seguranca: 15,
        transicao: 45,
        reabilitacao: 60,
      });
      expect(AREA_GOAL_DEFAULT_DAYS).toBe(28);
      expect(AREA_GOAL_DEFAULT_PERCENT).toBe(30);
      expect(suggestedGoalDeadline('seguranca', 'livre', NOW)).toBe(
        '2026-12-15',
      );
      expect(suggestedGoalDeadline('transicao', 'livre', NOW)).toBe(
        '2027-01-14',
      );
      expect(suggestedGoalDeadline('reabilitacao', 'livre', NOW)).toBe(
        '2027-01-29',
      );
      expect(suggestedGoalDeadline('reabilitacao', 'area', NOW)).toBe(
        '2026-12-28',
      );
    });
  });

  describe('Cenário: criar meta escrita', () => {
    it('Dado texto e nível sem prazo, Quando criar, Então usa o prazo do nível e nasce não atingida', () => {
      const goal = livre({ description: '  Zero   vazamento  ' });
      expect(goal.description).toBe('Zero vazamento');
      expect(goal.level).toBe('seguranca');
      expect(goal.kind).toBe('livre');
      expect(goal.deadline).toBe('2026-12-15');
      expect(goal.achievedAt).toBeNull();
      expect(goal.area).toBeNull();
      expect(goal.targetAreaMm2).toBeNull();
      expect(goal.createdAt).toBe(NOW);
      expect(goal.id).toMatch(/\S/);
    });

    it('Dado prazo informado, Quando criar, Então guarda o prazo; hoje vale, ontem não', () => {
      expect(livre({ deadline: ' 2026-12-01 ' }).deadline).toBe('2026-12-01');
      expect(livre({ deadline: '2026-11-30' }).deadline).toBe('2026-11-30');
      expect(() => livre({ deadline: '2026-11-29' })).toThrow(
        'Prazo da meta não pode ser no passado',
      );
      expect(() => livre({ deadline: '2026-02-30' })).toThrow(
        'Prazo da meta deve ser uma data válida',
      );
    });

    it('Dado prazo em branco, Quando criar, Então usa o sugerido', () => {
      expect(livre({ deadline: '  ' }).deadline).toBe('2026-12-15');
      expect(livre({ deadline: null }).deadline).toBe('2026-12-15');
    });

    it('Dado meta escrita sem texto, Quando criar, Então recusa', () => {
      expect(() => livre({ description: '   ' })).toThrow('Descreva a meta');
      expect(() => livre({ description: null })).toThrow(ValidationError);
    });

    it('Dado texto no limite, Quando criar, Então aceita; um caractere a mais recusa', () => {
      const limit = 'x'.repeat(CARE_PLAN_GOAL_TEXT_MAX);
      expect(livre({ description: limit }).description).toBe(limit);
      expect(() => livre({ description: `${limit}x` })).toThrow(
        `Meta deve ter no máximo ${CARE_PLAN_GOAL_TEXT_MAX} caracteres`,
      );
    });

    it('Dado nível ou tipo desconhecido, Quando criar, Então recusa', () => {
      expect(() =>
        livre({ level: 'outro' as CarePlanGoalProps['level'] }),
      ).toThrow('Nível da meta inválido');
      expect(() =>
        livre({ kind: 'outro' as CarePlanGoalProps['kind'] }),
      ).toThrow('Tipo de meta inválido');
    });
  });

  describe('Cenário: meta de área', () => {
    it('Dado a última medida, Quando criar sem percentual, Então reduz 30% em 4 semanas e calcula o alvo', () => {
      const goal = area({ description: '  ' });
      expect(goal.description).toBeNull();
      expect(goal.deadline).toBe('2026-12-28');
      expect(goal.area).toEqual({
        baselineMm2: 400,
        baselineAt: BASELINE.measuredAt,
        reductionPercent: 30,
      });
      expect(goal.targetAreaMm2).toBe(280);
    });

    it('Dado percentual informado, Quando criar, Então o alvo arredonda para baixo', () => {
      expect(area({ reductionPercent: 25 }).targetAreaMm2).toBe(300);
      expect(
        area({
          baseline: { ...BASELINE, areaMm2: 333 },
          reductionPercent: 50,
        }).targetAreaMm2,
      ).toBe(166);
      expect(area({ reductionPercent: 100 }).targetAreaMm2).toBe(0);
      expect(area({ reductionPercent: 1 }).targetAreaMm2).toBe(396);
    });

    it('Dado percentual fora de 1 a 100 ou fracionário, Quando criar, Então recusa', () => {
      for (const reductionPercent of [0, 101, 12.5]) {
        expect(() => area({ reductionPercent })).toThrow(
          'Redução da área deve ser um percentual inteiro de 1 a 100',
        );
      }
    });

    it('Dado ferida sem medida, Quando criar, Então recusa', () => {
      const message =
        'Meta de área precisa de uma avaliação com comprimento e largura medidos';
      expect(() => area({ baseline: null })).toThrow(message);
      expect(() => area({ baseline: { ...BASELINE, areaMm2: 0 } })).toThrow(
        message,
      );
    });

    it('Dado meta de área, Quando tentar marcar como atingida, Então recusa', () => {
      expect(() => area().markAchieved(NOW)).toThrow(
        'Meta de área é conferida pela avaliação, não marcada à mão',
      );
    });
  });

  describe('Cenário: situação no retorno', () => {
    const later = new Date('2026-12-10T12:00:00Z');
    const afterDeadline = new Date('2026-12-16T12:00:00Z');

    it('Dado meta escrita, Quando marcar e reabrir, Então a situação acompanha e o original não muda', () => {
      const goal = livre();
      expect(goal.status(later)).toBe('em-andamento');
      expect(goal.status(afterDeadline)).toBe('prazo-vencido');
      // No último dia do prazo ainda está em andamento.
      expect(goal.status(new Date('2026-12-15T12:00:00Z'))).toBe(
        'em-andamento',
      );

      const achieved = goal.markAchieved(later);
      expect(achieved.achievedAt).toBe(later);
      expect(achieved.status(afterDeadline)).toBe('atingida');
      expect(goal.achievedAt).toBeNull();

      const reopened = achieved.unmarkAchieved();
      expect(reopened.achievedAt).toBeNull();
      expect(reopened.status(later)).toBe('em-andamento');
    });

    it('Dado meta de área, Quando a medida nova chega ao alvo, Então está atingida', () => {
      const goal = area();
      const at = new Date('2026-12-05T12:00:00Z');
      expect(goal.status(later, { areaMm2: 280, measuredAt: at })).toBe(
        'atingida',
      );
      expect(goal.status(later, { areaMm2: 200, measuredAt: at })).toBe(
        'atingida',
      );
    });

    it('Dado meta de área, Quando a medida nova não chega ao alvo, Então segue pelo prazo', () => {
      const goal = area();
      const at = new Date('2026-12-05T12:00:00Z');
      const deadlinePassed = new Date('2026-12-29T12:00:00Z');
      expect(goal.status(later, { areaMm2: 281, measuredAt: at })).toBe(
        'em-andamento',
      );
      expect(
        goal.status(deadlinePassed, { areaMm2: 281, measuredAt: at }),
      ).toBe('prazo-vencido');
      expect(goal.status(later, null)).toBe('em-andamento');
      expect(goal.status(later)).toBe('em-andamento');
    });

    it('Dado só a medida de partida (ou uma anterior), Quando conferir, Então não conta como atingida', () => {
      const goal = area({ reductionPercent: 100 });
      expect(
        goal.status(later, { areaMm2: 0, measuredAt: BASELINE.measuredAt }),
      ).toBe('em-andamento');
      expect(
        goal.status(later, {
          areaMm2: 0,
          measuredAt: new Date('2026-11-01T12:00:00Z'),
        }),
      ).toBe('em-andamento');
    });
  });

  it('Dado estado gravado, Quando restaurar, Então devolve os mesmos campos', () => {
    const goal = area({ description: 'Bordas aderidas' });
    const restored = CarePlanGoal.restore(goal.toState());
    expect(restored.toState()).toEqual(goal.toState());
    expect(restored.id).toBe(goal.id);
  });
});
