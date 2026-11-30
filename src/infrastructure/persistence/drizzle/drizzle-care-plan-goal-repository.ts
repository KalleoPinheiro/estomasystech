import { eq } from 'drizzle-orm';
import {
  CarePlanGoal,
  type CarePlanGoalArea,
  type CarePlanGoalKind,
  type CarePlanGoalLevel,
} from '@/domain/clinical/care-plan-goal';
import type { CarePlanGoalRepository } from '@/domain/clinical/clinical-repositories';
import type { FieldCipher } from '@/lib/data-cipher';
import type { AppDb } from './db';
import { carePlans } from './schema';
import { withTenant } from './tenant-scope';

/** Forma gravada de uma meta: datas em ISO, dentro do JSON cifrado. */
interface StoredGoal {
  id: string;
  level: CarePlanGoalLevel;
  kind: CarePlanGoalKind;
  description: string | null;
  deadline: string;
  achievedAt: string | null;
  area: {
    baselineMm2: number;
    baselineAt: string;
    reductionPercent: number;
  } | null;
  createdAt: string;
}

const toStored = (goal: CarePlanGoal): StoredGoal => {
  const state = goal.toState();
  return {
    ...state,
    achievedAt: state.achievedAt?.toISOString() ?? null,
    area: state.area
      ? { ...state.area, baselineAt: state.area.baselineAt.toISOString() }
      : null,
    createdAt: state.createdAt.toISOString(),
  };
};

const fromStored = (stored: StoredGoal): CarePlanGoal => {
  const area: CarePlanGoalArea | null = stored.area
    ? { ...stored.area, baselineAt: new Date(stored.area.baselineAt) }
    : null;
  return CarePlanGoal.restore({
    ...stored,
    achievedAt: stored.achievedAt ? new Date(stored.achievedAt) : null,
    area,
    createdAt: new Date(stored.createdAt),
  });
};

/**
 * Metas do plano (#966, PRO-RN-56) numa coluna de `care_plans`, em JSON cifrado: é texto
 * clínico do paciente e nunca é consultado por partes (padrão do ADR-116).
 */
export class DrizzleCarePlanGoalRepository implements CarePlanGoalRepository {
  constructor(
    private readonly db: AppDb,
    private readonly clinicId: string | null,
    private readonly cipher: FieldCipher,
  ) {}

  async findByCarePlanId(carePlanId: string): Promise<CarePlanGoal[]> {
    return this.decode(await this.query(carePlanId).limit(1));
  }

  async findByCarePlanIdForUpdate(carePlanId: string): Promise<CarePlanGoal[]> {
    return this.decode(await this.query(carePlanId).limit(1).for('update'));
  }

  private query(carePlanId: string) {
    return this.db
      .select({ goals: carePlans.goals })
      .from(carePlans)
      .where(
        withTenant(carePlans, this.clinicId, eq(carePlans.id, carePlanId)),
      );
  }

  private decode(rows: { goals: string | null }[]): CarePlanGoal[] {
    const raw = rows[0]?.goals;
    if (!raw) return [];
    const stored = JSON.parse(this.cipher.decrypt(raw)) as StoredGoal[];
    return stored.map(fromStored);
  }

  async saveAll(
    carePlanId: string,
    goals: readonly CarePlanGoal[],
  ): Promise<void> {
    if (this.clinicId === null) {
      throw new Error(
        'Papel de sistema não pode salvar metas do plano (somente leitura cross-empresa)',
      );
    }
    const goalsValue =
      goals.length === 0
        ? null
        : this.cipher.encrypt(JSON.stringify(goals.map(toStored)));
    await this.db
      .update(carePlans)
      .set({ goals: goalsValue })
      .where(
        withTenant(carePlans, this.clinicId, eq(carePlans.id, carePlanId)),
      );
  }
}
