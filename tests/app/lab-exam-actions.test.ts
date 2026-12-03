import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '@/domain/shared/errors';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE, type Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { listPatientLabExams } from '@/lib/server/data/lab-exams';
import { buildPatient, buildProfessional } from '../support/builders';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  ensureTestClinics,
} from '../support/clinics';
import { sessionToken } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const cookieStore = { value: undefined as string | undefined };
const refreshed = vi.fn();

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE && cookieStore.value !== undefined
        ? { name, value: cookieStore.value }
        : undefined,
  }),
  headers: async () => ({ get: () => '203.0.113.9' }),
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn(), forbidden: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: () => refreshed() }));

const signIn = (
  role: Parameters<typeof sessionToken>[0],
  professionalId: string | null = null,
  clinicId = CLINIC_A_ID,
) => {
  cookieStore.value = sessionToken(
    role,
    `${role}@clinica.com`,
    undefined,
    clinicId,
    professionalId,
  );
};

const makeSession = (
  role: Session['role'],
  clinicId = CLINIC_A_ID,
  professionalId: string | null = null,
) =>
  ({
    role,
    subject: `${role}@clinica.com`,
    clinicId,
    professionalId,
  }) as unknown as Session;

const actions = () => import('@/app/(staff)/pacientes/[id]/actions/exames');
const repos = (clinicId = CLINIC_A_ID) =>
  getRepositories(clinicScope(clinicId));

beforeAll(async () => {
  await ensureTestClinics();
});

beforeEach(() => {
  cookieStore.value = undefined;
  refreshed.mockClear();
});

describe('Feature: exames laboratoriais na ficha (#967)', () => {
  it('Dado o Admin, Quando adiciona, lista e exclui exame, Então persiste, devolve DTOs, audita sem conteúdo sensível e entra na exportação', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    signIn('company_admin');
    const { addLabExam, deleteLabExam } = await actions();

    const added = await addLabExam({
      patientId: patient.id,
      body: {
        examDate: '2026-04-10',
        examCode: 'albumina',
        result: '3,8 g/dL',
        referenceRange: '3,5 a 5,0 g/dL',
        notes: 'Jejum de 8h',
      },
    });

    expect(added.success).toBe(true);
    const saved = added.data as NonNullable<typeof added.data>;
    expect(saved).toMatchObject({
      patientId: patient.id,
      examDate: '2026-04-10',
      examCode: 'albumina',
      customName: null,
      result: '3,8 g/dL',
      referenceRange: '3,5 a 5,0 g/dL',
      notes: 'Jejum de 8h',
    });
    expect(typeof saved.createdAt).toBe('string');
    expect(await r.labExams.findByPatientId(patient.id)).toHaveLength(1);

    const createTrail = (
      await r.auditEvents.findAll({ patientId: patient.id })
    ).filter(
      (event) => event.action === 'create' && event.resourceId === saved.id,
    );
    expect(createTrail).toHaveLength(1);
    expect(createTrail[0]).toMatchObject({
      action: 'create',
      resourceType: 'lab_exam',
      resourceId: saved.id,
      patientId: patient.id,
    });
    expect(JSON.stringify(createTrail[0])).not.toContain('3,8 g/dL');
    expect(JSON.stringify(createTrail[0])).not.toContain('Jejum de 8h');

    const listed = await listPatientLabExams(
      makeSession('company_admin'),
      patient.id,
    );
    expect(listed).toEqual([saved]);

    const readTrail = (
      await r.auditEvents.findAll({ patientId: patient.id })
    ).filter(
      (event) => event.action === 'read' && event.resourceType === 'lab_exam',
    );
    expect(readTrail).toHaveLength(1);
    expect(readTrail[0]).toMatchObject({
      action: 'read',
      resourceType: 'lab_exam',
      resourceId: patient.id,
      patientId: patient.id,
    });

    const { loadPatientDataExport } = await import(
      '@/application/patients/load-patient-data-export'
    );
    const { toPatientExportDto } = await import('@/lib/dto/patient-export');
    const exported = toPatientExportDto(
      await loadPatientDataExport(r, patient),
    );
    expect(exported.labExams?.map((exam) => exam.id)).toEqual([saved.id]);

    const removed = await deleteLabExam({
      patientId: patient.id,
      examId: saved.id,
    });
    expect(removed.success).toBe(true);
    expect(removed.data).toEqual({ deleted: true });
    expect(await r.labExams.findByPatientId(patient.id)).toEqual([]);
    expect(refreshed).toHaveBeenCalledTimes(2);

    const deleteTrail = (
      await r.auditEvents.findAll({ patientId: patient.id })
    ).filter(
      (event) => event.action === 'delete' && event.resourceId === saved.id,
    );
    expect(deleteTrail).toHaveLength(1);
    expect(deleteTrail[0]).toMatchObject({
      action: 'delete',
      resourceType: 'lab_exam',
      resourceId: saved.id,
      patientId: patient.id,
    });
  });

  it('Dado exame inexistente, Quando exclui, Então recusa com erro de não encontrado e não audita', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    signIn('company_admin');
    const { deleteLabExam } = await actions();
    const auditBefore = (await r.auditEvents.findAll({ patientId: patient.id }))
      .length;

    const result = await deleteLabExam({
      patientId: patient.id,
      examId: 'exame-inexistente',
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/não encontrad/i);
    expect(
      (await r.auditEvents.findAll({ patientId: patient.id })).length,
    ).toBe(auditBefore);
  });

  it('Dado Profissional sem vínculo, Quando tenta listar ou registrar exame, Então recebe não encontrado (R4)', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    const professional = buildProfessional();
    await r.professionals.save(professional);

    await expect(
      listPatientLabExams(
        makeSession('profissional', CLINIC_A_ID, professional.id),
        patient.id,
      ),
    ).rejects.toThrow(NotFoundError);

    signIn('profissional', professional.id);
    const { addLabExam } = await actions();
    const blocked = await addLabExam({
      patientId: patient.id,
      body: {
        examDate: '2026-04-11',
        examCode: 'pcr',
        result: '5 mg/L',
      },
    });
    expect(blocked.success).toBe(false);
    expect(blocked.error).toMatch(/não encontrad/i);

    await r.professionalPatientLinks.ensureLink(professional.id, patient.id);
    const allowed = await addLabExam({
      patientId: patient.id,
      body: {
        examDate: '2026-04-11',
        examCode: 'pcr',
        result: '5 mg/L',
      },
    });
    expect(allowed.success).toBe(true);
    const listed = await listPatientLabExams(
      makeSession('profissional', CLINIC_A_ID, professional.id),
      patient.id,
    );
    expect(listed).toHaveLength(1);
  });

  it('Dado papel sem permissão (paciente) ou outra empresa, Quando tenta agir, Então recusa', async () => {
    const rA = await repos(CLINIC_A_ID);
    const patient = buildPatient();
    await rA.patients.save(patient);
    const { addLabExam } = await actions();

    signIn('patient');
    const patientAttempt = await addLabExam({
      patientId: patient.id,
      body: {
        examDate: '2026-04-12',
        examCode: 'glicemia',
        result: '90 mg/dL',
      },
    });
    expect(patientAttempt.success).toBe(false);

    signIn('company_admin', null, CLINIC_B_ID);
    const otherClinicAttempt = await addLabExam({
      patientId: patient.id,
      body: {
        examDate: '2026-04-12',
        examCode: 'glicemia',
        result: '90 mg/dL',
      },
    });
    expect(otherClinicAttempt.success).toBe(false);
    expect(otherClinicAttempt.error).toMatch(/não encontrad/i);
    expect(await rA.labExams.findByPatientId(patient.id)).toEqual([]);
  });
});
