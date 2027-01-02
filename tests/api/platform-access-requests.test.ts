import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { getRepositories } from '@/infrastructure/container';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import {
  accessRequests,
  clinics,
} from '@/infrastructure/persistence/drizzle/schema';
import { clinicScope, systemScope } from '@/lib/auth/tenant-scope';
import type { AccessRequestDto } from '@/lib/dto';
import { spyOnSentEmails } from '../support/email';
import { providerCalls, stubProviderFetch } from '../support/email-channel';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';
process.env.APP_URL = 'https://app.estomasystech.test';

interface Envelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}
interface Approved {
  clinicId: string;
  email: string;
  delivered: boolean;
  inviteUrl: string | null;
}

const SUPER_ADMIN = cookieHeaderFor('super_admin', 'dono@teste.invalid', null);
const NOW = new Date();
const CPFS = ['52998224725', '39053344705', '98765432100', '11144477735'];

const save = async (email: string, cpf: string, confirm = true) => {
  const request = AccessRequest.create(
    {
      fullName: `Maria ${email.split('@')[0]}`,
      email,
      corenState: 'SP',
      corenNumber: '123456',
    },
    NOW,
  );
  const saved = confirm
    ? request.confirm({ cpf, phone: '11988887777' }, NOW)
    : request;
  const { accessRequests: repo } = await getRepositories(systemScope());
  await repo.create(saved);
  return saved;
};

const list = async (cookie = SUPER_ADMIN) => {
  const route = await import('@/app/api/platform/access-requests/route');
  const response = await route.GET(
    jsonRequest('/api/platform/access-requests', 'GET', undefined, cookie),
  );
  return {
    status: response.status,
    body: (await response.json()) as Envelope<AccessRequestDto[]>,
  };
};

const decide = async <T>(
  action: 'approve' | 'refuse',
  id: string,
  body?: unknown,
  cookie = SUPER_ADMIN,
) => {
  const route =
    action === 'approve'
      ? await import('@/app/api/platform/access-requests/[id]/approve/route')
      : await import('@/app/api/platform/access-requests/[id]/refuse/route');
  const response = await route.POST(
    jsonRequest(
      `/api/platform/access-requests/${id}/${action}`,
      'POST',
      body,
      cookie,
    ),
    { params: Promise.resolve({ id }) },
  );
  return {
    status: response.status,
    body: (await response.json()) as Envelope<T>,
  };
};

const countClinics = async () =>
  (await (await getDb()).select({ id: clinics.id }).from(clinics)).length;

describe('Feature: pedidos de acesso na plataforma (DEV-274)', () => {
  beforeEach(async () => {
    await (await getDb()).delete(accessRequests);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('Dados pedidos confirmado e não confirmado, Quando o super_admin lista, Então vê só o confirmado, com CPF mascarado', async () => {
    const request = await save('lista@exemplo.test', CPFS[0]);
    await save('sem-confirmar@exemplo.test', CPFS[0], false);

    const { status, body } = await list();

    expect(status).toBe(200);
    expect(body.data).toEqual([
      {
        id: request.id,
        fullName: 'Maria lista',
        email: 'lista@exemplo.test',
        registry: 'COREN-SP 123456',
        status: 'confirmed',
        cpfMasked: '***.***.247-**',
        phone: expect.stringContaining('98888-7777'),
        confirmedAt: NOW.toISOString(),
        decidedAt: null,
        createdClinicId: null,
        refusalNote: null,
      },
    ]);
    expect(JSON.stringify(body)).not.toContain(CPFS[0]);
  });

  it.each([
    'company_admin',
    'atendente',
    'profissional',
    'patient',
    'partner',
  ] as const)(
    'Dado %s, Quando listar ou decidir, Então 403 e nada muda',
    async (role) => {
      const request = await save('papel@exemplo.test', CPFS[0]);
      const cookie = cookieHeaderFor(role);

      expect((await list(cookie)).status).toBe(403);
      for (const action of ['approve', 'refuse'] as const) {
        expect((await decide(action, request.id, {}, cookie)).status).toBe(403);
      }
      const { accessRequests: repo } = await getRepositories(systemScope());
      expect((await repo.findById(request.id))?.status).toBe('confirmed');
    },
  );

  it('Dado o canal de e-mail desligado, Quando aprovar, Então cria a autônoma, devolve o link, grava a trilha e apaga CPF e telefone do pedido', async () => {
    const request = await save('aprovada@exemplo.test', CPFS[0]);

    const { status, body } = await decide<Approved>('approve', request.id);

    expect(status).toBe(200);
    expect(body.data).toMatchObject({
      email: 'aprovada@exemplo.test',
      delivered: false,
      inviteUrl: expect.stringMatching(
        /^https:\/\/app\.estomasystech\.test\/definir-senha\?token=/,
      ),
    });
    const scoped = await getRepositories(clinicScope(body.data.clinicId));
    expect(await scoped.clinics.findById(body.data.clinicId)).toMatchObject({
      kind: 'individual',
      cpf: CPFS[0],
      name: 'Maria aprovada',
      createdBy: 'dono@teste.invalid',
    });
    const trail = (await scoped.auditEvents.findAll()).map(
      (e) => `${e.action} ${e.resourceType} ${e.detail}`,
    );
    expect(trail.sort()).toEqual([
      'create account null',
      'create clinic null',
      'create professional cadastrado',
      'update access_request aprovado',
    ]);
    const [row] = await (await getDb())
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.id, request.id));
    expect(row).toMatchObject({
      status: 'approved',
      cpf: null,
      phone: null,
      clinicId: body.data.clinicId,
    });
  });

  it('Dado o canal compartilhado ligado, Quando aprovar, Então o convite sai por e-mail e o link não volta', async () => {
    vi.stubEnv('SHARED_EMAIL_API_KEY', 're_teste');
    vi.stubEnv('SHARED_EMAIL_ADDRESS', 'avisos@envio.test');
    const fetchMock = stubProviderFetch();
    const request = await save('convite@exemplo.test', CPFS[1]);

    const { body } = await decide<Approved>('approve', request.id);

    expect(body.data).toMatchObject({ delivered: true, inviteUrl: null });
    expect(providerCalls(fetchMock).map((call) => call.to)).toEqual([
      'convite@exemplo.test',
    ]);
  });

  it('Dadas duas aprovações seguidas, Quando a segunda chega, Então 409 e só uma empresa existe', async () => {
    const request = await save('dupla@exemplo.test', CPFS[2]);
    const before = await countClinics();

    const first = await decide('approve', request.id);
    const second = await decide('approve', request.id);

    expect([first.status, second.status]).toEqual([200, 409]);
    expect(await countClinics()).toBe(before + 1);
  });

  it('Dado CPF que já é de outra cliente, Quando aprovar, Então 400 com a mensagem, e o pedido continua à espera', async () => {
    const first = await save('dona-do-cpf@exemplo.test', CPFS[3]);
    await decide('approve', first.id);
    const repeated = await save('repetida@exemplo.test', CPFS[3]);

    const { status, body } = await decide('approve', repeated.id);

    expect(status).toBe(400);
    expect(body.error).toBe('Já existe profissional autônoma com este CPF');
    const { accessRequests: repo } = await getRepositories(systemScope());
    expect((await repo.findById(repeated.id))?.status).toBe('confirmed');
  });

  it('Dado o pedido, Quando recusar com observação, Então guarda só para a plataforma e nem a trilha nem o aviso a levam', async () => {
    const sent = spyOnSentEmails();
    const request = await save('recusada@exemplo.test', CPFS[0]);

    const { status, body } = await decide<{ notified: boolean }>(
      'refuse',
      request.id,
      { note: 'registro inativo' },
    );

    expect(status).toBe(200);
    // Sem credencial de e-mail no teste, o aviso não sai e a tela é avisada.
    expect(body.data).toEqual({ notified: false });
    expect(sent.bodies).toEqual([]);
    expect((await list()).body.data[0]).toMatchObject({
      status: 'refused',
      refusalNote: 'registro inativo',
      cpfMasked: null,
      phone: null,
    });
    const { auditEvents } = await getRepositories(systemScope());
    const events = (await auditEvents.findPlatformTrail()).filter(
      (e) => e.resourceId === request.id,
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      clinicId: null,
      action: 'update',
      resourceType: 'access_request',
      detail: 'recusado',
    });
  });

  it('Dado o canal da plataforma ligado, Quando recusar sem corpo, Então o aviso sai sem observação', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_teste');
    vi.stubEnv('EMAIL_FROM', 'Plataforma <avisos@envio.test>');
    const fetchMock = stubProviderFetch();
    const request = await save('avisada@exemplo.test', CPFS[0]);

    const { body } = await decide('refuse', request.id);

    expect(body.data).toEqual({ notified: true });
    expect(providerCalls(fetchMock).map((call) => call.to)).toEqual([
      'avisada@exemplo.test',
    ]);
  });

  it('Dado id desconhecido ou observação longa demais, Quando decidir, Então 404 ou 400', async () => {
    const request = await save('limites@exemplo.test', CPFS[0]);

    expect((await decide('approve', 'x')).status).toBe(404);
    expect((await decide('refuse', 'x')).status).toBe(404);
    expect(
      (await decide('refuse', request.id, { note: 'n'.repeat(501) })).status,
    ).toBe(400);
  });
});

describe('Feature: retenção apaga pedidos vencidos (DEV-274)', () => {
  const run = async () => {
    vi.stubEnv('CRON_SECRET', 'segredo-do-cron');
    const route = await import('@/app/api/retention/run/route');
    const response = await route.POST(
      jsonRequest('/api/retention/run', 'POST', undefined, {
        'x-cron-secret': 'segredo-do-cron',
      }),
    );
    return {
      status: response.status,
      body: (await response.json()) as Envelope<{
        accessRequests: number | null;
        clinics: unknown[];
      }>,
    };
  };
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('Dado pedido não confirmado há mais de 7 dias, Quando o job roda, Então apaga e devolve a contagem', async () => {
    const db = await getDb();
    await db.delete(accessRequests);
    const old = await save('antiga@exemplo.test', CPFS[0], false);
    await db
      .update(accessRequests)
      .set({ createdAt: new Date(Date.now() - 8 * 86_400_000) })
      .where(eq(accessRequests.id, old.id));
    await save('nova@exemplo.test', CPFS[0], false);

    expect((await run()).body.data.accessRequests).toBe(1);
    expect(await db.select().from(accessRequests)).toHaveLength(1);
  });

  it('Dada falha ao apagar pedidos, Quando o job roda, Então a retenção das empresas segue', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { DrizzleAccessRequestRepository } = await import(
      '@/infrastructure/persistence/drizzle/drizzle-access-request-repository'
    );
    vi.spyOn(
      DrizzleAccessRequestRepository.prototype,
      'deleteExpired',
    ).mockRejectedValue(new Error('banco fora'));

    const { status, body } = await run();

    expect(status).toBe(200);
    expect(body.data.accessRequests).toBeNull();
    expect(body.data.clinics.length).toBeGreaterThan(0);
    expect(error).toHaveBeenCalled();
  });
});
