import { sql } from 'drizzle-orm';
import { Client } from 'pg';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { UserAccount } from '@/domain/auth/user-account';
import { Professional } from '@/domain/professional/professional';
import { getRepositories } from '@/infrastructure/container';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { UNSET_PASSWORD_HASH } from '@/lib/auth/password';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { withDatabase } from '../support/postgres-integration';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER ??= 'pglite';

/**
 * Ligação da conta do admin ao cadastro profissional (DEV-254, Postgres real).
 * Outra conexão, fora do pool do app, tranca as contas de admin e liga a outra
 * admin ao mesmo profissional. O pedido da rota tem de esperar essa trava e
 * avaliar a regra com o estado já confirmado: sem a trava, as duas passariam.
 */

let seq = 0;

const seedAdmin = async () => {
  const { userAccounts } = await getRepositories(clinicScope(CLINIC_A_ID));
  const account = UserAccount.create({
    email: `ligacao-corrida-${++seq}@a.test`,
    passwordHash: UNSET_PASSWORD_HASH,
    role: 'company_admin',
    clinicId: CLINIC_A_ID,
  });
  await userAccounts.save(account);
  return account;
};

const seedProfessional = async () => {
  const { professionals } = await getRepositories(clinicScope(CLINIC_A_ID));
  const professional = Professional.create({
    fullName: `Enfermeira Sintética ${++seq}`,
  });
  await professionals.save(professional);
  return professional;
};

const link = async (account: UserAccount, professionalId: string) => {
  const route = await import('@/app/api/me/professional/route');
  const response = await route.POST(
    jsonRequest(
      '/api/me/professional',
      'POST',
      { professionalId },
      cookieHeaderFor('company_admin', account.email, CLINIC_A_ID),
    ),
  );
  const { error } = (await response.json()) as { error: string | null };
  return { status: response.status, error };
};

async function outsideConnection(): Promise<Client> {
  const db = await getDb();
  const { rows } = (await db.execute(
    sql`select current_database() as name`,
  )) as unknown as { rows: { name: string }[] };
  const client = new Client({
    connectionString: withDatabase(
      inject('integrationDatabaseUrl'),
      rows[0]?.name ?? '',
    ),
  });
  await client.connect();
  return client;
}

async function waitForBlockedRequest(client: Client): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await client.query<{ waiting: number }>(
      `select count(*)::int as waiting from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if ((rows[0]?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('a ligação não chegou a esperar a trava das contas de admin');
}

describe('Feature: ligação concorrente ao mesmo profissional (DEV-254, Postgres real)', () => {
  beforeAll(ensureTestClinics);

  it('Dada outra admin que se liga primeiro na mesma hora, Quando o pedido espera e segue, Então recebe 409 e fica sem vínculo', async () => {
    const [winner, waiting] = [await seedAdmin(), await seedAdmin()];
    const professional = await seedProfessional();
    const client = await outsideConnection();
    try {
      await client.query('begin');
      await client.query(
        `select id from user_accounts
         where clinic_id = $1 and role = 'company_admin' order by id for update`,
        [CLINIC_A_ID],
      );
      const pending = link(waiting, professional.id);
      await waitForBlockedRequest(client);
      await client.query(
        'update user_accounts set professional_id = $1 where id = $2',
        [professional.id, winner.id],
      );
      await client.query('commit');

      expect(await pending).toEqual({
        status: 409,
        error: 'Este profissional já tem outra conta ativa.',
      });
      const { userAccounts } = await getRepositories(clinicScope(CLINIC_A_ID));
      expect(
        (await userAccounts.findById(waiting.id))?.professionalId,
      ).toBeNull();
    } finally {
      await client.end();
    }
  });

  it('Dadas várias abas da mesma conta, Quando ligam juntas a profissionais diferentes, Então só uma passa e há um evento só', async () => {
    const admin = await seedAdmin();
    const options = await Promise.all(
      Array.from({ length: 5 }, () => seedProfessional()),
    );

    const results = await Promise.all(
      options.map((option) => link(admin, option.id)),
    );

    expect(results.map((result) => result.status).sort()).toEqual([
      200, 409, 409, 409, 409,
    ]);
    const { auditEvents } = await getRepositories(clinicScope(CLINIC_A_ID));
    const events = (await auditEvents.findAll()).filter(
      (event) => event.resourceId === admin.id,
    );
    expect(events).toHaveLength(1);
  });
});
