import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AccessRequest,
  accessRequestCutoffs,
} from '@/domain/access-request/access-request';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleAccessRequestRepository } from '@/infrastructure/persistence/drizzle/drizzle-access-request-repository';
import { reencryptClinicalData } from '@/infrastructure/persistence/drizzle/reencrypt-clinical-data';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { findStaleCipherColumns } from '@/infrastructure/persistence/drizzle/stale-cipher-columns';
import { DataCipher } from '@/lib/data-cipher';
import { isUniqueViolation } from '@/lib/db-errors';
import { createPgliteFromTemplate } from '../support/pglite-template';

const OLD_KEY = 'a'.repeat(64);
const NEW_KEY = 'b'.repeat(64);
const cipher = new DataCipher({ current: OLD_KEY });
const NOW = new Date('2027-01-31T12:00:00Z');
const daysAgo = (days: number, ms = 0) =>
  new Date(NOW.getTime() - days * 86_400_000 + ms);

const pending = (email: string, at = NOW) =>
  AccessRequest.create(
    {
      fullName: 'Maria Fictícia',
      email,
      corenState: 'SP',
      corenNumber: '123456',
    },
    at,
  );
const confirmed = (email: string, at = NOW) =>
  pending(email, at).confirm({ cpf: '52998224725', phone: '11988887777' }, at);

describe('Feature: pedidos de acesso no banco (DEV-274)', () => {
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

  it('Dado um pedido confirmado, Quando gravar, Então o banco só tem e-mail, CPF e telefone cifrados e a leitura devolve o original', async () => {
    const request = confirmed('maria@exemplo.test');
    await repo.create(request);

    const raw = JSON.stringify(await db.select().from(schema.accessRequests));
    for (const clear of ['maria@', '52998224725', '988887777']) {
      expect(raw).not.toContain(clear);
    }
    expect((await repo.findById(request.id))?.toState()).toEqual(
      request.toState(),
    );
    expect(await repo.findById('x')).toBeNull();
  });

  it('Dado pedido aberto, Quando o mesmo e-mail pedir de novo, Então o banco recusa; decidido, aceita', async () => {
    const first = confirmed('maria@exemplo.test');
    await repo.create(first);

    const failure = await repo
      .create(pending('MARIA@exemplo.test'))
      .catch((error: unknown) => error);
    expect(isUniqueViolation(failure, 'uq_access_requests_open_email')).toBe(
      true,
    );

    await repo.saveTransition(first.refuse({ by: 'd', at: NOW }), 'confirmed');
    await repo.create(pending('maria@exemplo.test'));
    expect(await db.select().from(schema.accessRequests)).toHaveLength(2);
  });

  it('Dadas duas decisões, Quando a segunda gravar, Então só a primeira vale', async () => {
    const request = confirmed('maria@exemplo.test');
    await repo.create(request);
    const note = 'registro inativo';

    expect(
      await repo.saveTransition(
        request.refuse({ by: 'd', at: NOW, note }),
        'confirmed',
      ),
    ).toBe(true);
    expect(
      await repo.saveTransition(
        request.refuse({ by: 'outro', at: NOW }),
        'confirmed',
      ),
    ).toBe(false);
    const saved = (await repo.findById(request.id))?.toState();
    expect(saved).toMatchObject({
      status: 'refused',
      decidedBy: 'd',
      refusalNote: note,
      cpf: null,
      phone: null,
    });
  });

  it('Dados pedidos em vários estados, Quando listar, Então omite o não confirmado, o mais antigo primeiro, e conta só os à espera', async () => {
    const newer = confirmed('b@exemplo.test');
    const older = confirmed('a@exemplo.test', daysAgo(1));
    const refused = confirmed('c@exemplo.test', daysAgo(2));
    for (const r of [newer, older, refused, pending('d@exemplo.test')]) {
      await repo.create(r);
    }
    await repo.saveTransition(
      refused.refuse({ by: 'd', at: NOW }),
      'confirmed',
    );

    expect((await repo.findVisible()).map((r) => r.id)).toEqual([
      refused.id,
      older.id,
      newer.id,
    ]);
    expect(await repo.countConfirmed()).toBe(2);
  });

  it('Dados os prazos, Quando apagar os vencidos, Então sai só o que passou do corte', async () => {
    const decidedAt = async (email: string, at: Date) => {
      const request = confirmed(email, daysAgo(60));
      await repo.create(request);
      await repo.saveTransition(request.refuse({ by: 'd', at }), 'confirmed');
      return request.id;
    };
    const keep = [
      pending('p7@exemplo.test', daysAgo(7)),
      confirmed('c30@exemplo.test', daysAgo(30)),
    ];
    for (const r of [
      ...keep,
      pending('p8@exemplo.test', daysAgo(7, -1)),
      confirmed('c31@exemplo.test', daysAgo(30, -1)),
    ]) {
      await repo.create(r);
    }
    const keptDecision = await decidedAt('d30@exemplo.test', daysAgo(30));
    await decidedAt('d31@exemplo.test', daysAgo(30, -1));

    expect(await repo.deleteExpired(accessRequestCutoffs(NOW))).toBe(3);
    const left = await db
      .select({ id: schema.accessRequests.id })
      .from(schema.accessRequests);
    expect(left.map((r) => r.id).sort()).toEqual(
      [...keep.map((r) => r.id), keptDecision].sort(),
    );
  });

  it('Dada a troca da chave de dados, Quando recifrar, Então o pedido abre só com a chave nova', async () => {
    const request = confirmed('maria@exemplo.test');
    await repo.create(request);
    const rotating = new DataCipher({ current: NEW_KEY, previous: [OLD_KEY] });

    await reencryptClinicalData(db as unknown as AppDb, rotating);

    expect(
      await findStaleCipherColumns(
        db as unknown as AppDb,
        rotating.currentKeyId,
      ),
    ).toEqual([]);
    const onlyNew = new DrizzleAccessRequestRepository(
      db as unknown as AppDb,
      () => new DataCipher({ current: NEW_KEY }),
    );
    expect((await onlyNew.findById(request.id))?.toState()).toEqual(
      request.toState(),
    );
  });

  it('Dado o estado gravado, Quando CPF ou telefone sobrarem fora da espera, Então o banco recusa', async () => {
    const request = confirmed('maria@exemplo.test');
    await repo.create(request);

    await expect(
      db.update(schema.accessRequests).set({ status: 'approved' }),
    ).rejects.toThrow();
  });
});
