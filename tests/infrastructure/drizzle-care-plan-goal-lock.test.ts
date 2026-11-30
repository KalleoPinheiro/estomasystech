import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { CarePlan } from '@/domain/clinical/care-plan';
import { CarePlanGoal } from '@/domain/clinical/care-plan-goal';
import { Patient } from '@/domain/patient/patient';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleCarePlanGoalRepository } from '@/infrastructure/persistence/drizzle/drizzle-care-plan-goal-repository';
import { DrizzleCarePlanRepository } from '@/infrastructure/persistence/drizzle/drizzle-care-plan-repositories';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const CLINIC = 'legacy-clinic';
const NOW = new Date('2026-11-30T12:00:00Z');

describe('Feature: metas do plano lidas com trava (PRO-RN-56)', () => {
  let appDb: AppDb;

  beforeAll(async () => {
    const client = await createPgliteFromTemplate();
    const db: PgliteDatabase<typeof schema> = drizzle(client, { schema });
    appDb = db as unknown as AppDb;
  });

  it('Dado metas salvas, Quando ler com trava dentro da transação, Então devolve as mesmas metas; plano sem metas devolve lista vazia', async () => {
    const patient = Patient.create({
      fullName: 'Paciente Trava',
      email: 'metas-trava-966@example.com',
      phone: '11999997966',
    });
    await new DrizzlePatientRepository(appDb, CLINIC, TEST_CIPHER).save(
      patient,
    );
    const plan = CarePlan.create({ patientId: patient.id });
    await new DrizzleCarePlanRepository(appDb, CLINIC).save(plan);
    const repo = new DrizzleCarePlanGoalRepository(appDb, CLINIC, TEST_CIPHER);
    expect(await repo.findByCarePlanIdForUpdate(plan.id)).toEqual([]);

    const goal = CarePlanGoal.create(
      { level: 'seguranca', kind: 'livre', description: 'Zero vazamento' },
      NOW,
    );
    await repo.saveAll(plan.id, [goal]);

    const read = await appDb.transaction((tx) =>
      new DrizzleCarePlanGoalRepository(
        tx as unknown as AppDb,
        CLINIC,
        TEST_CIPHER,
      ).findByCarePlanIdForUpdate(plan.id),
    );
    expect(read.map((item) => item.toState())).toEqual([goal.toState()]);
  });
});
