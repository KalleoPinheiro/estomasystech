import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import { Patient } from '@/domain/patient/patient';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import {
  DrizzleClinicalConditionRepository,
  DrizzleConditionAssessmentRepository,
} from '@/infrastructure/persistence/drizzle/drizzle-clinical-repositories';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

describe('Feature: códigos da avaliação de ferida gravados em CSV (#959)', () => {
  let appDb: AppDb;

  beforeAll(async () => {
    const client = await createPgliteFromTemplate();
    const db: PgliteDatabase<typeof schema> = drizzle(client, { schema });
    appDb = db as unknown as AppDb;
  });

  it('Dado pele perilesional e sinais de biofilme marcados, Quando salvar e buscar, Então os códigos voltam na mesma ordem', async () => {
    const patient = Patient.create({
      fullName: 'Ana Souza Lima',
      email: 'ana@example.com',
      phone: '11999990001',
    });
    await new DrizzlePatientRepository(
      appDb,
      'legacy-clinic',
      TEST_CIPHER,
    ).save(patient);
    const condition = ClinicalCondition.create({
      patientId: patient.id,
      kind: 'wound',
      title: 'Úlcera perna E',
    });
    await new DrizzleClinicalConditionRepository(
      appDb,
      'legacy-clinic',
      TEST_CIPHER,
    ).save(condition);
    const repo = new DrizzleConditionAssessmentRepository(
      appDb,
      'legacy-clinic',
      TEST_CIPHER,
    );

    await repo.save(
      ConditionAssessment.create({
        conditionId: condition.id,
        periwoundSkin: 'erythema,maceration',
        biofilmSigns: 'visible_film',
      }),
    );

    const [stored] = await repo.findByConditionId(condition.id);
    expect(stored.periwoundSkin).toEqual(['erythema', 'maceration']);
    expect(stored.biofilmSigns).toEqual(['visible_film']);
  });
});
