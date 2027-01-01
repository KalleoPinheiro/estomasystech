import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserAccount } from '@/domain/auth/user-account';
import type { UserRole } from '@/domain/auth/user-role';
import {
  AUDIT_ACTOR_IDS_JOB,
  convertAuditActorIds,
} from '@/infrastructure/persistence/drizzle/audit-actor-ids';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleUserAccountRepository } from '@/infrastructure/persistence/drizzle/drizzle-foundation-repositories';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { BlindIndex } from '@/lib/blind-index';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const A = 'legacy-clinic';
const B = 'conversao-clinica-b';
const WHEN = new Date('2026-11-20T12:00:00Z');
const BLIND = new BlindIndex({
  current: 'pepper-de-teste-do-indice-cego-0000000001',
});

describe('Feature: conversão do e-mail para id da conta nos eventos antigos (DEV-262, ADR-112)', () => {
  let db: PgliteDatabase<typeof schema>;
  let appDb: AppDb;
  let accounts: DrizzleUserAccountRepository;

  const addAccount = async (
    email: string,
    clinicId: string | null,
    role: UserRole = 'atendente',
  ): Promise<string> => {
    const account = UserAccount.create({
      email,
      passwordHash: 'scrypt$1$salt$hash',
      role,
      clinicId,
    });
    await accounts.save(account);
    return account.id;
  };

  const addEvent = (
    id: string,
    values: Partial<typeof schema.auditEvents.$inferInsert>,
  ) =>
    db.insert(schema.auditEvents).values({
      id,
      clinicId: A,
      actorRole: 'atendente',
      actorId: 'ana@clinica.test',
      action: 'read',
      resourceType: 'anamnesis',
      resourceId: 'paciente-1',
      patientId: 'paciente-1',
      detail: 'detalhe',
      occurredAt: WHEN,
      ...values,
    });

  const events = async () =>
    new Map((await db.select().from(schema.auditEvents)).map((e) => [e.id, e]));

  const run = (apply: boolean) =>
    convertAuditActorIds(appDb, TEST_CIPHER, { apply });

  beforeEach(async () => {
    db = drizzle(await createPgliteFromTemplate(), { schema });
    appDb = db as unknown as AppDb;
    await db.insert(schema.clinics).values({
      id: B,
      name: 'Clínica B',
      createdBy: 'teste',
      createdAt: WHEN,
    });
    accounts = new DrizzleUserAccountRepository(
      appDb,
      null,
      TEST_CIPHER,
      BLIND,
    );
  });

  it('troca só o identificador do ator e mantém o resto do evento', async () => {
    const ana = await addAccount('ana@clinica.test', A);
    await addEvent('e1', { actorId: ' Ana@Clinica.test ' });
    const before = (await events()).get('e1');

    expect(await run(true)).toEqual({ convertible: 1, unmatched: 0 });

    expect((await events()).get('e1')).toEqual({ ...before, actorId: ana });
  });

  it('sem confirmar só conta: nada muda e nada entra na trilha', async () => {
    await addAccount('ana@clinica.test', A);
    await addEvent('e1', {});

    expect(await run(false)).toEqual({ convertible: 1, unmatched: 0 });

    const after = await events();
    expect(after.size).toBe(1);
    expect(after.get('e1')?.actorId).toBe('ana@clinica.test');
  });

  it('o mesmo e-mail em duas clínicas vira a conta da clínica de cada evento', async () => {
    const inA = await addAccount('ana@clinica.test', A);
    const inB = await addAccount('ana@clinica.test', B);
    await addEvent('a', {});
    await addEvent('b', { clinicId: B });
    await addEvent('plataforma', { clinicId: null, actorRole: 'anonymous' });

    expect(await run(true)).toEqual({ convertible: 2, unmatched: 1 });

    const after = await events();
    expect(after.get('a')?.actorId).toBe(inA);
    expect(after.get('b')?.actorId).toBe(inB);
    expect(after.get('plataforma')?.actorId).toBe('ana@clinica.test');
  });

  it('super_admin numa clínica vira a conta de sistema; evento de plataforma aceita a única conta do e-mail', async () => {
    const owner = await addAccount('dono@sistema.test', null, 'super_admin');
    const ana = await addAccount('ana@clinica.test', A);
    await addEvent('na-clinica', {
      actorRole: 'super_admin',
      actorId: 'dono@sistema.test',
    });
    await addEvent('plataforma', { clinicId: null, actorRole: 'anonymous' });

    expect(await run(true)).toEqual({ convertible: 2, unmatched: 0 });

    const after = await events();
    expect(after.get('na-clinica')?.actorId).toBe(owner);
    expect(after.get('plataforma')).toMatchObject({
      actorId: ana,
      actorRole: 'anonymous',
    });
  });

  it('converte o recurso só dos eventos de sessão', async () => {
    const ana = await addAccount('ana@clinica.test', A);
    await addEvent('logout', {
      resourceType: 'session',
      resourceId: 'ana@clinica.test',
    });
    await addEvent('outro', {
      actorId: ana,
      resourceType: 'outro-tipo',
      resourceId: 'ana@clinica.test',
    });

    expect(await run(true)).toEqual({ convertible: 2, unmatched: 0 });

    const after = await events();
    expect(after.get('logout')).toMatchObject({
      actorId: ana,
      resourceId: ana,
    });
    expect(after.get('outro')?.resourceId).toBe('ana@clinica.test');
  });

  it('e-mail sem conta, e de conta de outra clínica, fica como está e é contado', async () => {
    await addAccount('ana@clinica.test', B);
    await addEvent('outra-clinica', {});
    await addEvent('sumiu', { actorId: 'antigo@clinica.test' });

    expect(await run(true)).toEqual({ convertible: 0, unmatched: 2 });

    const after = await events();
    expect(after.size).toBe(2);
    expect(after.get('outra-clinica')?.actorId).toBe('ana@clinica.test');
    expect(after.get('sumiu')?.actorId).toBe('antigo@clinica.test');
  });

  it('a conversão entra na trilha sem e-mail, e rodar de novo não faz nada', async () => {
    await addAccount('ana@clinica.test', A);
    await addEvent('e1', {});
    await addEvent('e2', { actorId: 'antigo@clinica.test' });

    await run(true);
    const first = [...(await events()).values()];
    expect(
      first.filter((e) => e.actorId === AUDIT_ACTOR_IDS_JOB),
    ).toMatchObject([
      {
        clinicId: null,
        actorRole: 'system',
        action: 'update',
        resourceType: 'audit-trail',
        detail: 'convertidos=1;sem_conta=1',
      },
    ]);

    expect(await run(true)).toEqual({ convertible: 0, unmatched: 1 });
    expect([...(await events()).values()]).toEqual(first);
  });
});
