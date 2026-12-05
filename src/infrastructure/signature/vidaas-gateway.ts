import {
  type CloudAuthorizeInput,
  type CloudExchangeCodeInput,
  CloudSignatureError,
  type CloudSignatureGateway,
  type CloudSignHashInput,
} from '@/application/ports/cloud-signature-gateway';

/**
 * Adaptador Valid/VIDaaS (DOC-ICP-17.01, OAuth2 + PKCE `scope=single_signature`)
 * para assinatura remota por hash SHA-256 usando certificado ICP-Brasil A3 em nuvem
 * (inclui o certificado gratuito do COFEN) (#958, ADR-119).
 */

const DEFAULT_VIDAAS_BASE_URL = 'https://hml-certificado.vidaas.com.br';
const SHA256_OID = '2.16.840.1.101.3.4.2.1';

export interface VidaasConfig {
  clientId: string;
  clientSecret: string;
  baseUrl: string;
}

export type FetchLike = typeof fetch;

/** Lê configuração do VIDaaS do ambiente; ausente = `null` (falha fechado). */
export function vidaasConfigFromEnv(): VidaasConfig | null {
  const clientId = process.env.VIDAAS_CLIENT_ID?.trim();
  const clientSecret = process.env.VIDAAS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const rawBase =
    process.env.VIDAAS_BASE_URL?.trim() || DEFAULT_VIDAAS_BASE_URL;
  return {
    clientId,
    clientSecret,
    baseUrl: rawBase.replace(/\/+$/, ''),
  };
}

export class VidaasGateway implements CloudSignatureGateway {
  readonly provider = 'vidaas' as const;

  constructor(
    private readonly config: VidaasConfig,
    private readonly fetcher: FetchLike = fetch,
  ) {}

  buildAuthorizeUrl(input: CloudAuthorizeInput): string {
    const url = new URL(`${this.config.baseUrl}/v0/oauth/authorize`);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('redirect_uri', input.redirectUri);
    url.searchParams.set('scope', 'single_signature');
    url.searchParams.set('state', input.state);
    url.searchParams.set('code_challenge', input.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    if (input.loginHintCpf) {
      url.searchParams.set('login_hint', input.loginHintCpf);
    }
    return url.toString();
  }

  async exchangeCode(
    input: CloudExchangeCodeInput,
  ): Promise<{ accessToken: string }> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
    });
    const data = await this.postJson<{ access_token?: unknown }>(
      `${this.config.baseUrl}/v0/oauth/token`,
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      },
      'Falha ao obter token de assinatura do VIDaaS',
    );
    if (typeof data.access_token !== 'string' || !data.access_token) {
      throw new CloudSignatureError(
        'Resposta do VIDaaS sem access_token válido',
        'invalid_response',
      );
    }
    return { accessToken: data.access_token };
  }

  async signHash(input: CloudSignHashInput): Promise<{ cmsDer: Uint8Array }> {
    const payload = {
      hashes: [
        {
          id: input.hashId,
          alias: input.alias,
          hash: input.sha256Base64,
          hash_algorithm: SHA256_OID,
          signature_format: 'CMS',
        },
      ],
    };
    const data = await this.postJson<{
      signatures?: Array<{ id?: unknown; raw_signature?: unknown }>;
    }>(
      `${this.config.baseUrl}/v0/oauth/signature`,
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${input.accessToken}`,
        },
        body: JSON.stringify(payload),
      },
      'Falha ao assinar hash no VIDaaS',
    );

    const match = Array.isArray(data.signatures)
      ? data.signatures.find((entry) => entry?.id === input.hashId)
      : undefined;
    const raw = match?.raw_signature;
    if (typeof raw !== 'string') {
      throw new CloudSignatureError(
        'Resposta de assinatura do VIDaaS sem conteúdo CMS para o hash solicitado',
        'invalid_response',
      );
    }
    const cmsDer = new Uint8Array(Buffer.from(raw, 'base64'));
    if (cmsDer.length === 0) {
      throw new CloudSignatureError(
        'Assinatura CMS retornada pelo VIDaaS está vazia',
        'invalid_response',
      );
    }
    return { cmsDer };
  }

  private async postJson<T extends Record<string, unknown>>(
    url: string,
    init: { headers: Record<string, string>; body: string },
    errorPrefix: string,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(url, { method: 'POST', ...init });
    } catch {
      throw new CloudSignatureError(
        `${errorPrefix}: provedor indisponível`,
        'unavailable',
      );
    }
    if (!response.ok) {
      throw new CloudSignatureError(
        `${errorPrefix} (HTTP ${response.status})`,
        'provider_rejected',
      );
    }
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new CloudSignatureError(
        `${errorPrefix}: JSON inválido`,
        'invalid_response',
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new CloudSignatureError(
        `${errorPrefix}: corpo inesperado`,
        'invalid_response',
      );
    }
    return parsed as T;
  }
}
