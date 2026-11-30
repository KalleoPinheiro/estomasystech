import { beforeAll, describe, expect, it } from 'vitest';
import { getRepositories } from '@/infrastructure/container';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

interface Envelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}

const as = (
  role: 'company_admin' | 'atendente' | 'profissional',
  clinicId: string = CLINIC_A_ID,
) => cookieHeaderFor(role, `${role}-timbre@a.test`, clinicId);

const route = () =>
  import('@/app/api/settings/clinic-identity/letterhead/route');
const put = async (body: unknown, headers: Record<string, string>) =>
  (await route()).PUT(
    jsonRequest(
      '/api/settings/clinic-identity/letterhead',
      'PUT',
      body,
      headers,
    ),
  );
const envelope = async <T>(r: Response) => (await r.json()) as Envelope<T>;

beforeAll(ensureTestClinics);

describe('Feature: Timbre dos documentos pela API (#965)', () => {
  it('Dado o Admin, Quando salvar cor e rodapé, Então grava, responde a escolha e audita', async () => {
    const response = await put(
      { color: '#1F6F8B', footer: 'Tel. (11) 0000-0000' },
      as('company_admin'),
    );

    expect(response.status).toBe(200);
    expect(
      (await envelope<{ letterhead: unknown }>(response)).data.letterhead,
    ).toEqual({ color: '#1f6f8b', footer: 'Tel. (11) 0000-0000' });
    const { clinics, auditEvents } = await getRepositories(
      clinicScope(CLINIC_A_ID),
    );
    expect((await clinics.findById(CLINIC_A_ID))?.letterhead).toEqual({
      color: '#1f6f8b',
      footer: 'Tel. (11) 0000-0000',
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const events = await auditEvents.findAll({
      resourceType: 'clinic-letterhead',
    });
    expect(events.map((e) => e.detail)).toContain(
      'cor #1f6f8b, rodapé preenchido',
    );
  });

  it('Dado o Admin, Quando limpar o timbre, Então grava sem cor e sem rodapé', async () => {
    const response = await put({ color: '', footer: '' }, as('company_admin'));

    expect(response.status).toBe(200);
    const { clinics, auditEvents } = await getRepositories(
      clinicScope(CLINIC_A_ID),
    );
    expect((await clinics.findById(CLINIC_A_ID))?.letterhead).toEqual({
      color: null,
      footer: null,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const events = await auditEvents.findAll({
      resourceType: 'clinic-letterhead',
    });
    expect(events.map((e) => e.detail)).toContain('cor nenhuma, rodapé vazio');
  });

  it('Dada cor fora do formato, Quando salvar, Então 400', async () => {
    const response = await put({ color: 'azul' }, as('company_admin'));
    expect(response.status).toBe(400);
  });

  it.each([['atendente' as const], ['profissional' as const]])(
    'Dado %s, Quando tentar trocar o timbre, Então 403',
    async (role) => {
      const response = await put({ color: '#000000' }, as(role));
      expect(response.status).toBe(403);
    },
  );
});
