import { eq } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { Clinic } from '@/domain/clinic/clinic';
import { Anamnesis } from '@/domain/clinical/anamnesis';
import type { AnamnesisStructured } from '@/domain/clinical/anamnesis-structured';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleClinicRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinic-repository';
import { DrizzleAnamnesisRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinical-repositories';
import { DrizzleRetentionRepository } from '@/infrastructure/persistence/drizzle/drizzle-retention-repository';
import { reencryptClinicalData } from '@/infrastructure/persistence/drizzle/reencrypt-clinical-data';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { encryptSecret } from '@/lib/auth/crypto';
import { DataCipher } from '@/lib/data-cipher';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const CLINIC_A = 'legacy-clinic';
const CLINIC_B = 'anam-struct-clinic-b';
const V1_FORMAT = /^v1\.[0-9a-f]{8}\./;

const OLD_KEY = 'chave-antiga-de-dados-000000000000000001';
const NEW_KEY = 'chave-nova-de-dados-0000000000000000002';
const LEGACY_AUTH = 'auth-secret-anterior-ao-195';

const SAMPLE_STRUCTURED: AnamnesisStructured = {
  comorbidities: ['dm', 'renal', 'cancer'],
  renalDialysis: true,
  cancerTreatment: 'Quimioterapia adjuvante',
  healingDelayMedications: ['corticosteroid', 'anticoagulant'],
};

let seq = 0;
const nextId = (prefix: string) => {
  seq += 1;
  return `${prefix}-${seq}`;
};

describe('Feature: anamnese estruturada no Drizzle (#967)', () => {
  let db: PgliteDatabase<typeof schema>;
  let appDb: AppDb;

  async function seedPatient(clinicId: string, createdAt = new Date()) {
    const id = nextId('pat-struct');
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
    await new DrizzleClinicRepository(appDb).create(
      Clinic.restore({
        id: CLINIC_B,
        name: 'Clínica B Estruturada',
        createdBy: 'test',
        createdAt: new Date(),
      }),
    );
  });

  it('persiste e restaura structured cifrado em repouso (round-trip sem texto em claro no banco)', async () => {
    const patientId = await seedPatient(CLINIC_A);
    const repo = new DrizzleAnamnesisRepository(appDb, CLINIC_A, TEST_CIPHER);

    const anamnesis = Anamnesis.create({
      patientId,
      comorbidities: 'Diabetes e IRC',
      structured: SAMPLE_STRUCTURED,
    });
    await repo.save(anamnesis);

    const [raw] = await db
      .select({ structured: schema.anamneses.structured })
      .from(schema.anamneses)
      .where(eq(schema.anamneses.patientId, patientId));

    expect(raw?.structured).toMatch(V1_FORMAT);
    expect(raw?.structured).not.toContain('Quimioterapia');
    expect(raw?.structured).not.toContain('corticosteroid');
    expect(raw?.structured).not.toContain('renalDialysis');

    const restored = await repo.findByPatientId(patientId);
    expect(restored?.structured).toEqual(SAMPLE_STRUCTURED);
  });

  it('limpa structured para null ao atualizar e restaura null', async () => {
    const patientId = await seedPatient(CLINIC_A);
    const repo = new DrizzleAnamnesisRepository(appDb, CLINIC_A, TEST_CIPHER);

    const initial = Anamnesis.create({
      patientId,
      notes: 'Inicial com dados estruturados',
      structured: SAMPLE_STRUCTURED,
    });
    await repo.save(initial);

    const cleared = initial.update({ structured: null });
    await repo.save(cleared);

    const [raw] = await db
      .select({ structured: schema.anamneses.structured })
      .from(schema.anamneses)
      .where(eq(schema.anamneses.patientId, patientId));

    expect(raw?.structured).toBeNull();

    const restored = await repo.findByPatientId(patientId);
    expect(restored?.structured).toBeNull();
  });

  it('isola anamnese por clinicId (empresa distinta retorna null)', async () => {
    const patientId = await seedPatient(CLINIC_A);
    const repoA = new DrizzleAnamnesisRepository(appDb, CLINIC_A, TEST_CIPHER);
    const repoB = new DrizzleAnamnesisRepository(appDb, CLINIC_B, TEST_CIPHER);

    await repoA.save(
      Anamnesis.create({
        patientId,
        structured: SAMPLE_STRUCTURED,
      }),
    );

    expect(await repoB.findByPatientId(patientId)).toBeNull();
  });

  it('reencryptClinicalData rotaciona anamneses.structured de legado, claro e chave antiga para a chave atual', async () => {
    const oldCipher = new DataCipher({ current: OLD_KEY });
    const rotationCipher = new DataCipher({
      current: NEW_KEY,
      previous: [OLD_KEY, 'chave-de-dados-somente-para-testes-0001'],
      legacyAuthSecret: LEGACY_AUTH,
    });

    const pOldKey = await seedPatient(CLINIC_A);
    const pLegacy = await seedPatient(CLINIC_A);
    const pPlain = await seedPatient(CLINIC_A);
    const pNull = await seedPatient(CLINIC_A);

    const jsonPayload = JSON.stringify(SAMPLE_STRUCTURED);

    await db.insert(schema.anamneses).values([
      {
        patientId: pOldKey,
        clinicId: CLINIC_A,
        structured: oldCipher.encrypt(jsonPayload),
        updatedAt: new Date(),
      },
      {
        patientId: pLegacy,
        clinicId: CLINIC_A,
        structured: encryptSecret(jsonPayload, LEGACY_AUTH),
        updatedAt: new Date(),
      },
      {
        patientId: pPlain,
        clinicId: CLINIC_A,
        structured: jsonPayload,
        updatedAt: new Date(),
      },
      {
        patientId: pNull,
        clinicId: CLINIC_A,
        structured: null,
        updatedAt: new Date(),
      },
    ]);

    const counts = await reencryptClinicalData(appDb, rotationCipher);
    expect(counts.anamneses).toBeGreaterThanOrEqual(3);

    const repo = new DrizzleAnamnesisRepository(
      appDb,
      CLINIC_A,
      rotationCipher,
    );
    for (const id of [pOldKey, pLegacy, pPlain]) {
      const [row] = await db
        .select({ structured: schema.anamneses.structured })
        .from(schema.anamneses)
        .where(eq(schema.anamneses.patientId, id));
      expect(rotationCipher.isCurrent(row?.structured ?? '')).toBe(true);
      expect((await repo.findByPatientId(id))?.structured).toEqual(
        SAMPLE_STRUCTURED,
      );
    }

    const [nullRow] = await db
      .select({ structured: schema.anamneses.structured })
      .from(schema.anamneses)
      .where(eq(schema.anamneses.patientId, pNull));
    expect(nullRow?.structured).toBeNull();

    const secondPass = await reencryptClinicalData(appDb, rotationCipher);
    expect(secondPass.anamneses).toBe(0);
  });

  it('DrizzleRetentionRepository zera anamneses.structured para null na anonimização LGPD', async () => {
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
        comorbidities: 'DM',
        allergies: 'Dipirona',
        medications: 'Prednisona',
        surgicalHistory: 'Laparotomia',
        notes: 'Observação clínica',
        structured: SAMPLE_STRUCTURED,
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
      .select()
      .from(schema.anamneses)
      .where(eq(schema.anamneses.patientId, patientId));

    expect(raw).toMatchObject({
      comorbidities: '',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: '',
      structured: null,
    });

    const restored = await anamnesisRepo.findByPatientId(patientId);
    expect(restored?.structured).toBeNull();
  });
});
