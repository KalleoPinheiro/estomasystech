import { eq } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { CarePlan } from '@/domain/clinical/care-plan';
import { CarePlanGoal } from '@/domain/clinical/care-plan-goal';
import { Patient } from '@/domain/patient/patient';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleCarePlanGoalRepository } from '@/infrastructure/persistence/drizzle/drizzle-care-plan-goal-repository';
import { DrizzleCarePlanRepository } from '@/infrastructure/persistence/drizzle/drizzle-care-plan-repositories';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import { DrizzleRetentionRepository } from '@/infrastructure/persistence/drizzle/drizzle-retention-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const CLINIC = 'legacy-clinic';
const OTHER = 'clinic-goal-b';
const NOW = new Date('2026-11-30T12:00:00Z');

describe('Feature: persistência das metas do plano (PRO-RN-56)', () => {
  let db: PgliteDatabase<typeof schema>;
  let appDb: AppDb;
  let counter = 0;

  beforeAll(async () => {
    const client = await createPgliteFromTemplate();
    db = drizzle(client, { schema });
    appDb = db as unknown as AppDb;
    await db.insert(schema.clinics).values({
      id: OTHER,
      name: 'Clínica B',
      createdBy: 'test',
      createdAt: new Date(),
    });
  });

  const repo = (clinicId: string | null = CLINIC) =>
    new DrizzleCarePlanGoalRepository(appDb, clinicId, TEST_CIPHER);

  const seedPlan = async (createdAt?: Date) => {
    counter += 1;
    const patient = Patient.create({
      fullName: 'Paciente Metas',
      email: `metas-966-${counter}@example.com`,
      phone: `1199998${String(counter).padStart(4, '0')}`,
    });
    await new DrizzlePatientRepository(appDb, CLINIC, TEST_CIPHER).save(
      patient,
    );
    const plan = CarePlan.create({ patientId: patient.id });
    await new DrizzleCarePlanRepository(appDb, CLINIC).save(plan);
    if (createdAt) {
      await db
        .update(schema.patients)
        .set({ createdAt })
        .where(eq(schema.patients.id, patient.id));
      await db
        .update(schema.carePlans)
        .set({ createdAt })
        .where(eq(schema.carePlans.id, plan.id));
    }
    return { patient, plan };
  };

  const goals = () => [
    CarePlanGoal.create(
      {
        level: 'seguranca',
        kind: 'livre',
        description: 'Zero vazamento entre trocas',
      },
      NOW,
    ).markAchieved(new Date('2026-12-02T12:00:00Z')),
    CarePlanGoal.create(
      {
        level: 'transicao',
        kind: 'area',
        baseline: {
          areaMm2: 400,
          measuredAt: new Date('2026-11-28T12:00:00Z'),
        },
        reductionPercent: 25,
      },
      NOW,
    ),
  ];

  it('Dado metas salvas, Quando ler, Então voltam iguais e o texto fica cifrado no banco', async () => {
    const { plan } = await seedPlan();
    const saved = goals();
    await repo().saveAll(plan.id, saved);

    const [row] = await db
      .select({ goals: schema.carePlans.goals })
      .from(schema.carePlans)
      .where(eq(schema.carePlans.id, plan.id));
    expect(row?.goals).toBeTruthy();
    expect(row?.goals).not.toContain('vazamento');

    const back = await repo().findByCarePlanId(plan.id);
    expect(back.map((goal) => goal.toState())).toEqual(
      saved.map((goal) => goal.toState()),
    );
  });

  it('Dado plano sem metas ou lista vazia, Quando ler, Então devolve lista vazia e grava nulo', async () => {
    const { plan } = await seedPlan();
    expect(await repo().findByCarePlanId(plan.id)).toEqual([]);

    await repo().saveAll(plan.id, goals());
    await repo().saveAll(plan.id, []);
    const [row] = await db
      .select({ goals: schema.carePlans.goals })
      .from(schema.carePlans)
      .where(eq(schema.carePlans.id, plan.id));
    expect(row?.goals).toBeNull();
    expect(await repo().findByCarePlanId('nope')).toEqual([]);
  });

  it('Dado o plano salvo de novo pelo repositório do plano, Quando ler as metas, Então elas continuam lá', async () => {
    const { plan } = await seedPlan();
    await repo().saveAll(plan.id, goals());
    await new DrizzleCarePlanRepository(appDb, CLINIC).save(plan.resolve());
    expect(await repo().findByCarePlanId(plan.id)).toHaveLength(2);
  });

  it('Dado outra empresa ou papel de sistema, Quando ler ou gravar, Então não vê nem altera', async () => {
    const { plan } = await seedPlan();
    await repo().saveAll(plan.id, goals());

    expect(await repo(OTHER).findByCarePlanId(plan.id)).toEqual([]);
    await repo(OTHER).saveAll(plan.id, []);
    expect(await repo().findByCarePlanId(plan.id)).toHaveLength(2);
    await expect(repo(null).saveAll(plan.id, [])).rejects.toThrow(
      'Papel de sistema não pode salvar metas do plano',
    );
  });

  it('Dado paciente vencido com metas, Quando a retenção anonimiza, Então as metas somem', async () => {
    const old = new Date('2000-01-01T00:00:00Z');
    const { patient, plan } = await seedPlan(old);
    await repo().saveAll(plan.id, goals());

    const retention = new DrizzleRetentionRepository(
      appDb,
      CLINIC,
      TEST_CIPHER,
    );
    expect(
      await retention.anonymizePatient(
        patient.id,
        NOW,
        new Date('2006-01-01T00:00:00Z'),
      ),
    ).toBe(1);
    expect(await repo().findByCarePlanId(plan.id)).toEqual([]);
  });
});
