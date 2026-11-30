import type { CarePlan } from '@/domain/clinical/care-plan';
import {
  type AreaMeasure,
  CarePlanGoal,
  type CarePlanGoalKind,
  type CarePlanGoalLevel,
  type CarePlanGoalStatus,
} from '@/domain/clinical/care-plan-goal';
import type {
  CarePlanGoalRepository,
  CarePlanRepository,
  ConditionAssessmentRepository,
} from '@/domain/clinical/clinical-repositories';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';

export interface CarePlanGoalView {
  goal: CarePlanGoal;
  status: CarePlanGoalStatus;
  /** Medida mais recente da ferida do plano (meta de área); nula sem medida. */
  latest: AreaMeasure | null;
}

/** Medida de área mais recente da condição do plano, ou nula sem condição ou sem medida. */
async function latestAreaOf(
  assessments: ConditionAssessmentRepository,
  plan: CarePlan,
): Promise<AreaMeasure | null> {
  if (!plan.conditionId) return null;
  const measured = (await assessments.findByConditionId(plan.conditionId))
    .flatMap((assessment) =>
      assessment.areaMm2 == null
        ? []
        : [{ areaMm2: assessment.areaMm2, measuredAt: assessment.createdAt }],
    )
    .sort((a, b) => b.measuredAt.getTime() - a.measuredAt.getTime());
  return measured[0] ?? null;
}

async function activePlan(
  carePlans: CarePlanRepository,
  id: string,
): Promise<CarePlan> {
  const plan = await carePlans.findById(id);
  if (!plan) {
    throw new NotFoundError('Plano de cuidados', id);
  }
  if (!plan.isActive) {
    throw new ValidationError('Plano de cuidados não está ativo');
  }
  return plan;
}

export interface AddCarePlanGoalInput {
  carePlanId: string;
  level: CarePlanGoalLevel;
  kind: CarePlanGoalKind;
  description?: string | null;
  deadline?: string | null;
  reductionPercent?: number | null;
}

/**
 * Nova meta no plano (#966, PRO-RN-56). A meta de área parte da última medida da ferida do
 * plano e calcula a área-alvo; sem ferida medida, é recusada.
 */
export class AddCarePlanGoal {
  constructor(
    private readonly goals: CarePlanGoalRepository,
    private readonly carePlans: CarePlanRepository,
    private readonly assessments: ConditionAssessmentRepository,
  ) {}

  async execute(input: AddCarePlanGoalInput, now: Date): Promise<CarePlanGoal> {
    const plan = await activePlan(this.carePlans, input.carePlanId);
    const baseline =
      input.kind === 'area' ? await latestAreaOf(this.assessments, plan) : null;
    const goal = CarePlanGoal.create({ ...input, baseline }, now);
    const current = await this.goals.findByCarePlanIdForUpdate(plan.id);
    await this.goals.saveAll(plan.id, [...current, goal]);
    return goal;
  }
}

/** Marca ou desmarca a meta livre como atingida no retorno (PRO-RN-56). */
export class SetCarePlanGoalAchieved {
  constructor(
    private readonly goals: CarePlanGoalRepository,
    private readonly carePlans: CarePlanRepository,
  ) {}

  async execute(
    input: { carePlanId: string; goalId: string; achieved: boolean },
    now: Date,
  ): Promise<CarePlanGoal> {
    const plan = await activePlan(this.carePlans, input.carePlanId);
    const current = await this.goals.findByCarePlanIdForUpdate(plan.id);
    const goal = current.find((item) => item.id === input.goalId);
    if (!goal) {
      throw new NotFoundError('Meta do plano', input.goalId);
    }
    const updated = input.achieved
      ? goal.markAchieved(now)
      : goal.unmarkAchieved();
    await this.goals.saveAll(
      plan.id,
      current.map((item) => (item.id === goal.id ? updated : item)),
    );
    return updated;
  }
}

/** Metas do plano com a situação de hoje, na ordem em que foram criadas. */
export class ListCarePlanGoals {
  constructor(
    private readonly goals: CarePlanGoalRepository,
    private readonly carePlans: CarePlanRepository,
    private readonly assessments: ConditionAssessmentRepository,
  ) {}

  async execute(
    input: { carePlanId: string },
    now: Date,
  ): Promise<CarePlanGoalView[]> {
    const plan = await this.carePlans.findById(input.carePlanId);
    if (!plan) {
      throw new NotFoundError('Plano de cuidados', input.carePlanId);
    }
    const goals = await this.goals.findByCarePlanId(plan.id);
    const latest = goals.some((goal) => goal.kind === 'area')
      ? await latestAreaOf(this.assessments, plan)
      : null;
    return goals.map((goal) => ({
      goal,
      status: goal.status(now, latest),
      latest: goal.kind === 'area' ? latest : null,
    }));
  }
}
