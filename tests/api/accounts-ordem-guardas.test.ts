import { NextRequest } from 'next/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { seedPortalRecord } from '../support/portal-account';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

type Role = Parameters<typeof cookieHeaderFor>[0];

async function create(actor: Role, body: Record<string, unknown>) {
  const { POST } = await import('@/app/api/accounts/route');
  const response = await POST(
    jsonRequest(
      '/api/accounts',
      'POST',
      body,
      cookieHeaderFor(actor, `${actor}@example.com`, CLINIC_A_ID),
    ),
  );
  const json = (await response.json()) as { error: string | null };
  return { status: response.status, error: json.error };
}

const PROFESSIONAL_NOT_FOUND = 'Profissional vinculado não encontrado';

describe('Feature: ordem das guardas em POST /api/accounts (#815)', () => {
  beforeAll(ensureTestClinics);

  it('Dado pedido sem sessão e corpo inválido, Quando criar conta, Então 401 antes de ler o corpo', async () => {
    const { POST } = await import('@/app/api/accounts/route');
    const response = await POST(
      new NextRequest('http://localhost/api/accounts', {
        method: 'POST',
        body: 'não é json',
      }),
    );
    expect(response.status).toBe(401);
  });

  it.each([
    ['patient', { patientId: 'inexistente' }],
    ['partner', { partnerId: 'inexistente' }],
    ['guardian', { guardianId: 'inexistente' }],
  ])(
    'Dado %s com profissional e titular inexistentes, Quando criar, Então o profissional é recusado primeiro',
    async (role, link) => {
      const result = await create('company_admin', {
        email: `ordem-${role}@x.com`,
        role,
        professionalId: 'inexistente',
        ...link,
      });
      expect(result).toEqual({ status: 400, error: PROFESSIONAL_NOT_FOUND });
    },
  );

  it.each([
    ['patient', { patientId: 'inexistente' }, 'Paciente'],
    ['partner', { partnerId: 'inexistente' }, 'Parceiro'],
  ])(
    'Dado %s com cadastro inexistente, Quando criar, Então recusa o vínculo',
    async (role, link, label) => {
      const result = await create('company_admin', {
        email: `vinculo-${role}@x.com`,
        role,
        ...link,
      });
      expect(result).toEqual({
        status: 400,
        error: `${label} vinculado não encontrado`,
      });
    },
  );

  it('Dado atendente e papel acima do dele, Quando o vínculo não existe, Então 400; Quando não há vínculo, Então 403', async () => {
    const body = { email: 'hierarquia-ordem@x.com', role: 'company_admin' };
    expect(
      await create('atendente', { ...body, professionalId: 'inexistente' }),
    ).toEqual({ status: 400, error: PROFESSIONAL_NOT_FOUND });
    expect((await create('atendente', body)).status).toBe(403);
  });

  it('Dado parceiro com vínculos de outros papéis no corpo, Quando criar, Então eles são ignorados', async () => {
    const result = await create('company_admin', {
      email: 'parceiro-outros-vinculos@x.com',
      role: 'partner',
      partnerId: await seedPortalRecord('partner'),
      patientId: 'inexistente',
      guardianId: 'inexistente',
    });
    expect(result).toEqual({ status: 200, error: null });
  });
});
