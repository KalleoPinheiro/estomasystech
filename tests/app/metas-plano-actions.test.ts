import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { buildPatient, buildProfessional } from '../support/builders';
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
  clinicId: string = CLINIC_A_ID,
  professionalId: string | null = null,
) => {
  cookieStore.value = sessionToken(
    role,
    `${role}@clinica.com`,
    undefined,
    clinicId,
    professionalId,
  );
};

const plano = () =>
  import('@/app/(staff)/pacientes/[id]/actions/plano-cuidados');

const repos = () => getRepositories(clinicScope(CLINIC_A_ID));

const auditOf = async (resourceType: string) =>
  (await (await repos()).auditEvents.findAll()).filter(
    (event) => event.resourceType === resourceType,
  );

/** Paciente da clínica A, com o Profissional vinculado quando `linked`. */
async function patientWithProfessional(linked: boolean) {
  const r = await repos();
  const professional = buildProfessional();
  await r.professionals.save(professional);
  const patient = buildPatient();
  await r.patients.save(patient);
  if (linked)
    await r.professionalPatientLinks.ensureLink(professional.id, patient.id);
  return { patient, professional };
}

beforeAll(async () => {
  await ensureTestClinics();
});

beforeEach(() => {
  cookieStore.value = undefined;
  refreshed.mockClear();
});

describe('Feature: metas do plano como Server Actions (PRO-RN-56)', () => {
  async function openPlan() {
    const { patient, professional } = await patientWithProfessional(false);
    signIn('company_admin');
    const opened = await (await plano()).openCarePlan({
      patientId: patient.id,
      body: {},
    });
    if (!opened.success) throw new Error(opened.error);
    return { patient, professional, planId: opened.data.id };
  }

  it('Dado admin, Quando adiciona meta e marca como atingida, Então grava com trilha sem o texto da meta', async () => {
    const { patient, planId } = await openPlan();
    const { addCarePlanGoal, setCarePlanGoalAchieved } = await plano();

    const added = await addCarePlanGoal({
      id: planId,
      body: {
        level: 'seguranca',
        kind: 'livre',
        description: 'Zero vazamento entre trocas',
      },
    });
    if (!added.success) throw new Error(added.error);
    expect(added.data.patientId).toBe(patient.id);

    const marked = await setCarePlanGoalAchieved({
      id: planId,
      goalId: added.data.goalId,
      achieved: true,
    });
    const reopened = await setCarePlanGoalAchieved({
      id: planId,
      goalId: added.data.goalId,
      achieved: false,
    });
    expect(marked.success && reopened.success).toBe(true);

    const [goal] = await (await repos()).carePlanGoals.findByCarePlanId(planId);
    expect(goal?.description).toBe('Zero vazamento entre trocas');
    expect(goal?.achievedAt).toBeNull();
    const details = (await auditOf('care_plan'))
      .filter((event) => event.resourceId === planId)
      .map((event) => event.detail);
    expect(details).toEqual(
      expect.arrayContaining([
        'meta livre adicionada',
        'meta atingida',
        'meta reaberta',
      ]),
    );
    expect(details.join(' ')).not.toContain('vazamento');
  });

  it('Dado Profissional sem vínculo, Quando adiciona ou marca meta, Então recusa e nada é gravado', async () => {
    const { professional, planId } = await openPlan();
    signIn('profissional', CLINIC_A_ID, professional.id);
    const { addCarePlanGoal, setCarePlanGoalAchieved } = await plano();

    const results = await Promise.all([
      addCarePlanGoal({
        id: planId,
        body: { level: 'seguranca', kind: 'livre', description: 'x' },
      }),
      setCarePlanGoalAchieved({ id: planId, goalId: 'g', achieved: true }),
    ]);

    expect(results.map((r) => r.success)).toEqual([false, false]);
    expect(
      await (await repos()).carePlanGoals.findByCarePlanId(planId),
    ).toEqual([]);
  });
});
