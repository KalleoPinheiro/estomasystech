import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CarePlan } from '@/domain/clinical/care-plan';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import { ConditionPhoto } from '@/domain/clinical/condition-photo';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { CLINIC_STAFF_ROLES } from '@/lib/auth/staff-roles';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { canRoleAccess } from '@/lib/staff-pages';
import { buildAppointment, buildPatient } from '../support/builders';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  ensureTestClinics,
} from '../support/clinics';
import { sessionToken } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const cookieStore = { value: undefined as string | undefined };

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
vi.mock('next/cache', () => ({ refresh: vi.fn() }));

const signIn = (role: Parameters<typeof sessionToken>[0]) => {
  cookieStore.value = sessionToken(
    role,
    `${role}@clinica.com`,
    undefined,
    CLINIC_A_ID,
  );
};

const repos = () => getRepositories(clinicScope(CLINIC_A_ID));
const ROLE_DENIED = 'Seu papel não tem acesso a este recurso';

const modules = {
  cadastro: () => import('@/app/(staff)/pacientes/[id]/actions/cadastro'),
  prontuario: () => import('@/app/(staff)/pacientes/[id]/actions/prontuario'),
  plano: () => import('@/app/(staff)/pacientes/[id]/actions/plano-cuidados'),
  curativo: () => import('@/app/(staff)/pacientes/[id]/actions/curativo'),
  exames: () => import('@/app/(staff)/pacientes/[id]/actions/exames'),
  consentimento: () =>
    import('@/app/(staff)/pacientes/[id]/actions/consentimento'),
  pacientes: () => import('@/app/(staff)/pacientes/actions'),
  hoje: () => import('@/app/(staff)/hoje-actions'),
};

/** Ação → rota `/api` equivalente. */
const ROUTE_OF: Record<keyof typeof modules, Record<string, string>> = {
  cadastro: {
    saveAnamnesis: '/api/patients/p1/anamnesis',
    linkPatientGuardian: '/api/patients/p1',
    createGuardian: '/api/guardians',
    updateGuardian: '/api/guardians/g1',
    deleteGuardian: '/api/guardians/g1',
  },
  prontuario: {
    createCondition: '/api/patients/p1/conditions',
    resolveCondition: '/api/conditions/c1',
    addConditionAssessment: '/api/conditions/c1/assessments',
    addEvolutionNote: '/api/patients/p1/evolutions',
  },
  plano: {
    openCarePlan: '/api/patients/p1/care-plans',
    resolveCarePlan: '/api/care-plans/p1',
    addCarePlanDiagnosis: '/api/care-plans/p1/diagnoses',
    prescribeCarePlanOutcome: '/api/care-plans/p1/outcomes',
    prescribeCarePlanIntervention: '/api/care-plans/p1/interventions',
    recordCarePlanIntervention: '/api/care-plan-interventions/i1/records',
    evaluateCarePlanOutcome: '/api/care-plan-outcomes/o1/evaluations',
    addCarePlanGoal: '/api/care-plans/p1/goals',
    setCarePlanGoalAchieved: '/api/care-plans/p1/goals',
  },
  // Sem rota própria: a família das sub-rotas do prontuário.
  curativo: {
    addDressingRecord: '/api/patients/p1/dressings',
    scheduleDressingReturn: '/api/patients/p1/dressings',
  },
  exames: {
    addLabExam: '/api/patients/p1/lab-exams',
    deleteLabExam: '/api/patients/p1/lab-exams',
  },
  consentimento: {
    registerPaperConsent: '/api/patients/p1/partner-consent/paper',
    revokePartnerConsent: '/api/patients/p1/partner-consent/revoke',
  },
  pacientes: {
    createPatient: '/api/patients',
    findPossibleDuplicatePatients: '/api/patients/duplicates',
  },
  hoje: {
    resolveFollowUp: '/api/follow-ups/f1',
    decideTriage: '/api/photos/f1',
    keepMajorityGuardian: '/api/guardians/majority/p1/keep',
  },
};

/** O handler da rota restringe além da família: a ação repete a restrição. */
const NARROWER: Record<string, readonly string[]> = {
  registerPaperConsent: ['company_admin', 'atendente'],
  keepMajorityGuardian: ['company_admin', 'atendente'],
};

type AnyAction = (input: unknown) => Promise<{ error: string | null }>;

const cases = Object.entries(ROUTE_OF).flatMap(([module, actions]) =>
  Object.entries(actions).flatMap(([name, api]) =>
    CLINIC_STAFF_ROLES.map((role) => ({
      module: module as keyof typeof modules,
      name,
      api,
      role,
      allowed: NARROWER[name]?.includes(role) ?? canRoleAccess(api, role),
    })),
  ),
);

beforeAll(async () => {
  await ensureTestClinics();
});

beforeEach(() => {
  cookieStore.value = undefined;
});

describe('Feature: ação e rota usam a mesma matriz de papéis (DEV-271, ACE-RN-79)', () => {
  it.each(Object.keys(modules) as Array<keyof typeof modules>)(
    'Dado o módulo %s, Quando lista as ações, Então todas têm rota equivalente na tabela',
    async (module) => {
      expect(Object.keys(await modules[module]()).sort()).toEqual(
        Object.keys(ROUTE_OF[module]).sort(),
      );
    },
  );

  it.each(cases)(
    'Dado o papel $role, Quando chama $name, Então responde como $api',
    async ({ module, name, role, allowed }) => {
      signIn(role);
      const actions = (await modules[module]()) as unknown as Record<
        string,
        AnyAction
      >;

      // Entrada vazia: o papel é conferido antes da validação.
      const { error } = await actions[name](undefined);

      expect(error).not.toBeNull();
      expect(error === ROLE_DENIED).toBe(!allowed);
    },
  );

  it('Dado o papel atendente, Quando envia registros válidos do prontuário, Então nada é gravado', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    const appointment = buildAppointment({ patientId: patient.id });
    await r.appointments.save(appointment);
    const condition = ClinicalCondition.create({
      patientId: patient.id,
      kind: 'wound',
      title: 'Lesão',
    });
    await r.conditions.save(condition);
    const photo = ConditionPhoto.create({
      conditionId: condition.id,
      contentType: 'image/png',
      sizeBytes: 1000,
      origin: 'patient',
      patientNote: null,
    });
    await r.conditionPhotos.save(photo);
    const patientId = patient.id;
    signIn('atendente');

    const results = [
      await (await modules.cadastro()).saveAnamnesis({
        patientId,
        body: { allergies: 'Látex' },
      }),
      await (await modules.prontuario()).createCondition({
        patientId,
        body: { kind: 'wound', title: 'Outra lesão' },
      }),
      await (await modules.prontuario()).addEvolutionNote({
        patientId,
        body: { subjective: 'Relato' },
      }),
      await (await modules.plano()).openCarePlan({ patientId, body: {} }),
      await (await modules.curativo()).addDressingRecord({
        patientId,
        body: {
          appointmentId: appointment.id,
          primaryCover: 'Alginato',
          nextChangeOn: '2026-12-02',
          items: [],
        },
      }),
      await (await modules.hoje()).decideTriage({
        id: photo.id,
        decision: 'reviewed',
      }),
    ];

    expect(results.map((result) => result.error)).toEqual(
      results.map(() => ROLE_DENIED),
    );
    expect(await r.anamneses.findByPatientId(patientId)).toBeNull();
    expect(await r.conditions.findByPatientId(patientId)).toHaveLength(1);
    expect(await r.evolutions.findByPatientId(patientId)).toHaveLength(0);
    expect(await r.carePlans.findByPatientId(patientId)).toHaveLength(0);
    expect(await r.dressingRecords.findByPatientId(patientId)).toHaveLength(0);
    expect((await r.conditionPhotos.findById(photo.id))?.triageStatus).toBe(
      'pending',
    );
  });
});

describe('Feature: gravações do prontuário pelo Admin (DEV-271)', () => {
  it('Dado o Admin, Quando salva a anamnese, Então grava e audita uma vez', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    signIn('company_admin');

    const result = await (await modules.cadastro()).saveAnamnesis({
      patientId: patient.id,
      body: { allergies: 'Látex' },
    });

    expect(result.success).toBe(true);
    expect((await r.anamneses.findByPatientId(patient.id))?.allergies).toBe(
      'Látex',
    );
    const events = (await r.auditEvents.findAll()).filter(
      (e) => e.resourceType === 'anamnesis' && e.patientId === patient.id,
    );
    expect(events.map((e) => e.action)).toEqual(['update']);
  });

  it('Dado recurso de outra empresa, Quando o Admin da A grava, Então não encontra e nada muda', async () => {
    const other = await getRepositories(clinicScope(CLINIC_B_ID));
    const stranger = buildPatient();
    await other.patients.save(stranger);
    const plan = CarePlan.create({ patientId: stranger.id });
    await other.carePlans.save(plan);
    signIn('company_admin');

    const anamnesis = await (await modules.cadastro()).saveAnamnesis({
      patientId: stranger.id,
      body: { allergies: 'Látex' },
    });
    const outcome = await (await modules.plano()).prescribeCarePlanOutcome({
      id: plan.id,
      body: { outcomeCode: '1101', baselineScore: 1, targetScore: 3 },
    });

    expect(anamnesis.error).toMatch(/não encontrad/i);
    expect(outcome.error).toMatch(/não encontrad/i);
    expect(await other.anamneses.findByPatientId(stranger.id)).toBeNull();
  });

  it('Dado o corpo sem título, Quando o Admin cria condição, Então a validação recusa antes de gravar', async () => {
    const r = await repos();
    const patient = buildPatient();
    await r.patients.save(patient);
    signIn('company_admin');

    const result = await (await modules.prontuario()).createCondition({
      patientId: patient.id,
      body: { kind: 'wound', title: '' },
    });

    expect(result.success).toBe(false);
    expect(result.error).not.toBe(ROLE_DENIED);
    expect(await r.conditions.findByPatientId(patient.id)).toHaveLength(0);
  });
});
