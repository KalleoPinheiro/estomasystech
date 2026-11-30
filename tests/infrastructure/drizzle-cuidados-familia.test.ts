import { eq } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { CarePlan } from '@/domain/clinical/care-plan';
import { CarePlanDiagnosis } from '@/domain/clinical/care-plan-diagnosis';
import { Patient } from '@/domain/patient/patient';
import { ClinicNursingDiagnosis } from '@/domain/taxonomy/clinic-nursing-diagnosis';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import {
  DrizzleCarePlanDiagnosisRepository,
  DrizzleCarePlanRepository,
} from '@/infrastructure/persistence/drizzle/drizzle-care-plan-repositories';
import { DrizzleClinicDiagnosisRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinic-diagnosis-repository';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import { DrizzleRetentionRepository } from '@/infrastructure/persistence/drizzle/drizzle-retention-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const CLINIC = 'legacy-clinic';
const CARE = 'Esvazie a bolsa quando estiver com um terço do volume.';

describe('Feature: persistência dos cuidados para paciente e família (PRO-RN-55)', () => {
  let db: PgliteDatabase<typeof schema>;
  let appDb: AppDb;

  beforeAll(async () => {
    const client = await createPgliteFromTemplate();
    db = drizzle(client, { schema });
    appDb = db as unknown as AppDb;
  });

  it('Dado item do catálogo com cuidados, Quando salvar e editar, Então o texto volta como foi salvo', async () => {
    const repo = new DrizzleClinicDiagnosisRepository(appDb, CLINIC);
    const entry = ClinicNursingDiagnosis.create({
      clinicId: CLINIC,
      label: 'Autocuidado com a estomia',
      familyCare: CARE,
    });
    await repo.save(entry);
    expect((await repo.findById(entry.id))?.familyCare).toBe(CARE);

    await repo.save(entry.withFamilyCare(null));
    expect((await repo.findById(entry.id))?.familyCare).toBeNull();
  });

  it('Dado diagnóstico do plano com cuidados, Quando salvar, Então o texto fica cifrado no banco e volta legível', async () => {
    const patient = Patient.create({
      fullName: 'Paciente Cuidados',
      email: 'cuidados-966@example.com',
      phone: '11999990966',
    });
    await new DrizzlePatientRepository(appDb, CLINIC, TEST_CIPHER).save(
      patient,
    );
    const plan = CarePlan.create({ patientId: patient.id });
    await new DrizzleCarePlanRepository(appDb, CLINIC).save(plan);
    const repo = new DrizzleCarePlanDiagnosisRepository(
      appDb,
      CLINIC,
      TEST_CIPHER,
    );
    const diagnosis = CarePlanDiagnosis.create({
      carePlanId: plan.id,
      diagnosisCode: null,
      diagnosisLabel: 'Autocuidado com a estomia',
      type: 'promocao-saude',
      definingCharacteristics: 'Quer aprender a trocar a bolsa',
      familyCare: CARE,
    });
    await repo.save(diagnosis);

    const [row] = await db
      .select()
      .from(schema.carePlanDiagnoses)
      .where(eq(schema.carePlanDiagnoses.id, diagnosis.id));
    expect(row?.familyCare).toBeTruthy();
    expect(row?.familyCare).not.toContain('bolsa');

    const [back] = await repo.findByCarePlanId(plan.id);
    expect(back?.familyCare).toBe(CARE);
  });

  it('Dado paciente vencido com cuidados no plano, Quando a retenção anonimiza, Então o texto de cuidados some', async () => {
    const patient = Patient.create({
      fullName: 'Paciente Retenção',
      email: 'retencao-966@example.com',
      phone: '11999991966',
    });
    await new DrizzlePatientRepository(appDb, CLINIC, TEST_CIPHER).save(
      patient,
    );
    await db
      .update(schema.patients)
      .set({ createdAt: new Date('2000-01-01T00:00:00Z') })
      .where(eq(schema.patients.id, patient.id));
    const plan = CarePlan.create({ patientId: patient.id });
    await new DrizzleCarePlanRepository(appDb, CLINIC).save(plan);
    await db
      .update(schema.carePlans)
      .set({ createdAt: new Date('2000-01-01T00:00:00Z') })
      .where(eq(schema.carePlans.id, plan.id));
    const diagnosis = CarePlanDiagnosis.create({
      carePlanId: plan.id,
      diagnosisCode: '00046',
      type: 'real',
      relatedFactors: 'Umidade',
      definingCharacteristics: 'Ruptura da epiderme',
      familyCare: CARE,
    });
    await new DrizzleCarePlanDiagnosisRepository(
      appDb,
      CLINIC,
      TEST_CIPHER,
    ).save(diagnosis);

    const retention = new DrizzleRetentionRepository(
      appDb,
      CLINIC,
      TEST_CIPHER,
    );
    expect(
      await retention.anonymizePatient(
        patient.id,
        new Date('2026-11-30T12:00:00Z'),
        new Date('2006-01-01T00:00:00Z'),
      ),
    ).toBe(1);

    const [row] = await db
      .select()
      .from(schema.carePlanDiagnoses)
      .where(eq(schema.carePlanDiagnoses.id, diagnosis.id));
    expect(row?.familyCare).toBeNull();
    expect(row?.diagnosisCode).toBe('00046');
  });
});
