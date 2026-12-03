import { eq } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  loadPatientDataExport,
  type PatientDataExportRepos,
} from '@/application/patients/load-patient-data-export';
import { LabExam, parseLabExamContent } from '@/domain/clinical/lab-exam';
import { Patient } from '@/domain/patient/patient';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleLabExamRepository } from '@/infrastructure/persistence/drizzle/drizzle-lab-exam-repository';
import { DrizzleRetentionRepository } from '@/infrastructure/persistence/drizzle/drizzle-retention-repository';
import { reencryptClinicalData } from '@/infrastructure/persistence/drizzle/reencrypt-clinical-data';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { encryptSecret } from '@/lib/auth/crypto';
import { DataCipher } from '@/lib/data-cipher';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

/**
 * Persistência dos exames laboratoriais seriados (#967): conteúdo cifrado em
 * repouso, ordenação cronológica decrescente, isolamento por empresa, recifra,
 * retenção/anonimização LGPD e exportação do titular.
 */

const CLINIC_A = 'legacy-clinic';
const CLINIC_B = 'lab-exam-clinic-b';
const OLD = new Date('2000-01-01T12:00:00Z');
const NOW = new Date('2026-10-11T12:00:00Z');
const CUTOFF_20 = new Date('2006-10-11T12:00:00Z');

let db: PgliteDatabase<typeof schema>;
let appDb: AppDb;
let sequence = 0;

const nextId = (prefix: string) => {
  sequence += 1;
  return `${prefix}-${sequence}`;
};

async function seedPatient(clinicId: string, createdAt = OLD): Promise<string> {
  const id = nextId('pat');
  await db.insert(schema.patients).values({
    id,
    clinicId,
    fullName: `Paciente ${id}`,
    email: `${id}@x.com`,
    phone: '11999990000',
    createdAt,
  });
  return id;
}

beforeAll(async () => {
  db = drizzle(await createPgliteFromTemplate(), { schema });
  appDb = db as unknown as AppDb;
  await db.insert(schema.clinics).values({
    id: CLINIC_B,
    name: 'Clínica B Exames',
    createdAt: OLD,
    createdBy: 'test-fixture',
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Feature: persistência de exames laboratoriais (#967)', () => {
  it('Dado exame salvo, Quando lê por paciente, Então volta igual e a coluna guarda só texto cifrado', async () => {
    const repo = new DrizzleLabExamRepository(appDb, CLINIC_A, TEST_CIPHER);
    const patientId = await seedPatient(CLINIC_A);
    const exam = LabExam.create({
      patientId,
      examDate: '2026-04-12',
      examCode: 'outro',
      customName: 'Pré-albumina sérica',
      result: '18 mg/dL',
      referenceRange: '20 a 40 mg/dL',
      notes: 'Desnutrição proteica leve',
    });

    await repo.save(exam);

    const found = await repo.findByPatientId(patientId);
    expect(found).toHaveLength(1);
    expect(found[0]?.id).toBe(exam.id);
    expect(found[0]?.patientId).toBe(patientId);
    expect(found[0]?.examDate).toBe('2026-04-12');
    expect(found[0]?.examCode).toBe('outro');
    expect(found[0]?.customName).toBe('Pré-albumina sérica');
    expect(found[0]?.result).toBe('18 mg/dL');
    expect(found[0]?.referenceRange).toBe('20 a 40 mg/dL');
    expect(found[0]?.notes).toBe('Desnutrição proteica leve');
    expect(found[0]?.createdAt).toEqual(exam.createdAt);

    const [row] = await db
      .select()
      .from(schema.patientLabExams)
      .where(eq(schema.patientLabExams.id, exam.id));
    expect(row?.clinicId).toBe(CLINIC_A);
    expect(row?.content).not.toBeNull();
    expect(row?.content).not.toContain('18 mg/dL');
    expect(row?.content).not.toContain('Desnutrição');
    expect(row?.content).not.toContain('Pré-albumina');
  });

  it('Dado exames em datas distintas, Quando lista por paciente, Então ordena por data e criação decrescentes', async () => {
    const repo = new DrizzleLabExamRepository(appDb, CLINIC_A, TEST_CIPHER);
    const patientId = await seedPatient(CLINIC_A);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-10T10:00:00Z'));
    const jan = LabExam.create({
      patientId,
      examDate: '2026-01-10',
      examCode: 'pcr',
      result: '10 mg/L',
    });
    vi.setSystemTime(new Date('2026-03-10T09:00:00Z'));
    const marMorning = LabExam.create({
      patientId,
      examDate: '2026-03-10',
      examCode: 'albumina',
      result: '3,4 g/dL',
    });
    vi.setSystemTime(new Date('2026-03-10T11:00:00Z'));
    const marLater = LabExam.create({
      patientId,
      examDate: '2026-03-10',
      examCode: 'hemograma',
      result: '11,2 g/dL',
    });
    vi.useRealTimers();

    await repo.save(jan);
    await repo.save(marMorning);
    await repo.save(marLater);

    const list = await repo.findByPatientId(patientId);
    expect(list.map((item) => item.id)).toEqual([
      marLater.id,
      marMorning.id,
      jan.id,
    ]);
  });

  it('Dado escopo de sistema, Quando tenta salvar ou excluir, Então recusa', async () => {
    const repo = new DrizzleLabExamRepository(appDb, null, TEST_CIPHER);
    const exam = LabExam.create({
      patientId: 'pat-sys',
      examDate: '2026-04-01',
      examCode: 'glicemia',
      result: '95 mg/dL',
    });

    await expect(repo.save(exam)).rejects.toThrow(
      'Papel de sistema não pode salvar exame laboratorial (somente leitura cross-empresa)',
    );
    await expect(repo.deleteById(exam.id, 'pat-sys')).rejects.toThrow(
      'Papel de sistema não pode excluir exame laboratorial (somente leitura cross-empresa)',
    );
  });

  it('Dado exame da clínica B, Quando clínica A tenta ler ou excluir, Então fica isolado por empresa', async () => {
    const repoA = new DrizzleLabExamRepository(appDb, CLINIC_A, TEST_CIPHER);
    const repoB = new DrizzleLabExamRepository(appDb, CLINIC_B, TEST_CIPHER);
    const patientB = await seedPatient(CLINIC_B);
    const examB = LabExam.create({
      patientId: patientB,
      examDate: '2026-04-05',
      examCode: 'hba1c',
      result: '7,2%',
    });
    await repoB.save(examB);

    expect(await repoA.findByPatientId(patientB)).toEqual([]);
    expect(await repoA.deleteById(examB.id, patientB)).toBe(false);
    expect((await repoB.findByPatientId(patientB)).map((e) => e.id)).toEqual([
      examB.id,
    ]);
  });

  it('Dado exame salvo, Quando deleteById recebe paciente ou id errado retorna false e quando bate retorna true', async () => {
    const repo = new DrizzleLabExamRepository(appDb, CLINIC_A, TEST_CIPHER);
    const patientId = await seedPatient(CLINIC_A);
    const otherPatientId = await seedPatient(CLINIC_A);
    const exam = LabExam.create({
      patientId,
      examDate: '2026-04-08',
      examCode: 'ferritina',
      result: '80 ng/mL',
    });
    await repo.save(exam);

    expect(await repo.deleteById('id-inexistente', patientId)).toBe(false);
    expect(await repo.deleteById(exam.id, otherPatientId)).toBe(false);
    expect(await repo.deleteById(exam.id, patientId)).toBe(true);
    expect(await repo.findByPatientId(patientId)).toEqual([]);
  });

  it('Dado exame em claro, legado ou chave anterior, Quando roda recifra, Então migra para a chave atual e é idempotente', async () => {
    const oldKey = 'chave-antiga-exame-000000000000000000001';
    const newKey = 'chave-nova-exame-0000000000000000000002';
    const legacySecret = 'segredo-legado-exame-000000000000000001';
    const previous = new DataCipher({ current: oldKey });
    const rotated = new DataCipher({
      current: newKey,
      previous: [oldKey, 'chave-de-dados-somente-para-testes-0001'],
      legacyAuthSecret: legacySecret,
    });
    const patientId = await seedPatient(CLINIC_A);
    const oldExam = LabExam.create({
      patientId,
      examDate: '2026-02-01',
      examCode: 'zinco',
      result: '75 mcg/dL',
    });
    await new DrizzleLabExamRepository(appDb, CLINIC_A, previous).save(oldExam);

    const plainId = nextId('ex-plain');
    const legacyId = nextId('ex-leg');
    await db.insert(schema.patientLabExams).values([
      {
        id: plainId,
        clinicId: CLINIC_A,
        patientId,
        examDate: '2026-02-02',
        content: JSON.stringify({
          examCode: 'pcr',
          customName: null,
          result: '14 mg/L',
          referenceRange: null,
          notes: null,
        }),
        createdAt: OLD,
      },
      {
        id: legacyId,
        clinicId: CLINIC_A,
        patientId,
        examDate: '2026-02-03',
        content: encryptSecret(
          JSON.stringify({
            examCode: 'vitamina_b12',
            customName: null,
            result: '420 pg/mL',
            referenceRange: null,
            notes: null,
          }),
          legacySecret,
        ),
        createdAt: OLD,
      },
    ]);

    const firstCounts = await reencryptClinicalData(appDb, rotated);
    expect(firstCounts.patient_lab_exams).toBeGreaterThanOrEqual(3);

    const onlyNew = new DataCipher({ current: newKey });
    for (const [id, expectedResult] of [
      [oldExam.id, '75 mcg/dL'],
      [plainId, '14 mg/L'],
      [legacyId, '420 pg/mL'],
    ] as const) {
      const [row] = await db
        .select()
        .from(schema.patientLabExams)
        .where(eq(schema.patientLabExams.id, id));
      expect(onlyNew.isCurrent(row?.content ?? '')).toBe(true);
      const parsed = parseLabExamContent(onlyNew.decrypt(row?.content ?? ''));
      expect(parsed.result).toBe(expectedResult);
    }

    const secondCounts = await reencryptClinicalData(appDb, rotated);
    expect(secondCounts.patient_lab_exams).toBe(0);
  });

  it('Dado retenção LGPD, Então exame recente impede vencimento e anonimização limpa content sendo ignorada na leitura', async () => {
    const repo = new DrizzleLabExamRepository(appDb, CLINIC_A, TEST_CIPHER);
    const retention = new DrizzleRetentionRepository(
      appDb,
      CLINIC_A,
      TEST_CIPHER,
    );
    const quietPatient = await seedPatient(CLINIC_A);
    const activePatient = await seedPatient(CLINIC_A);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(OLD);
    const oldExam = LabExam.create({
      patientId: quietPatient,
      examDate: '2000-01-01',
      examCode: 'creatinina',
      result: '0,9 mg/dL',
    });
    vi.setSystemTime(new Date('2020-01-01T10:00:00Z'));
    const recentExam = LabExam.create({
      patientId: activePatient,
      examDate: '2020-01-01',
      examCode: 'glicemia',
      result: '98 mg/dL',
    });
    vi.useRealTimers();

    await repo.save(oldExam);
    await repo.save(recentExam);

    const due = await retention.findPatientsDue(CUTOFF_20, 10_000);
    expect(due).toContain(quietPatient);
    expect(due).not.toContain(activePatient);

    await retention.anonymizePatient(quietPatient, NOW, CUTOFF_20);

    const [clearedRow] = await db
      .select()
      .from(schema.patientLabExams)
      .where(eq(schema.patientLabExams.id, oldExam.id));
    expect(clearedRow?.content).toBeNull();
    expect(await repo.findByPatientId(quietPatient)).toEqual([]);
  });

  it('Dado exame salvo no repositório real, Quando carrega exportação do titular, Então retorna os exames do paciente', async () => {
    const repo = new DrizzleLabExamRepository(appDb, CLINIC_A, TEST_CIPHER);
    const patientId = await seedPatient(CLINIC_A);
    const patient = Patient.restore({
      id: patientId,
      fullName: `Paciente ${patientId}`,
      email: `${patientId}@x.com`,
      phone: '11999990000',
      active: true,
      createdAt: OLD,
    });
    const exam = LabExam.create({
      patientId,
      examDate: '2026-05-10',
      examCode: 'vitamina_d',
      result: '34 ng/mL',
      referenceRange: '30 a 60 ng/mL',
      notes: 'Adequado',
    });
    await repo.save(exam);

    const empty = async () => [];
    const repos = {
      anamneses: { findByPatientId: async () => null },
      evolutions: { findByPatientId: empty },
      dressingRecords: { findByPatientId: empty },
      labExams: repo,
      conditions: { findByPatientId: empty },
      assessments: { findByConditionIds: empty },
      conditionPhotos: { findByConditionIds: empty },
      appointments: { findByPatientId: empty },
      invoices: { findAll: empty },
      consentRecords: { findByPatientId: empty },
      sessionPackages: { findByPatientId: empty },
      guardians: { findById: async () => null },
    } as unknown as PatientDataExportRepos;

    const exported = await loadPatientDataExport(repos, patient);

    expect(exported.labExams?.map((item) => item.id)).toEqual([exam.id]);
    expect(exported.labExams?.[0]?.result).toBe('34 ng/mL');
  });
});
