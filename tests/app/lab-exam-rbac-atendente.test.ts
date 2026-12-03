import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { buildPatient } from '../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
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
  clinicId = CLINIC_A_ID,
) => {
  cookieStore.value = sessionToken(
    role,
    `${role}@clinica.com`,
    undefined,
    clinicId,
  );
};

const actions = () => import('@/app/(staff)/pacientes/[id]/actions/exames');
const repos = () => getRepositories(clinicScope(CLINIC_A_ID));

beforeAll(async () => {
  await ensureTestClinics();
});

beforeEach(async () => {
  cookieStore.value = undefined;
  refreshed.mockClear();
  const r = await repos();
  const existing = await r.patients.findAll();
  for (const patient of existing) {
    const exams = await r.labExams.findByPatientId(patient.id);
    for (const exam of exams) {
      await r.labExams.deleteById(exam.id, patient.id);
    }
  }
});

describe('Feature: atendente não grava nem exclui exames laboratoriais (#967)', () => {
  it('Dado usuário atendente, Quando tentar registrar ou excluir exame laboratorial, Então recusa acesso e preserva o banco', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    const { addLabExam, deleteLabExam } = await actions();

    signIn('company_admin');
    const created = await addLabExam({
      patientId: patient.id,
      body: {
        examDate: '2026-04-10',
        examCode: 'pcr',
        result: '4 mg/L',
      },
    });
    expect(created.success).toBe(true);
    const savedId = created.success ? created.data.id : '';

    signIn('atendente');
    const addAttempt = await addLabExam({
      patientId: patient.id,
      body: {
        examDate: '2026-04-11',
        examCode: 'hba1c',
        result: '7,2%',
      },
    });
    expect(addAttempt.success).toBe(false);

    const deleteAttempt = await deleteLabExam({
      patientId: patient.id,
      examId: savedId,
    });
    expect(deleteAttempt.success).toBe(false);

    const remaining = await r.labExams.findByPatientId(patient.id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe(savedId);
  });
});
