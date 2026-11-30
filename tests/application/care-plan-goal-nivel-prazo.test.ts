import { beforeEach, describe, expect, it } from 'vitest';
import {
  AddCarePlanGoal,
  ListCarePlanGoals,
} from '@/application/clinical/care-plan-goals';
import { CarePlan } from '@/domain/clinical/care-plan';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import {
  InMemoryCarePlanGoalRepository,
  InMemoryCarePlanRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-care-plan-repositories';
import { InMemoryConditionAssessmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-clinical-repositories';

const NOW = new Date('2026-11-30T12:00:00Z');

describe('Feature: meta de área com nível pelo prazo — caso de uso (#1082)', () => {
  let goals: InMemoryCarePlanGoalRepository;
  let carePlans: InMemoryCarePlanRepository;
  let assessments: InMemoryConditionAssessmentRepository;
  let plan: CarePlan;

  beforeEach(async () => {
    goals = new InMemoryCarePlanGoalRepository();
    carePlans = new InMemoryCarePlanRepository();
    assessments = new InMemoryConditionAssessmentRepository();
    plan = CarePlan.create({ patientId: 'p1', conditionId: 'cond-1' });
    await carePlans.save(plan);
    await assessments.save(
      ConditionAssessment.restore({
        id: 'a1',
        conditionId: 'cond-1',
        lengthMm: 20,
        widthMm: 20,
        createdAt: new Date('2026-11-20T12:00:00Z'),
      }),
    );
  });

  const add = () => new AddCarePlanGoal(goals, carePlans, assessments);

  it('Dado meta de área enviada como segurança sem prazo, Quando salvar, Então grava transição com 4 semanas', async () => {
    const goal = await add().execute(
      { carePlanId: plan.id, level: 'seguranca', kind: 'area' },
      NOW,
    );
    expect(goal.level).toBe('transicao');
    expect(goal.deadline).toBe('2026-12-28');
  });

  it.each([
    ['2026-12-15', 'seguranca'],
    ['2027-01-14', 'transicao'],
    ['2027-01-15', 'reabilitacao'],
  ] as const)(
    'Dado prazo %s, Quando salvar meta de área, Então a lista mostra o nível %s',
    async (deadline, level) => {
      await add().execute(
        { carePlanId: plan.id, level: 'transicao', kind: 'area', deadline },
        NOW,
      );
      const [view] = await new ListCarePlanGoals(
        goals,
        carePlans,
        assessments,
      ).execute({ carePlanId: plan.id }, NOW);
      expect(view?.goal.level).toBe(level);
      expect(view?.goal.deadline).toBe(deadline);
    },
  );
});
