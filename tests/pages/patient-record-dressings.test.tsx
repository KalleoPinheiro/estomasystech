// @vitest-environment jsdom

import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@/domain/auth/user-role';
import { renderPatientRecord } from '../support/render-patient-record';
import { identityFor, WithStaffIdentity } from '../support/staff-identity';

vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/cadastro',
  async () => (await import('../support/ficha-actions-via-fetch')).cadastro,
);
vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/prontuario',
  async () => (await import('../support/ficha-actions-via-fetch')).prontuario,
);
vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/plano-cuidados',
  async () =>
    (await import('../support/ficha-actions-via-fetch')).planoCuidados,
);
vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/consentimento',
  async () =>
    (await import('../support/ficha-actions-via-fetch')).consentimento,
);

vi.mock('@/app/(staff)/pacientes/[id]/actions/curativo', () => ({
  addDressingRecord: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const ok = (data: unknown) => ({
  ok: true,
  json: async () => ({ success: true, data, error: null }),
});

const patient = {
  id: 'pac-1',
  fullName: 'Maria Souza',
  email: 'maria@example.com',
  phone: '11988887777',
  birthDate: null,
  notes: null,
  referredByPartnerId: null,
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const CLINICAL = /\/(anamnesis|conditions|evolutions|care-plans)$/;

function mockApi(role: UserRole) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('/api/auth/identity')) return ok(identityFor(role));
    if (url === '/api/patients/pac-1') return ok(patient);
    if (CLINICAL.test(url)) return ok(url.endsWith('anamnesis') ? null : []);
    if (url.startsWith('/api/packages')) return ok([]);
    if (url.endsWith('/packages')) return ok([]);
    if (url.startsWith('/api/procedures')) return ok([]);
    throw new Error(`unexpected fetch: ${url}`);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

const dressings = {
  data: {
    records: [],
    appointments: [
      {
        id: 'con-1',
        startsAt: '2026-11-28T12:00:00.000Z',
        procedure: 'Curativo',
      },
    ],
    supplies: [],
  },
  error: null,
};

/** Curativo em etapas (#963, T4b): seção na aba Evoluções, decisão de 2026-11-29. */
describe('Feature: curativos na aba Evoluções da ficha', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('Dado o bloco de curativos, Quando abre Evoluções, Então vê a seção Curativos; com texto digitado, trocar de aba pede confirmação', async () => {
    mockApi('company_admin');
    await renderPatientRecord(
      (children) => <WithStaffIdentity>{children}</WithStaffIdentity>,
      {
        role: 'company_admin',
        initialTab: 'evolucoes',
        overrides: { dressings },
      },
    );

    const section = await screen.findByRole('region', { name: 'Curativos' });
    fireEvent.click(
      await within(section).findByRole('button', { name: '+ Novo curativo' }),
    );
    fireEvent.change(within(section).getByLabelText(/Cobertura primária/), {
      target: { value: 'Alginato' },
    });
    fireEvent.mouseDown(screen.getByText('Anamnese'));

    expect(
      await screen.findByText('Descartar alterações?'),
    ).toBeInTheDocument();
  });

  it('Dado sem o bloco de curativos, Quando abre Evoluções, Então a seção não aparece', async () => {
    mockApi('company_admin');
    await renderPatientRecord(
      (children) => <WithStaffIdentity>{children}</WithStaffIdentity>,
      { role: 'company_admin', initialTab: 'evolucoes' },
    );

    await screen.findByText('Maria Souza');
    expect(screen.queryByRole('region', { name: 'Curativos' })).toBeNull();
  });
});
