import { beforeEach, describe, expect, it } from 'vitest';
import {
  AddCarePlanGoal,
  ListCarePlanGoals,
  SetCarePlanGoalAchieved,
} from '@/application/clinical/care-plan-goals';
import { CarePlan } from '@/domain/clinical/care-plan';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';
import {
  InMemoryCarePlanGoalRepository,
  InMemoryCarePlanRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-care-plan-repositories';
import { InMemoryConditionAssessmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-clinical-repositories';

const NOW = new Date('2026-11-30T12:00:00Z');

const measured = (
  conditionId: string,
  lengthMm: number | null,
  widthMm: number | null,
  at: string,
) =>
  ConditionAssessment.restore({
    id: `a-${conditionId}-${at}`,
    conditionId,
    lengthMm,
    widthMm,
    createdAt: new Date(at),
  });

describe('Feature: metas do plano — casos de uso (PRO-RN-56)', () => {
  let goals: InMemoryCarePlanGoalRepository;
  let carePlans: InMemoryCarePlanRepository;
  let assessments: InMemoryConditionAssessmentRepository;
  let woundPlan: CarePlan;
  let patientPlan: CarePlan;

  beforeEach(async () => {
    goals = new InMemoryCarePlanGoalRepository();
    carePlans = new InMemoryCarePlanRepository();
    assessments = new InMemoryConditionAssessmentRepository();
    woundPlan = CarePlan.create({ patientId: 'p1', conditionId: 'cond-1' });
    patientPlan = CarePlan.create({ patientId: 'p1' });
    await carePlans.save(woundPlan);
    await carePlans.save(patientPlan);
  });

  const add = () => new AddCarePlanGoal(goals, carePlans, assessments);
  const list = () => new ListCarePlanGoals(goals, carePlans, assessments);
  const mark = () => new SetCarePlanGoalAchieved(goals, carePlans);

  it('Dado plano ativo, Quando adicionar duas metas escritas, Então ficam na ordem em que entraram', async () => {
    const first = await add().execute(
      {
        carePlanId: patientPlan.id,
        level: 'seguranca',
        kind: 'livre',
        description: 'Zero vazamento',
      },
      NOW,
    );
    const second = await add().execute(
      {
        carePlanId: patientPlan.id,
        level: 'transicao',
        kind: 'livre',
        description: 'Esvazia a bolsa sozinho',
      },
      NOW,
    );

    const views = await list().execute({ carePlanId: patientPlan.id }, NOW);
    expect(views.map((view) => view.goal.id)).toEqual([first.id, second.id]);
    expect(views.map((view) => view.status)).toEqual([
      'em-andamento',
      'em-andamento',
    ]);
    expect(views.every((view) => view.latest === null)).toBe(true);
  });

  it('Dado plano inexistente ou encerrado, Quando adicionar meta, Então recusa', async () => {
    await expect(
      add().execute(
        {
          carePlanId: 'nope',
          level: 'seguranca',
          kind: 'livre',
          description: 'x',
        },
        NOW,
      ),
    ).rejects.toThrow(NotFoundError);
    await carePlans.save(patientPlan.resolve());
    await expect(
      add().execute(
        {
          carePlanId: patientPlan.id,
          level: 'seguranca',
          kind: 'livre',
          description: 'x',
        },
        NOW,
      ),
    ).rejects.toThrow('Plano de cuidados não está ativo');
  });

  it('Dado ferida com várias medidas, Quando criar meta de área, Então parte da mais recente com comprimento e largura', async () => {
    await assessments.save(measured('cond-1', 20, 20, '2026-11-10T12:00:00Z'));
    await assessments.save(measured('cond-1', 25, 20, '2026-11-20T12:00:00Z'));
    await assessments.save(
      measured('cond-1', null, null, '2026-11-25T12:00:00Z'),
    );
    await assessments.save(measured('cond-2', 1, 1, '2026-11-29T12:00:00Z'));

    const goal = await add().execute(
      { carePlanId: woundPlan.id, level: 'transicao', kind: 'area' },
      NOW,
    );

    expect(goal.area?.baselineMm2).toBe(500);
    expect(goal.area?.baselineAt).toEqual(new Date('2026-11-20T12:00:00Z'));
    expect(goal.targetAreaMm2).toBe(350);
  });

  it('Dado meta de área, Quando a avaliação seguinte chega ao alvo, Então a lista mostra atingida com a medida', async () => {
    await assessments.save(measured('cond-1', 20, 20, '2026-11-20T12:00:00Z'));
    await add().execute(
      { carePlanId: woundPlan.id, level: 'transicao', kind: 'area' },
      NOW,
    );
    await assessments.save(measured('cond-1', 14, 20, '2026-12-05T12:00:00Z'));

    const [view] = await list().execute(
      { carePlanId: woundPlan.id },
      new Date('2026-12-06T12:00:00Z'),
    );
    expect(view?.status).toBe('atingida');
    expect(view?.latest).toEqual({
      areaMm2: 280,
      measuredAt: new Date('2026-12-05T12:00:00Z'),
    });
  });

  it('Dado plano sem ferida ou ferida sem medida, Quando criar meta de área, Então recusa', async () => {
    const message =
      'Meta de área precisa de uma avaliação com comprimento e largura medidos';
    await expect(
      add().execute(
        { carePlanId: patientPlan.id, level: 'transicao', kind: 'area' },
        NOW,
      ),
    ).rejects.toThrow(message);
    await expect(
      add().execute(
        { carePlanId: woundPlan.id, level: 'transicao', kind: 'area' },
        NOW,
      ),
    ).rejects.toThrow(ValidationError);
    expect(await goals.findByCarePlanId(woundPlan.id)).toEqual([]);
  });

  it('Dado meta escrita, Quando marcar e reabrir, Então grava só essa meta', async () => {
    const target = await add().execute(
      {
        carePlanId: patientPlan.id,
        level: 'seguranca',
        kind: 'livre',
        description: 'Zero vazamento',
      },
      NOW,
    );
    const other = await add().execute(
      {
        carePlanId: patientPlan.id,
        level: 'reabilitacao',
        kind: 'livre',
        description: 'Volta ao trabalho',
      },
      NOW,
    );

    const later = new Date('2026-12-10T12:00:00Z');
    const achieved = await mark().execute(
      { carePlanId: patientPlan.id, goalId: target.id, achieved: true },
      later,
    );
    expect(achieved.achievedAt).toEqual(later);
    let views = await list().execute({ carePlanId: patientPlan.id }, later);
    expect(views.map((view) => view.status)).toEqual([
      'atingida',
      'em-andamento',
    ]);
    expect(views[1]?.goal.id).toBe(other.id);

    await mark().execute(
      { carePlanId: patientPlan.id, goalId: target.id, achieved: false },
      later,
    );
    views = await list().execute({ carePlanId: patientPlan.id }, later);
    expect(views[0]?.status).toBe('em-andamento');
    expect(views[0]?.goal.achievedAt).toBeNull();
  });

  it('Dado meta inexistente ou plano inexistente, Quando marcar ou listar, Então não encontra', async () => {
    await expect(
      mark().execute(
        { carePlanId: patientPlan.id, goalId: 'nope', achieved: true },
        NOW,
      ),
    ).rejects.toThrow(NotFoundError);
    await expect(list().execute({ carePlanId: 'nope' }, NOW)).rejects.toThrow(
      NotFoundError,
    );
  });
});
