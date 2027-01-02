import { beforeAll, describe, expect, it } from 'vitest';
import { POST as createPatient } from '@/app/api/patients/route';
import { POST as searchPatients } from '@/app/api/patients/search/route';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { jsonRequest } from '../support/request';
import { adminCookieHeader } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const ADMIN = adminCookieHeader(CLINIC_A_ID);

const search = async (body: unknown) =>
  (
    await searchPatients(
      jsonRequest('/api/patients/search', 'POST', body, ADMIN),
    )
  ).json();

describe('Feature: busca paginada de paciente com o termo no corpo (DEV-269)', () => {
  beforeAll(async () => {
    await ensureTestClinics();
    for (const [i, name] of ['Ana', 'Bia', 'Caio'].entries()) {
      const created = await createPatient(
        jsonRequest(
          '/api/patients',
          'POST',
          {
            fullName: `${name} Pagina Corpo`,
            email: `pagina-corpo-${i}@example.com`,
            phone: `1198765430${i}`,
          },
          ADMIN,
        ),
      );
      expect(created.ok).toBe(true);
    }
  });

  it('Dadas mais pessoas que a página, Quando segue o cursor, Então vê todas, uma vez, e o cursor acaba', async () => {
    const first = await search({ search: 'Pagina Corpo', limit: 2 });
    expect(first.meta.nextCursor).toBeTruthy();
    const second = await search({
      search: 'Pagina Corpo',
      limit: 2,
      cursor: first.meta.nextCursor,
    });

    expect(
      [...first.data, ...second.data].map(
        (p: { fullName: string }) => p.fullName,
      ),
    ).toEqual(['Ana Pagina Corpo', 'Bia Pagina Corpo', 'Caio Pagina Corpo']);
    expect(second.meta.nextCursor).toBeNull();
  });
});
