import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import { ensureClinic } from '../support/clinics';
import { validCnpj } from '../support/cnpj';
import {
  clearEmailChannels,
  providerCalls,
  saveEmailChannel,
  stubProviderFetch,
} from '../support/email-channel';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';
process.env.APP_URL = 'https://app.estomasystech.test';

const SUPER_ADMIN = cookieHeaderFor(
  'super_admin',
  'dono@estomasystech.app',
  null,
);
const CLINIC = 'canal-compartilhado';

const call = async (
  handler: (request: never, context: never) => Promise<Response>,
  url: string,
  headers: Record<string, string>,
  method = 'GET',
  body?: unknown,
  id?: string,
) => {
  const response = await handler(
    jsonRequest(url, method, body, headers) as never,
    { params: Promise.resolve({ id }) } as never,
  );
  return (await response.json()).data;
};

const turnOn = () => {
  vi.stubEnv('SHARED_EMAIL_API_KEY', 're_compartilhada');
  vi.stubEnv('SHARED_EMAIL_ADDRESS', 'avisos@envio.estomasystech.test');
};

const createClinic = async (adminEmail: string, base: string) => {
  const { POST } = await import('@/app/api/platform/clinics/route');
  return call(POST, '/api/platform/clinics', SUPER_ADMIN, 'POST', {
    name: 'Clínica Convidada',
    cnpj: validCnpj(base),
    contactPhone: '11 3333-4444',
    contactEmail: 'contato@convidada.test',
    adminEmail,
  });
};

const emailStatusOf = async (id: string) => {
  const list = await import('@/app/api/platform/clinics/route');
  const detail = await import('@/app/api/platform/clinics/[id]/route');
  const rows = (await call(list.GET, '/api/platform/clinics', SUPER_ADMIN)) as {
    id: string;
    emailChannel: object;
  }[];
  const one = await call(
    detail.GET as never,
    `/api/platform/clinics/${id}`,
    SUPER_ADMIN,
    'GET',
    undefined,
    id,
  );
  return [rows.find((row) => row.id === id)?.emailChannel, one.emailChannel];
};

/** ADR-125: o que as rotas dizem e fazem com o canal compartilhado ligado. */
describe('Feature: canal compartilhado nas rotas', () => {
  let fetchMock: Mock;

  beforeEach(async () => {
    await ensureClinic(CLINIC);
    await clearEmailChannels();
    fetchMock = stubProviderFetch();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('Dado o canal ligado, Quando cria a clínica, Então o convite sai por e-mail e o link não volta', async () => {
    turnOn();

    const { admin } = await createClinic('ana@convidada.test', '991112220001');

    expect(admin).toMatchObject({ delivered: true, inviteUrl: null });
    const [sent] = providerCalls(fetchMock);
    expect(sent).toMatchObject({
      auth: 'Bearer re_compartilhada',
      to: 'ana@convidada.test',
    });
    expect(sent.text).toContain('/definir-senha?token=');
  });

  it('Dada recusa do provedor, Quando cria a clínica, Então o link volta', async () => {
    turnOn();
    stubProviderFetch(500);

    const { admin } = await createClinic('bia@convidada.test', '992223330001');

    expect(admin.delivered).toBe(false);
    expect(admin.inviteUrl).toContain('/definir-senha?token=');
  });

  it('Quando lê o canal da clínica, Então `shared` só vem com o canal ligado', async () => {
    const { GET } = await import('@/app/api/settings/email-channel/route');
    const admin = cookieHeaderFor('company_admin', 'admin@x.test', CLINIC);
    const read = () => call(GET, '/api/settings/email-channel', admin);

    expect(await read()).toEqual({ channel: null });
    turnOn();
    expect(await read()).toEqual({ channel: null, shared: true });
  });

  it('Quando a plataforma lê a clínica, Então marca o compartilhado só sem canal próprio', async () => {
    turnOn();
    for (const status of await emailStatusOf(CLINIC)) {
      expect(status).toMatchObject({ configured: false, shared: true });
    }

    await saveEmailChannel(CLINIC, 're_propria');
    for (const status of await emailStatusOf(CLINIC)) {
      expect(status).toMatchObject({ configured: true });
      expect(status).not.toHaveProperty('shared');
    }
  });

  it('Quando lê os primeiros passos, Então o e-mail conta como pronto com o compartilhado', async () => {
    const { readFirstSteps } = await import('@/lib/server/data/first-steps');
    const session = {
      subject: 'admin@x.test',
      role: 'company_admin',
      clinicId: CLINIC,
    } as never;

    expect((await readFirstSteps(session)).email).toBe(false);
    turnOn();
    expect((await readFirstSteps(session)).email).toBe(true);
  });
});
