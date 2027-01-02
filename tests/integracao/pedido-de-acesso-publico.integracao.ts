import { count, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { issueConfirmationLink } from '@/domain/access-request/confirmation-link';
import { getRepositories } from '@/infrastructure/container';
import { confirmationEmailChannel } from '@/infrastructure/email/confirmation-email-channel';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { accessRequests as table } from '@/infrastructure/persistence/drizzle/schema';
import { systemScope } from '@/lib/auth/tenant-scope';
import { confirmAccessRequest } from '@/lib/server/access-request-intake';

process.env.ESTOMASYSTECH_DB_DRIVER ??= 'pglite';

const issue = (email: string) => {
  const now = new Date();
  return issueConfirmationLink(
    AccessRequest.create(
      {
        fullName: 'Maria Simultânea',
        email,
        corenState: 'SP',
        corenNumber: '123456',
      },
      now,
    ),
    now,
  );
};
const CONTACT = { cpf: '52998224725', phone: '11988887777' };

/** Disputas que o PGlite não reproduz: uma conexão só (DEV-274). */
describe('Feature: pedido público de acesso no Postgres (DEV-274)', () => {
  beforeEach(async () => {
    const db = await getDb();
    await db.execute(sql`DELETE FROM access_requests`);
    await db.execute(
      sql`DELETE FROM rate_limit_windows WHERE key LIKE 'access-request%'`,
    );
  });

  it('Dado o mesmo link, Quando confirmar cinco vezes ao mesmo tempo, Então só uma vale', async () => {
    const { accessRequests } = await getRepositories(systemScope());
    const { request, secret } = issue('uma@exemplo.test');
    await accessRequests.replacePending(request);

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => confirmAccessRequest(secret, CONTACT)),
    );

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    );
    expect(await accessRequests.countConfirmed()).toBe(1);
  });

  it('Dado o mesmo e-mail, Quando gravar cinco pedidos ao mesmo tempo, Então sobra um, sem erro de banco', async () => {
    const { accessRequests } = await getRepositories(systemScope());
    const written = await Promise.all(
      Array.from({ length: 5 }, () =>
        accessRequests.replacePending(issue('uma@exemplo.test').request),
      ),
    );

    expect(written).toContain(true);
    const [row] = await (await getDb()).select({ total: count() }).from(table);
    expect(row.total).toBe(1);
  });

  it('Dada uma troca de pedido, Quando confirmar o antigo ao mesmo tempo, Então fica um pedido só', async () => {
    const { accessRequests } = await getRepositories(systemScope());
    const old = issue('uma@exemplo.test');
    await accessRequests.replacePending(old.request);

    const [confirmed, replaced] = await Promise.allSettled([
      confirmAccessRequest(old.secret, CONTACT),
      accessRequests.replacePending(issue('uma@exemplo.test').request),
    ]);

    const [row] = await (await getDb()).select({ total: count() }).from(table);
    expect(row.total).toBe(1);
    expect(replaced.status).toBe('fulfilled');
    expect(await accessRequests.countConfirmed()).toBe(
      confirmed.status === 'fulfilled' ? 1 : 0,
    );
  });

  it('Dado o teto do dia, Quando 15 endereços pedem ao mesmo tempo, Então saem 10; e o mesmo endereço só consegue uma vaga', async () => {
    const channel = confirmationEmailChannel({
      apiKey: 'x',
      address: 'avisos@plataforma.test',
      dailyLimit: 1,
      clinicDailyLimit: 1,
    });
    const same = await Promise.all(
      Array.from({ length: 5 }, () => channel.reserve('uma@exemplo.test')),
    );
    expect(same.filter(Boolean)).toHaveLength(1);

    const others = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        channel.reserve(`pessoa${i}@exemplo.test`),
      ),
    );
    expect(others.filter(Boolean)).toHaveLength(9);
  });
});
