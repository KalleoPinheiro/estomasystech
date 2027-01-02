import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessRequest } from '@/domain/access-request/access-request';
import { getRepositories } from '@/infrastructure/container';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { systemScope } from '@/lib/auth/tenant-scope';
import * as log from '@/lib/log-error';
import { logger } from '@/lib/observability/logger';
import {
  type AccessRequestIntake,
  confirmAccessRequest,
  intakeNotice,
  isIntakeQueueFull,
  openIntake,
  previewAccessRequest,
  submitAccessRequest,
} from '@/lib/server/access-request-intake';
import { stubProviderFetch } from '../../support/email-channel';

process.env.ESTOMASYSTECH_DB_DRIVER ??= 'pglite';

const CONTACT = { cpf: '52998224725', phone: '11988887777' };
const draft = (email: string) =>
  AccessRequest.create(
    {
      fullName: 'Maria Fictícia',
      email,
      corenState: 'SP',
      corenNumber: '123456',
    },
    new Date(),
  );

describe('Feature: entrada pública do pedido de acesso no servidor (DEV-274)', () => {
  const run = async (query: ReturnType<typeof sql>) =>
    (await getDb()).execute(query);

  beforeEach(async () => {
    await run(sql`DELETE FROM access_requests`);
    await run(
      sql`DELETE FROM rate_limit_windows WHERE key LIKE 'access-request%'`,
    );
    vi.stubEnv('APP_URL', 'https://app.estomasystech.test');
    vi.stubEnv('SHARED_EMAIL_API_KEY', 're_chave_falsa');
    vi.stubEnv('SHARED_EMAIL_ADDRESS', 'avisos@plataforma.test');
    vi.stubEnv('ACCESS_REQUEST_CONTACT_EMAIL', ' dados@plataforma.test ');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Envia o pedido e devolve o segredo que foi no e-mail. */
  const askFor = async (email: string): Promise<string> => {
    const provider = stubProviderFetch();
    await submitAccessRequest(
      openIntake() as AccessRequestIntake,
      draft(email),
    );
    const { text } = JSON.parse(String(provider.mock.calls[0][1].body));
    return /token=([\w-]+)/.exec(text)?.[1] ?? '';
  };

  it('Dada a configuração completa, Quando abrir, Então traz contato, endereço e canal', () => {
    expect(openIntake()).toMatchObject({
      contact: 'dados@plataforma.test',
      appUrl: 'https://app.estomasystech.test',
      email: { address: 'avisos@plataforma.test' },
    });
  });

  it.each(['APP_URL', 'SHARED_EMAIL_API_KEY', 'ACCESS_REQUEST_CONTACT_EMAIL'])(
    'Dada %s ausente, Quando abrir, Então fica fechada',
    (name) => {
      vi.stubEnv(name, undefined);
      expect(openIntake()).toBeNull();
    },
  );

  it('Dada vaga, Quando consultar, Então não há aviso', async () => {
    expect(await isIntakeQueueFull()).toBe(false);
    expect(await intakeNotice()).toBeNull();
  });

  it('Dadas as confirmações do dia esgotadas, Quando consultar, Então pede para tentar amanhã', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await run(
      sql`INSERT INTO rate_limit_windows (key, count, reset_at) VALUES (${`access-request-total:${day}:all`}, 10, now() + interval '1 day')`,
    );
    expect(await intakeNotice()).toMatch(/confirmações de hoje.*amanhã/);
  });

  it('Dada a fila com 30, Quando consultar, Então diz que está cheia', async () => {
    await run(
      sql`INSERT INTO access_requests (id, full_name, email, email_hash, registry, status, cpf, phone, created_at, confirmed_at)
          SELECT 'fila-' || n, 'Pessoa Fictícia', 'x', 'fila-' || n, 'COREN-SP 1', 'confirmed', 'x', 'x', now(), now()
          FROM generate_series(1, 30) AS n`,
    );
    expect(await isIntakeQueueFull()).toBe(true);
    expect(await intakeNotice()).toMatch(/lista de pedidos está cheia/);
  });

  it('Dado o link, Quando conferir e confirmar, Então mostra de quem é e confirma uma vez, sem registro de repetido', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
    const secret = await askFor('maria@exemplo.test');
    expect(await previewAccessRequest(secret)).toEqual({
      fullName: 'Maria Fictícia',
      registry: 'COREN-SP 123456',
    });

    await confirmAccessRequest(secret, CONTACT);
    expect(await previewAccessRequest(secret)).toBeNull();
    expect(info).not.toHaveBeenCalled();
  });

  it('Dado o mesmo CPF, Quando confirmar outro pedido, Então fica o primeiro e o registro não leva dado pessoal', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
    await confirmAccessRequest(await askFor('a@exemplo.test'), CONTACT);
    await confirmAccessRequest(await askFor('b@exemplo.test'), CONTACT);

    const { accessRequests } = await getRepositories(systemScope());
    expect(await accessRequests.countConfirmed()).toBe(1);
    expect(info.mock.calls).toEqual([
      ['Pedido de acesso: repetido, fica o que já esperava'],
    ]);
  });

  it('Dada a falha do provedor, Quando enviar, Então só registra', async () => {
    const logError = vi.spyOn(log, 'logError').mockImplementation(() => {});
    stubProviderFetch(500);
    await submitAccessRequest(
      openIntake() as AccessRequestIntake,
      draft('maria@exemplo.test'),
    );
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      'Pedido de acesso: falha ao enviar a confirmação',
      expect.any(Error),
    );
  });
});
