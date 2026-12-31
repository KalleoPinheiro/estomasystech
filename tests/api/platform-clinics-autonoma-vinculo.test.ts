import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';
process.env.APP_URL = 'https://app.estomasystech.test';

interface Created {
  clinic: { id: string };
  admin: { id: string; email: string; professionalId: string | null };
}

const SUPER_ADMIN = cookieHeaderFor(
  'super_admin',
  'dono@estomasystech.app',
  null,
);

const individualBody = (overrides: Record<string, unknown> = {}) => ({
  kind: 'individual',
  name: '  Autônoma Fictícia  ',
  cnpj: null,
  cpf: '529.982.247-25',
  contactPhone: '11 98888-7777',
  contactEmail: 'contato@autonoma.test',
  adminEmail: 'autonoma@exemplo.test',
  professionalName: '',
  professionalRegistry: 'COREN-SP 123456',
  ...overrides,
});

const companyBody = (overrides: Record<string, unknown> = {}) => ({
  name: 'Clínica Fictícia',
  cnpj: '12.345.678/0001-95',
  contactPhone: '11 98888-7777',
  contactEmail: 'contato@clinica.test',
  adminEmail: 'admin@clinica.test',
  professionalName: 'Responsável Técnica',
  professionalRegistry: 'COREN-SP 654321',
  ...overrides,
});

const create = async (body: unknown) => {
  const route = await import('@/app/api/platform/clinics/route');
  const response = await route.POST(
    jsonRequest('/api/platform/clinics', 'POST', body, SUPER_ADMIN),
  );
  const json = (await response.json()) as { data: Created };
  return { status: response.status, data: json.data };
};

const repositories = async (clinicId: string) => {
  const { getRepositories } = await import('@/infrastructure/container');
  const { clinicScope } = await import('@/lib/auth/tenant-scope');
  return getRepositories(clinicScope(clinicId));
};

const clinicCount = async () => {
  const { clinics } = await repositories('legacy-clinic');
  return (await clinics.findAll()).length;
};

describe('Feature: Autônoma nasce com conta, cadastro profissional e vínculo (DEV-255)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Dada a autônoma, Quando o super_admin criar, Então nasce um profissional ativo com o nome e o COREN dela, ligado à conta', async () => {
    const { status, data } = await create(individualBody());

    expect(status).toBe(200);
    const { professionals, userAccounts } = await repositories(data.clinic.id);
    const team = await professionals.findAll();
    expect(team).toHaveLength(1);
    expect(team[0]).toMatchObject({
      fullName: 'Autônoma Fictícia',
      registry: 'COREN-SP 123456',
      isActive: true,
      commissionRule: null,
    });
    const account = await userAccounts.findById(data.admin.id);
    expect(account?.role).toBe('company_admin');
    expect(account?.professionalId).toBe(team[0].id);
    expect(data.admin.professionalId).toBe(team[0].id);
  });

  it('Dada a autônoma recém-criada, Quando ela escrever uma evolução, Então a evolução sai com ela como profissional', async () => {
    const { data } = await create(
      individualBody({ cpf: '98765432100', adminEmail: 'autora@exemplo.test' }),
    );
    const session = cookieHeaderFor(
      'company_admin',
      data.admin.email,
      data.clinic.id,
    );
    const patients = await import('@/app/api/patients/route');
    const patient = (await (
      await patients.POST(
        jsonRequest(
          '/api/patients',
          'POST',
          { fullName: 'Paciente Fictício', phone: '11 97777-6666' },
          session,
        ),
      )
    ).json()) as { data: { id: string } };

    const evolutions = await import('@/app/api/patients/[id]/evolutions/route');
    const response = await evolutions.POST(
      jsonRequest(
        `/api/patients/${patient.data.id}/evolutions`,
        'POST',
        { subjective: 'Sem queixas', plan: 'Manter conduta' },
        session,
      ),
      { params: Promise.resolve({ id: patient.data.id }) },
    );
    const note = (await response.json()) as {
      data: { professionalId: string | null };
    };

    expect(response.status).toBe(200);
    expect(data.admin.professionalId).not.toBeNull();
    expect(note.data.professionalId).toBe(data.admin.professionalId);
  });

  it('Dada a autônoma criada, Quando ler a trilha da clínica, Então o cadastro do profissional está nela com o super_admin', async () => {
    const { data } = await create(
      individualBody({ cpf: '39053344705', adminEmail: 'trilha@exemplo.test' }),
    );

    const { auditEvents } = await repositories(data.clinic.id);
    expect(await auditEvents.findAll()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'create',
          resourceType: 'professional',
          resourceId: data.admin.professionalId,
          detail: 'cadastrado',
          actorRole: 'super_admin',
          clinicId: data.clinic.id,
        }),
      ]),
    );
  });

  it('Dada falha ao gravar o profissional, Quando criar a autônoma, Então nada é criado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { DrizzleProfessionalRepository } = await import(
      '@/infrastructure/persistence/drizzle/drizzle-professional-repository'
    );
    vi.spyOn(DrizzleProfessionalRepository.prototype, 'save').mockRejectedValue(
      new Error('banco fora do ar'),
    );
    const before = await clinicCount();

    const { status } = await create(
      individualBody({ cpf: '71428793860', adminEmail: 'falha@exemplo.test' }),
    );

    expect(status).toBe(500);
    expect(await clinicCount()).toBe(before);
  });

  it('Dada a clínica com CNPJ e responsável técnica, Quando criar, Então nenhum profissional nasce e a conta fica sem vínculo', async () => {
    const { status, data } = await create(companyBody());

    expect(status).toBe(200);
    const { professionals } = await repositories(data.clinic.id);
    expect(await professionals.findAll()).toEqual([]);
    expect(data.admin.professionalId).toBeNull();
  });
});
