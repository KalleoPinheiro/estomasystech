import { count, sql } from 'drizzle-orm';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import { getRepositories } from '@/infrastructure/container';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { accessRequests as table } from '@/infrastructure/persistence/drizzle/schema';
import { systemScope } from '@/lib/auth/tenant-scope';
import {
  isIntakeQueueFull,
  previewAccessRequest,
} from '@/lib/server/access-request-intake';
import { stubProviderFetch } from '../support/email-channel';
import { jsonRequest } from '../support/request';

process.env.ESTOMASYSTECH_DB_DRIVER ??= 'pglite';
process.env.APP_URL = 'https://app.estomasystech.test';

const BODY = {
  fullName: 'Maria Fictícia',
  email: 'maria@exemplo.test',
  corenState: 'SP',
  corenNumber: '123456',
  website: '',
};
const CONTACT = { cpf: '52998224725', phone: '11988887777' };

let ip = 0;
const freshIp = () => {
  ip += 1;
  return `10.9.${Math.floor(ip / 250)}.${ip % 250}`;
};

const submit = async (body: unknown, from = freshIp()) => {
  const { POST } = await import('@/app/api/auth/access-request/route');
  return POST(
    jsonRequest('/api/auth/access-request', 'POST', body, {
      'x-forwarded-for': from,
      cookie: '',
    }),
  );
};
const confirm = async (body: unknown, from = freshIp()) => {
  const { POST } = await import('@/app/api/auth/access-request/confirm/route');
  return POST(
    jsonRequest('/api/auth/access-request/confirm', 'POST', body, {
      'x-forwarded-for': from,
      cookie: '',
    }),
  );
};

describe('Feature: pedido de acesso sem login (DEV-274)', () => {
  let provider: Mock;
  const mails = () =>
    provider.mock.calls.map(([, init]) =>
      JSON.parse(String((init as RequestInit).body)),
    );
  const sentCount = (total: number) =>
    vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(total));
  const secretOf = (index: number): string =>
    /token=([\w-]+)/.exec(mails()[index].text)?.[1] ?? '';
  const rows = async () => {
    const [row] = await (await getDb()).select({ total: count() }).from(table);
    return row.total;
  };
  /** Deixa a tarefa depois da resposta terminar quando nada deve acontecer. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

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

  it.each(['SHARED_EMAIL_API_KEY', 'ACCESS_REQUEST_CONTACT_EMAIL', 'APP_URL'])(
    'Dado %s ausente, Quando pedir ou confirmar, Então a página não existe',
    async (name) => {
      vi.stubEnv(name, '');
      expect((await submit(BODY)).status).toBe(404);
      expect((await confirm({ token: 'x', ...CONTACT })).status).toBe(404);
      expect(await rows()).toBe(0);
    },
  );

  it('Dado o caminho inteiro, Quando pedir, abrir o link e confirmar, Então o pedido chega ao operador e o link não serve de novo', async () => {
    const response = await submit(BODY);
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ received: true });
    await sentCount(1);
    expect(mails()[0]).toMatchObject({
      from: '"EstomaSysTech" <avisos@plataforma.test>',
      to: ['maria@exemplo.test'],
    });
    expect(JSON.stringify(mails()[0])).not.toContain('Fictícia');
    const token = secretOf(0);

    const { accessRequests } = await getRepositories(systemScope());
    expect(await previewAccessRequest(token)).toEqual({
      fullName: 'Maria Fictícia',
      registry: 'COREN-SP 123456',
    });
    expect(await accessRequests.findVisible()).toEqual([]);

    expect((await confirm({ token, ...CONTACT, cpf: '123' })).status).toBe(400);
    expect((await confirm({ token, ...CONTACT })).status).toBe(200);
    const [visible] = await accessRequests.findVisible();
    expect(visible.confirmedContact()).toEqual({
      cpf: '52998224725',
      phone: '+5511988887777',
    });

    const again = await confirm({ token, ...CONTACT });
    expect(again.status).toBe(400);
    expect((await again.json()).error).toMatch(/não vale mais/);
    expect(await previewAccessRequest(token)).toBeNull();
  });

  it('Dado o mesmo e-mail, Quando pedir de novo no mesmo dia, Então a resposta é igual, sem segundo e-mail, e o primeiro link vale', async () => {
    const first = await (await submit(BODY)).json();
    await sentCount(1);
    const second = await (
      await submit({ ...BODY, email: ' MARIA@exemplo.test ' })
    ).json();
    await settle();

    expect(second).toEqual(first);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(await previewAccessRequest(secretOf(0))).not.toBeNull();
  });

  it('Dado um pedido à espera de decisão, Quando pedir de novo outro dia, Então a resposta é igual e nada sai', async () => {
    const first = await (await submit(BODY)).json();
    await sentCount(1);
    await confirm({ token: secretOf(0), ...CONTACT });
    await (await getDb()).execute(
      sql`DELETE FROM rate_limit_windows WHERE key LIKE 'access-request%'`,
    );

    expect(await (await submit(BODY)).json()).toEqual(first);
    await settle();
    expect(provider).toHaveBeenCalledTimes(1);
    expect(await rows()).toBe(1);
  });

  it('Dada a falha do provedor, Quando pedir de novo, Então a vaga voltou e o link novo substitui o anterior', async () => {
    provider = stubProviderFetch(500);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await submit(BODY)).status).toBe(200);
    await sentCount(1);
    const lost = secretOf(0);
    await settle();

    provider = stubProviderFetch();
    await submit(BODY);
    await sentCount(1);
    expect(await rows()).toBe(1);
    expect(await previewAccessRequest(lost)).toBeNull();
    expect(await previewAccessRequest(secretOf(0))).not.toBeNull();
  });

  it('Dado o campo escondido preenchido, Quando pedir, Então responde igual e descarta', async () => {
    const response = await submit({ ...BODY, website: 'http://robo.test' });
    expect((await response.json()).data).toEqual({ received: true });
    await settle();
    expect(await rows()).toBe(0);
    expect(provider).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...BODY, corenState: 'XX' }, 'Escolha o estado do COREN'],
    [{ ...BODY, corenNumber: 'abc' }, /Número do COREN inválido/],
    [{ ...BODY, fullName: ' ' }, 'Informe o nome completo'],
    [null, /Dados inválidos/],
  ])(
    'Dado o pedido com erro de preenchimento, Quando enviar, Então explica o que corrigir',
    async (body, message) => {
      const response = await submit(body);
      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(message);
    },
  );

  it('Dada a mesma rede, Quando passar de 5 por minuto, Então 429 no pedido e na confirmação', async () => {
    const from = freshIp();
    const wrong = { ...BODY, corenState: 'XX' };
    for (let i = 0; i < 5; i += 1) {
      expect((await submit(wrong, from)).status).toBe(400);
      expect((await confirm({ token: 'x', ...CONTACT }, from)).status).toBe(
        400,
      );
    }
    expect((await submit(BODY, from)).status).toBe(429);
    expect((await confirm({ token: 'x', ...CONTACT }, from)).status).toBe(429);
  });

  it('Dada a mesma rede com 10 pedidos no dia, Quando pedir o 11º, Então 429 e nada grava', async () => {
    const from = freshIp();
    const db = await getDb();
    await db.execute(
      sql`INSERT INTO rate_limit_windows (key, count, reset_at) VALUES (${`access-request-day:${from}`}, 10, now() + interval '1 hour')`,
    );
    const response = await submit(BODY, from);
    expect(response.status).toBe(429);
    expect((await response.json()).error).toMatch(/amanhã/);
    expect(await rows()).toBe(0);
  });

  it('Dado o teto de 10 confirmações no dia, Quando chegar outro e-mail, Então não sai, e a vaga do endereço volta', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const db = await getDb();
    await db.execute(
      sql`INSERT INTO rate_limit_windows (key, count, reset_at) VALUES (${`access-request-total:${day}:all`}, 10, now() + interval '1 day')`,
    );
    expect((await submit(BODY)).status).toBe(200);
    await settle();
    expect(provider).not.toHaveBeenCalled();
    expect(await rows()).toBe(0);

    await db.execute(
      sql`DELETE FROM rate_limit_windows WHERE key LIKE 'access-request-total%'`,
    );
    await submit(BODY);
    await sentCount(1);
  });

  it('Dada a falha ao devolver a vaga, Quando o teto recusa, Então só registra', async () => {
    const { confirmationEmailChannel } = await import(
      '@/infrastructure/email/confirmation-email-channel'
    );
    const { DrizzleRateLimitStore } = await import(
      '@/infrastructure/persistence/drizzle/drizzle-rate-limit-store'
    );
    const slot = await confirmationEmailChannel({
      apiKey: 'x',
      address: 'avisos@plataforma.test',
      dailyLimit: 1,
      clinicDailyLimit: 1,
    }).reserve('outra@exemplo.test');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(DrizzleRateLimitStore.prototype, 'hit').mockRejectedValue(
      new Error('banco fora'),
    );
    await expect(slot?.release()).resolves.toBeUndefined();
  });

  it('Dada a fila vazia, Então não está cheia', async () => {
    expect(await isIntakeQueueFull()).toBe(false);
  });

  it('Dado o log, Quando o envio falha, Então não leva nome, e-mail nem COREN', async () => {
    provider = stubProviderFetch(500);
    const lines: string[] = [];
    const keep = (...args: unknown[]) => lines.push(args.map(String).join(' '));
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation(keep);
    }
    const write = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk) => lines.push(String(chunk)) > 0);
    const writeErr = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation((chunk) => lines.push(String(chunk)) > 0);
    await submit(BODY);
    await sentCount(1);
    await settle();
    write.mockRestore();
    writeErr.mockRestore();

    const output = lines.join('\n');
    expect(output).toContain('falha ao enviar a confirmação');
    expect(output).not.toMatch(/maria@|Fictícia|123456/);
  });
});
