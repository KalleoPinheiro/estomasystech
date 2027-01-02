import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { issueConfirmationLink } from '@/domain/access-request/confirmation-link';
import { getRepositories } from '@/infrastructure/container';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { systemScope } from '@/lib/auth/tenant-scope';
import { confirmAccessRequest } from '@/lib/server/access-request-intake';

process.env.ESTOMASYSTECH_DB_DRIVER ??= 'pglite';

const CPFS = [
  '52998224725',
  '11144477735',
  '12345678909',
  '98765432100',
  '39053344705',
];

/** Disputas que o PGlite não reproduz: uma conexão só (DEV-274). */
describe('Feature: limites da fila de pedidos no Postgres (DEV-274)', () => {
  const links = async (total: number) => {
    const { accessRequests } = await getRepositories(systemScope());
    const now = new Date();
    return Promise.all(
      Array.from({ length: total }, async (_, i) => {
        const { request, secret } = issueConfirmationLink(
          AccessRequest.create(
            {
              fullName: 'Maria Simultânea',
              email: `pessoa${i}@exemplo.test`,
              corenState: 'SP',
              corenNumber: '123456',
            },
            now,
          ),
          now,
        );
        await accessRequests.replacePending(request);
        return secret;
      }),
    );
  };
  const waiting = async () =>
    (await getRepositories(systemScope())).accessRequests.countConfirmed();

  beforeEach(async () => {
    await (await getDb()).execute(sql`DELETE FROM access_requests`);
  });

  it('Dadas 28 pessoas na fila, Quando 5 confirmam ao mesmo tempo, Então entram 2', async () => {
    await (await getDb()).execute(
      sql`INSERT INTO access_requests (id, full_name, email, email_hash, registry, status, cpf, phone, created_at, confirmed_at)
          SELECT 'fila-' || n, 'Pessoa Fictícia', 'x', 'fila-' || n, 'COREN-SP 1', 'confirmed', 'x', 'x', now(), now()
          FROM generate_series(1, 28) AS n`,
    );
    const secrets = await links(5);
    const results = await Promise.allSettled(
      secrets.map((secret, i) =>
        confirmAccessRequest(secret, { cpf: CPFS[i], phone: '11988887777' }),
      ),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      2,
    );
    expect(await waiting()).toBe(30);
  });

  it('Dado o mesmo CPF em 5 pedidos, Quando confirmar ao mesmo tempo, Então fica um', async () => {
    const secrets = await links(5);
    await Promise.all(
      secrets.map((secret) =>
        confirmAccessRequest(secret, { cpf: CPFS[0], phone: '11988887777' }),
      ),
    );
    expect(await waiting()).toBe(1);
  });
});
