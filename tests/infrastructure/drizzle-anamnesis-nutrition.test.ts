import { eq } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { Anamnesis } from '@/domain/clinical/anamnesis';
import type { AnamnesisStructured } from '@/domain/clinical/anamnesis-structured';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleAnamnesisRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinical-repositories';
import { DrizzleRetentionRepository } from '@/infrastructure/persistence/drizzle/drizzle-retention-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const CLINIC_A = 'legacy-clinic';
const V1_FORMAT = /^v1\.[0-9a-f]{8}\./;

const SAMPLE_NUTRITION_STRUCTURED: AnamnesisStructured = {
  comorbidities: [],
  healingDelayMedications: [],
  nutrition: {
    weightKg: 74.2,
    heightCm: 172,
    weightLossPercent3m: 6.5,
  },
};

let seq = 0;
const nextId = (prefix: string) => {
  seq += 1;
  return `${prefix}-${seq}`;
};

describe('Feature: nutrição na anamnese estruturada no Drizzle (#967)', () => {
  let db: PgliteDatabase<typeof schema>;
  let appDb: AppDb;

  async function seedPatient(clinicId: string, createdAt = new Date()) {
    const id = nextId('pat-nutr');
    await db.insert(schema.patients).values({
      id,
      clinicId,
      fullName: `Paciente ${id}`,
      email: `${id}@example.com`,
      phone: '11999990000',
      createdAt,
    });
    return id;
  }

  beforeAll(async () => {
    db = drizzle(await createPgliteFromTemplate(), { schema });
    appDb = db as unknown as AppDb;
  });

  it('persiste e restaura nutrition cifrado em repouso (round-trip sem texto em claro no banco)', async () => {
    const patientId = await seedPatient(CLINIC_A);
    const repo = new DrizzleAnamnesisRepository(appDb, CLINIC_A, TEST_CIPHER);

    const anamnesis = Anamnesis.create({
      patientId,
      structured: SAMPLE_NUTRITION_STRUCTURED,
    });
    await repo.save(anamnesis);

    const [raw] = await db
      .select({ structured: schema.anamneses.structured })
      .from(schema.anamneses)
      .where(eq(schema.anamneses.patientId, patientId));

    expect(raw?.structured).toMatch(V1_FORMAT);
    expect(raw?.structured).not.toContain('nutrition');
    expect(raw?.structured).not.toContain('weightKg');
    expect(raw?.structured).not.toContain('74.2');
    expect(raw?.structured).not.toContain('172');
    expect(raw?.structured).not.toContain('6.5');

    const restored = await repo.findByPatientId(patientId);
    expect(restored?.structured).toEqual(SAMPLE_NUTRITION_STRUCTURED);
  });

  it('limpa structured para null ao remover nutrition quando listas estão vazias', async () => {
    const patientId = await seedPatient(CLINIC_A);
    const repo = new DrizzleAnamnesisRepository(appDb, CLINIC_A, TEST_CIPHER);

    const initial = Anamnesis.create({
      patientId,
      structured: SAMPLE_NUTRITION_STRUCTURED,
    });
    await repo.save(initial);

    const cleared = initial.update({
      structured: {
        comorbidities: [],
        healingDelayMedications: [],
        nutrition: {
          weightKg: null,
          heightCm: null,
          weightLossPercent3m: null,
        },
      },
    });
    await repo.save(cleared);

    const [raw] = await db
      .select({ structured: schema.anamneses.structured })
      .from(schema.anamneses)
      .where(eq(schema.anamneses.patientId, patientId));

    expect(raw?.structured).toBeNull();

    const restored = await repo.findByPatientId(patientId);
    expect(restored?.structured).toBeNull();
  });

  it('DrizzleRetentionRepository zera anamneses.structured com nutrition para null na anonimização LGPD', async () => {
    const oldDate = new Date('2000-01-01T12:00:00Z');
    const now = new Date('2026-10-11T12:00:00Z');
    const cutoff20 = new Date('2006-10-11T12:00:00Z');

    const patientId = await seedPatient(CLINIC_A, oldDate);
    const anamnesisRepo = new DrizzleAnamnesisRepository(
      appDb,
      CLINIC_A,
      TEST_CIPHER,
    );
    await anamnesisRepo.save(
      Anamnesis.restore({
        patientId,
        comorbidities: '',
        allergies: '',
        medications: '',
        surgicalHistory: '',
        notes: '',
        structured: SAMPLE_NUTRITION_STRUCTURED,
        updatedAt: oldDate,
      }),
    );

    const retentionRepo = new DrizzleRetentionRepository(
      appDb,
      CLINIC_A,
      TEST_CIPHER,
    );
    expect(await retentionRepo.anonymizePatient(patientId, now, cutoff20)).toBe(
      1,
    );

    const [raw] = await db
      .select({ structured: schema.anamneses.structured })
      .from(schema.anamneses)
      .where(eq(schema.anamneses.patientId, patientId));

    expect(raw?.structured).toBeNull();

    const restored = await anamnesisRepo.findByPatientId(patientId);
    expect(restored?.structured).toBeNull();
  });
});
