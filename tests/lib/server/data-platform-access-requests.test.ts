import { describe, expect, it } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { systemScope } from '@/lib/auth/tenant-scope';
import {
  countAccessRequests,
  listAccessRequests,
} from '@/lib/server/data/platform';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const SESSION = {
  role: 'super_admin',
  subject: 'dono@teste.invalid',
  clinicId: null,
} as Session;
const NOW = new Date('2027-01-10T12:00:00Z');

describe('Feature: leitura dos pedidos de acesso no servidor (DEV-274)', () => {
  it('Dados dois confirmados e um recusado, Quando ler, Então lista os três e conta os que esperam', async () => {
    const { accessRequests } = await getRepositories(systemScope());
    for (const name of ['ana', 'bia', 'eva']) {
      const request = AccessRequest.create(
        {
          fullName: `${name} Fictícia`,
          email: `${name}@exemplo.test`,
          corenState: 'SP',
          corenNumber: '123456',
        },
        NOW,
      ).confirm({ cpf: '52998224725', phone: '11988887777' }, NOW);
      await accessRequests.create(
        name === 'eva' ? request.refuse({ by: 'd', at: NOW }) : request,
      );
    }

    const list = await listAccessRequests(SESSION);

    expect(list.map((r) => `${r.email} ${r.status}`).sort()).toEqual([
      'ana@exemplo.test confirmed',
      'bia@exemplo.test confirmed',
      'eva@exemplo.test refused',
    ]);
    expect(await countAccessRequests(SESSION)).toBe(2);
  });
});
