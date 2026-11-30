import { describe, expect, it } from 'vitest';
import { CarePlanGoal } from '@/domain/clinical/care-plan-goal';
import { toCarePlanGoalDto } from '@/lib/dto';

const NOW = new Date('2026-11-30T12:00:00Z');

describe('Feature: DTO da meta do plano (PRO-RN-56)', () => {
  it('Dado meta escrita atingida, Quando montar o DTO, Então não traz o bloco de área', () => {
    const at = new Date('2026-12-02T12:00:00Z');
    const goal = CarePlanGoal.create(
      { level: 'seguranca', kind: 'livre', description: 'Zero vazamento' },
      NOW,
    ).markAchieved(at);

    expect(
      toCarePlanGoalDto({ goal, status: 'atingida', latest: null }),
    ).toEqual({
      id: goal.id,
      level: 'seguranca',
      kind: 'livre',
      description: 'Zero vazamento',
      deadline: '2026-12-15',
      achievedAt: at.toISOString(),
      status: 'atingida',
      createdAt: NOW.toISOString(),
    });
  });

  it('Dado meta de área, Quando montar o DTO, Então traz partida, alvo e a última medida', () => {
    const goal = CarePlanGoal.create(
      {
        level: 'transicao',
        kind: 'area',
        baseline: {
          areaMm2: 400,
          measuredAt: new Date('2026-11-28T12:00:00Z'),
        },
      },
      NOW,
    );
    const dto = toCarePlanGoalDto({
      goal,
      status: 'em-andamento',
      latest: { areaMm2: 350, measuredAt: NOW },
    });
    expect(dto.achievedAt).toBeNull();
    expect(dto.area).toEqual({
      baselineMm2: 400,
      baselineAt: '2026-11-28T12:00:00.000Z',
      reductionPercent: 30,
      targetMm2: 280,
      latestMm2: 350,
    });
    expect(
      toCarePlanGoalDto({ goal, status: 'em-andamento', latest: null }).area
        ?.latestMm2,
    ).toBeNull();
  });
});
