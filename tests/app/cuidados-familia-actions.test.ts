import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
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
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn(), forbidden: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));

const signIn = (
  role: Parameters<typeof sessionToken>[0],
  clinicId: string = CLINIC_A_ID,
) => {
  cookieStore.value = sessionToken(
    role,
    `${role}@clinica.com`,
    undefined,
    clinicId,
  );
};

const actions = () =>
  import('@/app/(staff)/configuracoes/diagnosticos/diagnosis-actions');
const catalogOf = async (clinicId: string) =>
  (await getRepositories(clinicScope(clinicId))).clinicDiagnoses.list();
const auditOf = async (resourceId: string) =>
  (
    await (
      await getRepositories(clinicScope(CLINIC_A_ID))
    ).auditEvents.findAll()
  ).filter(
    (event) =>
      event.resourceType === 'clinic_nursing_diagnosis' &&
      event.resourceId === resourceId,
  );

let counter = 0;
const unique = (label: string) => `${label} ${Date.now()}-${counter++}`;

beforeEach(async () => {
  await ensureTestClinics();
  cookieStore.value = undefined;
});

describe('Feature: cuidados para a família no catálogo — ação (PRO-RN-55)', () => {
  it('Dado admin, Quando cadastra com cuidados e depois edita, Então grava o texto com trilha', async () => {
    signIn('company_admin');
    const { createClinicDiagnosis, setClinicDiagnosisFamilyCare } =
      await actions();
    const created = await createClinicDiagnosis({
      label: unique('Autocuidado'),
      familyCare: 'Lave as mãos antes da troca',
    });
    if (!created.success) throw new Error(created.error);
    expect(created.data.familyCare).toBe('Lave as mãos antes da troca');

    const cleared = await setClinicDiagnosisFamilyCare({
      id: created.data.id,
      familyCare: null,
    });
    const filled = await setClinicDiagnosisFamilyCare({
      id: created.data.id,
      familyCare: 'Esvazie a bolsa com um terço',
    });

    expect(cleared.success && cleared.data.familyCare).toBeUndefined();
    expect(filled.success && filled.data.familyCare).toBe(
      'Esvazie a bolsa com um terço',
    );
    const details = (await auditOf(created.data.id)).map((e) => e.detail);
    expect(details).toContain('cuidados vazios');
    expect(details).toContain('cuidados preenchidos');
  });

  it('Dado item de outra empresa, Quando edita os cuidados, Então não encontra', async () => {
    signIn('company_admin', CLINIC_B_ID);
    const { createClinicDiagnosis, setClinicDiagnosisFamilyCare } =
      await actions();
    const created = await createClinicDiagnosis({ label: unique('Medo') });
    if (!created.success) throw new Error(created.error);

    signIn('company_admin', CLINIC_A_ID);
    const result = await setClinicDiagnosisFamilyCare({
      id: created.data.id,
      familyCare: 'Texto',
    });

    expect(result.success).toBe(false);
  });
});
