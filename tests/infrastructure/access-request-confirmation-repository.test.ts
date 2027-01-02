import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { issueConfirmationLink } from '@/domain/access-request/confirmation-link';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleAccessRequestRepository } from '@/infrastructure/persistence/drizzle/drizzle-access-request-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { DataCipher } from '@/lib/data-cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

const NOW = new Date('2027-01-31T12:00:00Z');
const cipher = new DataCipher({ current: 'a'.repeat(64) });
const issue = (email: string) =>
  issueConfirmationLink(
    AccessRequest.create(
      {
        fullName: 'Maria Fictícia',
        email,
        corenState: 'SP',
        corenNumber: '123456',
      },
      NOW,
    ),
    NOW,
  ).request;
const hashOf = (request: AccessRequest) =>
  request.toState().confirmation?.hash as string;
const CONTACT = { cpf: '52998224725', phone: '11988887777' };

describe('Feature: link de confirmação no banco (DEV-274)', () => {
  let db: PgliteDatabase<typeof schema>;
  let repo: DrizzleAccessRequestRepository;

  beforeAll(async () => {
    db = drizzle(await createPgliteFromTemplate(), { schema });
    repo = new DrizzleAccessRequestRepository(
      db as unknown as AppDb,
      () => cipher,
    );
  });
  beforeEach(async () => {
    await db.delete(schema.accessRequests);
  });

  it('Dado um pedido sem confirmar, Quando chegar outro do mesmo e-mail, Então toma o lugar dele e só o link novo vale', async () => {
    const [old, next, other] = ['a@x.test', 'a@x.test', 'b@x.test'].map(issue);
    expect(await repo.replacePending(old)).toBe(true);
    expect(await repo.replacePending(other)).toBe(true);
    expect(await repo.replacePending(next)).toBe(true);

    expect(await repo.findPendingByConfirmation(hashOf(old), NOW)).toBeNull();
    expect(
      (await repo.findPendingByConfirmation(hashOf(next), NOW))?.toState(),
    ).toEqual(next.toState());
    expect((await repo.findPendingByConfirmation(hashOf(other), NOW))?.id).toBe(
      other.id,
    );
  });

  it('Dado um pedido confirmado, Quando chegar outro do mesmo e-mail, Então não grava e mantém o confirmado', async () => {
    const first = issue('a@x.test');
    await repo.replacePending(first);
    await repo.saveTransition(first.confirm(CONTACT, NOW), 'pending');

    expect(await repo.replacePending(issue('a@x.test'))).toBe(false);
    expect((await repo.findVisible()).map(({ id }) => id)).toEqual([first.id]);
    expect(await db.select().from(schema.accessRequests)).toHaveLength(1);
    expect(await repo.findPendingByConfirmation(hashOf(first), NOW)).toBeNull();
  });

  it('Dado o prazo de 48 horas, Quando buscar no limite, Então vale até antes dele', async () => {
    const request = issue('a@x.test');
    await repo.replacePending(request);
    const limit = Date.parse('2027-02-02T12:00:00Z');
    const at = (ms: number) =>
      repo.findPendingByConfirmation(hashOf(request), new Date(ms));
    expect((await at(limit - 1))?.id).toBe(request.id);
    expect(await at(limit)).toBeNull();
  });
});
