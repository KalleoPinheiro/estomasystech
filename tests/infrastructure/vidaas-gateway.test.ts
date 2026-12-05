import { afterEach, describe, expect, it, vi } from 'vitest';
import { CloudSignatureError } from '@/application/ports/cloud-signature-gateway';
import {
  VidaasGateway,
  vidaasConfigFromEnv,
} from '@/infrastructure/signature/vidaas-gateway';

describe('Feature: Gateway Valid/VIDaaS OAuth2 DOC-ICP-17.01 (#958)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('retorna null quando credenciais estão ausentes e normaliza baseUrl padrão', () => {
    delete process.env.VIDAAS_CLIENT_ID;
    delete process.env.VIDAAS_CLIENT_SECRET;
    expect(vidaasConfigFromEnv()).toBeNull();

    process.env.VIDAAS_CLIENT_ID = 'client-1';
    process.env.VIDAAS_CLIENT_SECRET = 'secret-1';
    delete process.env.VIDAAS_BASE_URL;
    expect(vidaasConfigFromEnv()).toEqual({
      clientId: 'client-1',
      clientSecret: 'secret-1',
      baseUrl: 'https://hml-certificado.vidaas.com.br',
    });

    process.env.VIDAAS_BASE_URL = 'https://certificado.vidaas.com.br///';
    expect(vidaasConfigFromEnv()?.baseUrl).toBe(
      'https://certificado.vidaas.com.br',
    );
  });

  it('monta URL OAuth2 + PKCE com scope=single_signature e loginHint opcional', () => {
    const gateway = new VidaasGateway({
      clientId: 'cli',
      clientSecret: 'sec',
      baseUrl: 'https://hml.vidaas.com.br',
    });
    const url = new URL(
      gateway.buildAuthorizeUrl({
        state: 'state-1',
        codeChallenge: 'challenge-1',
        redirectUri: 'https://app.example/callback',
        loginHintCpf: '52998224725',
      }),
    );
    expect(url.origin + url.pathname).toBe(
      'https://hml.vidaas.com.br/v0/oauth/authorize',
    );
    expect(url.searchParams.get('scope')).toBe('single_signature');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('login_hint')).toBe('52998224725');

    const urlNoHint = new URL(
      gateway.buildAuthorizeUrl({
        state: 'state-2',
        codeChallenge: 'challenge-2',
        redirectUri: 'https://app.example/callback',
      }),
    );
    expect(urlNoHint.searchParams.has('login_hint')).toBe(false);
  });

  it('troca authorization_code por accessToken e assina hash SHA-256 em CMS', async () => {
    const cmsBytes = Uint8Array.from([0x30, 0x82, 0x01, 0x02]);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'tok-abc' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            signatures: [
              {
                id: 'rct-1',
                raw_signature: Buffer.from(cmsBytes).toString('base64'),
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const gateway = new VidaasGateway(
      {
        clientId: 'cli',
        clientSecret: 'sec',
        baseUrl: 'https://hml.vidaas.com.br',
      },
      fetcher,
    );

    const { accessToken } = await gateway.exchangeCode({
      code: 'code-1',
      codeVerifier: 'verifier-1',
      redirectUri: 'https://app.example/callback',
    });
    expect(accessToken).toBe('tok-abc');

    const { cmsDer } = await gateway.signHash({
      accessToken,
      hashId: 'rct-1',
      alias: 'Receituario RCT-12345678.pdf',
      sha256Base64: 'AAAA',
    });
    expect(cmsDer).toEqual(cmsBytes);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('falha fechado quando o provedor rejeita, responde payload inválido ou está fora do ar', async () => {
    const unavailable = new VidaasGateway(
      {
        clientId: 'cli',
        clientSecret: 'sec',
        baseUrl: 'https://hml.vidaas.com.br',
      },
      vi.fn().mockRejectedValue(new Error('network down')),
    );
    await expect(
      unavailable.exchangeCode({
        code: 'c',
        codeVerifier: 'v',
        redirectUri: 'https://app.example/cb',
      }),
    ).rejects.toMatchObject({
      name: CloudSignatureError.name,
      code: 'unavailable',
    });

    const rejected = new VidaasGateway(
      {
        clientId: 'cli',
        clientSecret: 'sec',
        baseUrl: 'https://hml.vidaas.com.br',
      },
      vi.fn().mockResolvedValue(new Response('bad', { status: 401 })),
    );
    await expect(
      rejected.signHash({
        accessToken: 'tok',
        hashId: '1',
        alias: 'Receituario RCT-1.pdf',
        sha256Base64: 'AAA',
      }),
    ).rejects.toMatchObject({ code: 'provider_rejected' });

    const invalidJson = new VidaasGateway(
      {
        clientId: 'cli',
        clientSecret: 'sec',
        baseUrl: 'https://hml.vidaas.com.br',
      },
      vi.fn().mockResolvedValue(new Response('{invalid', { status: 200 })),
    );
    await expect(
      invalidJson.exchangeCode({
        code: 'c',
        codeVerifier: 'v',
        redirectUri: 'https://app.example/cb',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });

    const missingFields = new VidaasGateway(
      {
        clientId: 'cli',
        clientSecret: 'sec',
        baseUrl: 'https://hml.vidaas.com.br',
      },
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({}), { status: 200 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ signatures: [] }), { status: 200 }),
        ),
    );
    await expect(
      missingFields.exchangeCode({
        code: 'c',
        codeVerifier: 'v',
        redirectUri: 'https://app.example/cb',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
    await expect(
      missingFields.signHash({
        accessToken: 'tok',
        hashId: '1',
        alias: 'Receituario RCT-1.pdf',
        sha256Base64: 'AAA',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rejeita JSON não-objeto, hashId divergente e assinatura base64 vazia', async () => {
    const makeGateway = (response: Response) =>
      new VidaasGateway(
        {
          clientId: 'cli',
          clientSecret: 'sec',
          baseUrl: 'https://hml-certificado.vidaas.com.br',
        },
        vi.fn().mockResolvedValueOnce(response),
      );

    await expect(
      makeGateway(new Response('null', { status: 200 })).exchangeCode({
        code: 'c',
        codeVerifier: 'v',
        redirectUri: 'https://app.example/cb',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });

    await expect(
      makeGateway(new Response('[]', { status: 200 })).exchangeCode({
        code: 'c',
        codeVerifier: 'v',
        redirectUri: 'https://app.example/cb',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });

    await expect(
      makeGateway(
        new Response(
          JSON.stringify({
            signatures: [{ id: 'outro-hash', raw_signature: 'AQID' }],
          }),
          { status: 200 },
        ),
      ).signHash({
        accessToken: 'tok',
        hashId: 'rct-1',
        alias: 'Receituario RCT-1.pdf',
        sha256Base64: 'AAA',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });

    await expect(
      makeGateway(
        new Response(
          JSON.stringify({
            signatures: [{ id: 'rct-1', raw_signature: '   ' }],
          }),
          { status: 200 },
        ),
      ).signHash({
        accessToken: 'tok',
        hashId: 'rct-1',
        alias: 'Receituario RCT-1.pdf',
        sha256Base64: 'AAA',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rejeita campo signatures não-array no retorno de signHash', async () => {
    const gateway = new VidaasGateway(
      {
        clientId: 'cli',
        clientSecret: 'sec',
        baseUrl: 'https://hml-certificado.vidaas.com.br',
      },
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ signatures: null }), { status: 200 }),
        ),
    );
    await expect(
      gateway.signHash({
        accessToken: 'tok',
        hashId: 'rct-1',
        alias: 'Receituario RCT-1.pdf',
        sha256Base64: 'AAA',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });
});
