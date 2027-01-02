import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { getRepositories } from '@/infrastructure/container';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { systemScope } from '@/lib/auth/tenant-scope';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER ??= 'pglite';
process.env.APP_URL = 'https://app.estomasystech.test';

const SUPER_ADMIN = cookieHeaderFor('super_admin', 'dono@teste.invalid', null);

const count = async (query: ReturnType<typeof sql>) => {
  const { rows } = (await (await getDb()).execute(query)) as unknown as {
    rows: { total: number }[];
  };
  return rows[0]?.total;
};

/** Pedidos de acesso no Postgres real (DEV-274): isolamento e decisões simultâneas. */
describe('Feature: pedidos de acesso no Postgres (DEV-274)', () => {
  beforeEach(async () => {
    await (await getDb()).execute(sql`DELETE FROM access_requests`);
  });

  it('Dado um pedido sem empresa, Quando o papel da aplicação lê com uma empresa na sessão, Então não vê nada', async () => {
    const now = new Date();
    const { accessRequests } = await getRepositories(systemScope());
    await accessRequests.create(
      AccessRequest.create(
        {
          fullName: 'Maria Escondida',
          email: 'escondida@exemplo.test',
          corenState: 'SP',
          corenNumber: '123456',
        },
        now,
      ),
    );

    const seen = await (await getDb()).transaction(async (tx) => {
      const total = async () => {
        const { rows } = (await tx.execute(
          sql`SELECT count(*)::int AS total FROM access_requests`,
        )) as unknown as { rows: { total: number }[] };
        return rows[0]?.total;
      };
      const asOwner = await total();
      await tx.execute(
        sql`SELECT set_config('app.clinic_id', 'legacy-clinic', true)`,
      );
      await tx.execute(sql`SET LOCAL ROLE estomasystech_app`);
      return [asOwner, await total()];
    });

    expect(seen).toEqual([1, 0]);
  });

  it('Dado um pedido, Quando aprovar e recusar ao mesmo tempo, Então só uma decisão vale e não sobra empresa órfã', async () => {
    const now = new Date();
    const { accessRequests } = await getRepositories(systemScope());
    const request = AccessRequest.create(
      {
        fullName: 'Maria Simultânea',
        email: 'simultanea@exemplo.test',
        corenState: 'SP',
        corenNumber: '123456',
      },
      now,
    ).confirm({ cpf: '52998224725', phone: '11988887777' }, now);
    await accessRequests.create(request);
    const approve = await import(
      '@/app/api/platform/access-requests/[id]/approve/route'
    );
    const refuse = await import(
      '@/app/api/platform/access-requests/[id]/refuse/route'
    );
    const call = (route: typeof approve) =>
      route.POST(
        jsonRequest('/api/platform/access-requests/x', 'POST', {}, SUPER_ADMIN),
        { params: Promise.resolve({ id: request.id }) },
      );

    const responses = await Promise.all([
      call(approve),
      call(refuse),
      call(approve),
    ]);

    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    const approved =
      (await accessRequests.findById(request.id))?.status === 'approved';
    expect(
      await count(
        sql`SELECT count(*)::int AS total FROM clinics WHERE name = 'Maria Simultânea'`,
      ),
    ).toBe(approved ? 1 : 0);
  });
});
