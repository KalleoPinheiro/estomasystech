import { sql } from 'drizzle-orm';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { issueConfirmationLink } from '@/domain/access-request/confirmation-link';
import { getRepositories } from '@/infrastructure/container';
import {
  confirmationEmailChannel,
  confirmationsExhausted,
} from '@/infrastructure/email/confirmation-email-channel';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleRateLimitStore } from '@/infrastructure/persistence/drizzle/drizzle-rate-limit-store';
import { systemScope } from '@/lib/auth/tenant-scope';
import { logger } from '@/lib/observability/logger';
import { previewAccessRequest } from '@/lib/server/access-request-intake';
import { stubProviderFetch } from '../support/email-channel';
import { jsonRequest } from '../support/request';

process.env.ESTOMASYSTECH_DB_DRIVER ??= 'pglite';
process.env.APP_URL = 'https://app.estomasystech.test';

const CONTACT = { phone: '11988887777' };
const CPFS = ['52998224725', '11144477735'];
const person = (email: string) => ({
  fullName: 'Maria Fictícia',
  email,
  corenState: 'SP',
  corenNumber: '123456',
});
const CONFIG = {
  apiKey: 'x',
  address: 'avisos@plataforma.test',
  dailyLimit: 1,
  clinicDailyLimit: 1,
};

let ip = 0;
const freshIp = () => {
  ip += 1;
  return `10.8.0.${ip}`;
};
const headers = (from: string) => ({ 'x-forwarded-for': from, cookie: '' });

const submit = async (email: string, from = freshIp()) => {
  const { POST } = await import('@/app/api/auth/access-request/route');
  return POST(
    jsonRequest(
      '/api/auth/access-request',
      'POST',
      person(email),
      headers(from),
    ),
  );
};
const confirm = async (token: string, cpf: string) => {
  const { POST } = await import('@/app/api/auth/access-request/confirm/route');
  return POST(
    jsonRequest(
      '/api/auth/access-request/confirm',
      'POST',
      { token, cpf, ...CONTACT },
      headers(freshIp()),
    ),
  );
};

describe('Feature: limites do pedido de acesso (DEV-274)', () => {
  let provider: Mock;
  const repo = async () =>
    (await getRepositories(systemScope())).accessRequests;
  const pendingLink = async (email: string) => {
    const now = new Date();
    const { request, secret } = issueConfirmationLink(
      AccessRequest.create(person(email), now),
      now,
    );
    await (await repo()).replacePending(request);
    return secret;
  };
  const fillQueue = async (total: number) => {
    await (await getDb()).execute(
      sql`INSERT INTO access_requests (id, full_name, email, email_hash, registry, status, cpf, phone, created_at, confirmed_at)
          SELECT 'fila-' || n, 'Pessoa Fictícia', 'x', 'fila-' || n, 'COREN-SP 1', 'confirmed', 'x', 'x', now(), now()
          FROM generate_series(1, ${total}::int) AS n`,
    );
  };
  const useTotal = async (used: number) => {
    const day = new Date().toISOString().slice(0, 10);
    await (await getDb()).execute(
      sql`INSERT INTO rate_limit_windows (key, count, reset_at) VALUES (${`access-request-total:${day}:all`}, ${used}, now() + interval '1 day')`,
    );
  };

  beforeEach(async () => {
    const db = await getDb();
    await db.execute(sql`DELETE FROM access_requests`);
    await db.execute(
      sql`DELETE FROM rate_limit_windows WHERE key LIKE 'access-request%'`,
    );
    vi.stubEnv('SHARED_EMAIL_API_KEY', 're_chave_falsa');
    vi.stubEnv('SHARED_EMAIL_ADDRESS', 'avisos@plataforma.test');
    vi.stubEnv('ACCESS_REQUEST_CONTACT_EMAIL', 'dados@plataforma.test');
    provider = stubProviderFetch();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('Dada a mesma rede com 3 pedidos no dia, Quando pedir o 4º, Então 429', async () => {
    const from = freshIp();
    const statuses: number[] = [];
    for (const name of ['a', 'b', 'c', 'd']) {
      statuses.push((await submit(`${name}@exemplo.test`, from)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it('Dadas as confirmações do dia esgotadas, Quando pedir com e-mail novo ou já na fila, Então diz igual para tentar amanhã, sem dado pessoal no log', async () => {
    await confirm(await pendingLink('ja@exemplo.test'), CPFS[0]);
    await useTotal(10);
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    const from = freshIp();
    const fresh = await (await submit('nova@exemplo.test', from)).json();
    const known = await (await submit('ja@exemplo.test', from)).json();

    expect(fresh.data).toEqual({
      received: false,
      notice: expect.stringMatching(/amanhã/),
    });
    expect(known).toEqual(fresh);
    expect(provider).not.toHaveBeenCalled();
    expect(warn.mock.calls).toEqual([
      ['Pedido de acesso: teto de confirmações do dia atingido'],
      ['Pedido de acesso: teto de confirmações do dia atingido'],
    ]);
  });

  it('Dadas 9 confirmações no dia, Quando ler o teto, Então ainda há vaga e a leitura não a gasta', async () => {
    await useTotal(9);
    expect(await confirmationsExhausted()).toBe(false);
    expect(await confirmationsExhausted()).toBe(false);
  });

  it('Dado o contador fora do ar, Quando ler o teto, Então registra e segue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(DrizzleRateLimitStore.prototype, 'hit').mockRejectedValue(
      new Error('banco fora'),
    );
    expect(await confirmationsExhausted()).toBe(false);
  });

  it('Dado o teto atingido entre a resposta e o envio, Quando reservar, Então recusa e devolve a vaga do endereço', async () => {
    await useTotal(10);
    const channel = confirmationEmailChannel(CONFIG);
    expect(await channel.reserve('maria@exemplo.test')).toBeNull();
    await (await getDb()).execute(
      sql`DELETE FROM rate_limit_windows WHERE key LIKE 'access-request-total%'`,
    );
    expect(await channel.reserve('maria@exemplo.test')).not.toBeNull();
  });

  it('Dado um destinatário fora do formato, Quando reservar, Então recusa antes de contar', async () => {
    await expect(
      confirmationEmailChannel(CONFIG).reserve('texto<maria@exemplo.test>'),
    ).rejects.toThrow('fora do formato');
  });

  it('Dado o e-mail fora do formato, Quando pedir, Então 400 e nada sai', async () => {
    const response = await submit('texto<maria@exemplo.test>');
    expect(response.status).toBe(400);
    expect(provider).not.toHaveBeenCalled();
  });

  it('Dado o e-mail de confirmação, Então traz só o aviso da página de pedidos', async () => {
    await submit('maria@exemplo.test');
    await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
    const { text } = JSON.parse(String(provider.mock.calls[0][1].body));
    expect(text).toMatch(/\/pedir-acesso#privacidade$/);
    expect(text).not.toContain('Aviso de privacidade:');
  });

  it('Dada a fila cheia, Quando pedir ou confirmar um link já enviado, Então avisa, não passa de 30 e o link segue valendo', async () => {
    const secret = await pendingLink('maria@exemplo.test');
    await fillQueue(30);

    const asked = await (await submit('outra@exemplo.test')).json();
    expect(asked.data.notice).toMatch(/está cheia/);

    const response = await confirm(secret, CPFS[0]);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/está cheia/);
    expect(await (await repo()).countConfirmed()).toBe(30);
    expect(await previewAccessRequest(secret)).not.toBeNull();
  });

  it('Dado um CPF com pedido à espera, Quando confirmar outro com o mesmo CPF, Então a resposta é a mesma e fica só o primeiro', async () => {
    const [first, repeated, other] = await Promise.all(
      ['a', 'b', 'c'].map((name) => pendingLink(`${name}@exemplo.test`)),
    );
    const answers = [
      await confirm(first, CPFS[0]),
      await confirm(repeated, CPFS[0]),
      await confirm(other, CPFS[1]),
    ];
    const bodies = await Promise.all(answers.map((a) => a.json()));
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
    expect(bodies[1]).toEqual(bodies[0]);

    const visible = await (await repo()).findVisible();
    expect(visible.map(({ email }) => email)).toEqual([
      'a@exemplo.test',
      'c@exemplo.test',
    ]);
    expect(await previewAccessRequest(repeated)).toBeNull();
  });
});
