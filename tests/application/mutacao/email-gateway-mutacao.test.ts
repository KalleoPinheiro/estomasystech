import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type EmailGateway,
  LazyEmailGateway,
  NullEmailGateway,
} from '@/application/ports/email-gateway';
import { logger } from '@/lib/observability/logger';

const LINK = 'https://app.test/definir-senha?token=abc-123';
const message = {
  to: 'ana@clinica.test',
  subject: 'Convite',
  text: `Use o link abaixo.\n\n${LINK}\n\nVale 24 h.`,
};

const channel = (enabled = true) => ({
  isEnabled: vi.fn(async () => enabled),
  send: vi.fn(async () => undefined),
});

/** Regras do canal desligado e do canal lido só no primeiro uso. */
describe('Feature: canal de e-mail desligado', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('Quando pergunta se está ligado, Então diz que não', async () => {
    expect(await new NullEmailGateway().isEnabled()).toBe(false);
  });

  it('Dado fora de produção, Quando envia, Então loga só o link de senha', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);

    await new NullEmailGateway().send(message);

    expect(info).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('Convite'),
      { link: LINK },
    );
  });

  it('Dado produção, Quando envia, Então o link não vai para o log', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);

    await new NullEmailGateway().send(message);

    expect(info).toHaveBeenCalledExactlyOnceWith(
      expect.not.stringContaining('token='),
      undefined,
    );
  });
});

describe('Feature: canal de e-mail lido no primeiro uso', () => {
  it('Quando usa várias vezes, Então lê o canal uma vez e repassa a ele', async () => {
    const real = channel();
    const load = vi.fn(async (): Promise<EmailGateway> => real);
    const gateway = new LazyEmailGateway(load);
    expect(load).not.toHaveBeenCalled();

    expect(await gateway.isEnabled()).toBe(true);
    await gateway.send(message);

    expect(real.send).toHaveBeenCalledExactlyOnceWith(message);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('Dada falha ao ler o canal, Quando tenta de novo, Então lê outra vez', async () => {
    const load = vi
      .fn<() => Promise<EmailGateway>>()
      .mockRejectedValueOnce(new Error('banco fora'))
      .mockResolvedValueOnce(channel(false));
    const gateway = new LazyEmailGateway(load);

    await expect(gateway.isEnabled()).rejects.toThrow('banco fora');
    expect(await gateway.isEnabled()).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
