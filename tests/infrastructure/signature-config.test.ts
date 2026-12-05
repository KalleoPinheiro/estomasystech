import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { VidaasGateway } from '@/infrastructure/signature/vidaas-gateway';
import {
  createTestIcpIdentity,
  type TestIcpIdentity,
} from '../support/fake-icp-cms';

/**
 * Chave do recurso de assinatura ICP-Brasil (#958, ADR-119): ligado só com
 * VIDaaS, `VIDAAS_BASE_URL` explícita, `APP_URL` e âncoras ICP-Brasil válidas.
 */

let identity: TestIcpIdentity;
let other: TestIcpIdentity;

const configure = (anchors: string) => {
  vi.stubEnv('VIDAAS_CLIENT_ID', 'cliente');
  vi.stubEnv('VIDAAS_CLIENT_SECRET', 'segredo');
  vi.stubEnv('VIDAAS_BASE_URL', 'https://hml.vidaas.test/');
  vi.stubEnv('APP_URL', 'https://app.test/');
  vi.stubEnv('ICP_BRASIL_TRUST_ANCHORS', anchors);
};

beforeAll(() => {
  identity = createTestIcpIdentity({ cn: 'RAIZ' });
  other = createTestIcpIdentity({ cn: 'OUTRA' });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

const load = () => import('@/infrastructure/signature/signature-config');

describe('Feature: liga e desliga a assinatura ICP-Brasil pelo ambiente (#958)', () => {
  it('Dado tudo configurado (PEM em texto), Quando monta, Então usa o VIDaaS e o retorno no APP_URL', async () => {
    configure(`${identity.caPem}\n${other.caPem}`);
    const { prescriptionSigningConfigFromEnv, SIGNATURE_CALLBACK_PATH } =
      await load();

    const config = prescriptionSigningConfigFromEnv();

    expect(config?.gateway).toBeInstanceOf(VidaasGateway);
    expect(config?.trustedCaPems).toHaveLength(2);
    expect(config?.redirectUri).toBe(
      `https://app.test${SIGNATURE_CALLBACK_PATH}`,
    );
  });

  it('Dado as âncoras em Base64 numa linha, Quando lê, Então decodifica o pacote PEM', async () => {
    const { parseTrustAnchors } = await load();

    const pems = parseTrustAnchors(
      Buffer.from(identity.caPem).toString('base64'),
    );

    expect(pems).toEqual([identity.caPem.trim()]);
    expect(parseTrustAnchors(undefined)).toEqual([]);
    expect(parseTrustAnchors('   ')).toEqual([]);
    expect(parseTrustAnchors(Buffer.from('lixo').toString('base64'))).toEqual(
      [],
    );
    expect(
      parseTrustAnchors(
        '-----BEGIN CERTIFICATE-----\nnao-e-certificado\n-----END CERTIFICATE-----',
      ),
    ).toEqual([]);
  });

  it('Dado o pacote truncado no último certificado, Quando lê, Então recusa o pacote inteiro', async () => {
    const { parseTrustAnchors } = await load();
    const truncated = `${identity.caPem}\n-----BEGIN CERTIFICATE-----\nMIIB`;

    expect(parseTrustAnchors(truncated)).toEqual([]);
    expect(
      parseTrustAnchors(Buffer.from(truncated).toString('base64')),
    ).toEqual([]);
  });

  it('Dado faltando base URL, credencial, APP_URL ou âncora, Quando monta, Então o recurso fica desligado e avisa uma vez', async () => {
    const { prescriptionSigningConfigFromEnv } = await load();
    // Mesmo módulo que a config carregou depois do `resetModules`.
    const { logger } = await import('@/lib/observability/logger');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});

    configure(identity.caPem);
    vi.stubEnv('VIDAAS_BASE_URL', '');
    expect(prescriptionSigningConfigFromEnv()).toBeNull();

    configure(identity.caPem);
    vi.stubEnv('VIDAAS_CLIENT_SECRET', '');
    expect(prescriptionSigningConfigFromEnv()).toBeNull();

    configure(identity.caPem);
    vi.stubEnv('APP_URL', '');
    expect(prescriptionSigningConfigFromEnv()).toBeNull();

    configure('');
    expect(prescriptionSigningConfigFromEnv()).toBeNull();
    expect(prescriptionSigningConfigFromEnv()).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
