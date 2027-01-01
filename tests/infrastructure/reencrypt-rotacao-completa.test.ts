import { sql } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import { ClinicChannel } from '@/domain/clinic/clinic-channel';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleClinicChannelRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinic-channel-repository';
import { DrizzleGoogleAccountRepository } from '@/infrastructure/persistence/drizzle/drizzle-google-account-repository';
import { DrizzleMfaRepository } from '@/infrastructure/persistence/drizzle/drizzle-mfa-repository';
import { reencryptClinicalData } from '@/infrastructure/persistence/drizzle/reencrypt-clinical-data';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { findStaleCipherColumns } from '@/infrastructure/persistence/drizzle/stale-cipher-columns';
import { encryptSecret } from '@/lib/auth/crypto';
import { DataCipher } from '@/lib/data-cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const OLD_KEY = 'chave-antiga-de-dados-000000000000000001';
const NEW_KEY = 'chave-nova-de-dados-0000000000000000002';
const AUTH = 'auth-secret-anterior-ao-195';
const CLINIC = 'legacy-clinic';
const NOW = new Date('2027-01-01T12:00:00Z');

/** Segredos sintéticos: só o formato importa. */
const TOTP = 'JBSWY3DPEHPK3PXP';
const API_KEY = 're_chave-sintetica-de-teste';
const REFRESH = 'refresh-token-sintetico';

const before = new DataCipher({ current: OLD_KEY });
const rotating = new DataCipher({
  current: NEW_KEY,
  previous: [OLD_KEY],
  legacyAuthSecret: AUTH,
});
/** O app depois do passo 5 do runbook: a chave anterior saiu. */
const after = new DataCipher({ current: NEW_KEY });

describe('Feature: rotação da chave de dados cobre todo dado cifrado (DEV-261, ADR-006)', () => {
  let db: PgliteDatabase<typeof schema>;
  let appDb: AppDb;

  const channels = (cipher: DataCipher) =>
    new DrizzleClinicChannelRepository(appDb, CLINIC, cipher);
  const google = () => new DrizzleGoogleAccountRepository(appDb, CLINIC);

  beforeEach(async () => {
    db = drizzle(await createPgliteFromTemplate(), { schema });
    appDb = db as unknown as AppDb;
    await db.insert(schema.userAccounts).values({
      id: 'conta-1',
      clinicId: CLINIC,
      email: 'conta@example.test',
      emailHash: 'hash-sintetico',
      passwordHash: 'scrypt$1$salt$hash',
      role: 'company_admin',
      createdAt: NOW,
    });
    await db.insert(schema.userMfa).values({
      accountId: 'conta-1',
      totpSecret: before.encrypt(TOTP),
      enrolledAt: NOW,
      lastUsedStep: 1,
    });
    await channels(before).save(
      ClinicChannel.restore({
        id: 'canal-1',
        clinicId: CLINIC,
        channel: 'email',
        provider: 'resend',
        sender: 'clinica@example.test',
        apiKey: API_KEY,
        lastStatus: null,
        lastStatusAt: null,
        lastError: null,
        updatedAt: NOW,
        updatedBy: 'conta-1',
      }),
    );
    await google().save({
      email: 'agenda@example.test',
      encryptedRefreshToken: before.encrypt(REFRESH),
      connectedAt: NOW,
    });
  });

  it('segundo fator, canal de e-mail e Google Agenda abrem só com a chave nova', async () => {
    const counts = await reencryptClinicalData(appDb, rotating);

    expect(counts).toMatchObject({
      user_mfa: 1,
      clinic_channels: 1,
      google_accounts: 1,
    });
    const factor = await new DrizzleMfaRepository(appDb, after).findFactor(
      'conta-1',
    );
    expect(factor?.secret).toBe(TOTP);
    expect((await channels(after).find('email'))?.apiKey).toBe(API_KEY);
    const account = await google().findMostRecent();
    expect(after.decrypt(account?.encryptedRefreshToken ?? '')).toBe(REFRESH);
  });

  it('a conferência aponta tabela, coluna e contagem antes da recifra e nada depois', async () => {
    expect(await findStaleCipherColumns(appDb, rotating.currentKeyId)).toEqual([
      { table: 'clinic_channels', column: 'encrypted_secret', count: 1 },
      { table: 'google_accounts', column: 'encrypted_refresh_token', count: 1 },
      { table: 'user_mfa', column: 'totp_secret', count: 1 },
    ]);

    await reencryptClinicalData(appDb, rotating);

    expect(await findStaleCipherColumns(appDb, rotating.currentKeyId)).toEqual(
      [],
    );
  });

  it('acusa coluna fora da lista da recifra, com chave anterior ou no formato legado', async () => {
    await db.execute(
      sql`create table coluna_esquecida (id text primary key, "Segredo Novo" varchar, numero integer)`,
    );
    for (const [id, value] of [
      ['anterior', before.encrypt('x')],
      ['legado', encryptSecret('y', AUTH)],
      ['atual', rotating.encrypt('z')],
      ['claro', 'texto em claro com v1. no meio'],
      ['nulo', null],
    ]) {
      await db.execute(
        sql`insert into coluna_esquecida values (${id}, ${value}, 1)`,
      );
    }
    await reencryptClinicalData(appDb, rotating);

    expect(await findStaleCipherColumns(appDb, rotating.currentKeyId)).toEqual([
      { table: 'coluna_esquecida', column: 'Segredo Novo', count: 2 },
    ]);
  });

  it('recusa conferir com papel sujeito ao RLS, que veria zero linhas', async () => {
    await db.execute(sql`set role estomasystech_app`);

    await expect(
      findStaleCipherColumns(appDb, rotating.currentKeyId),
    ).rejects.toThrow('DATABASE_SYSTEM_URL');
  });
});
