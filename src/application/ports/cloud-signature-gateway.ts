import type { PscProvider } from '@/domain/clinical/prescription-signature';

/**
 * Porta de aplicação para Prestador de Serviço de Confiança (PSC) ICP-Brasil
 * em nuvem (#958, ADR-119). Implementações concretas (ex.: Valid/VIDaaS) ficam
 * em `src/infrastructure/signature/`.
 */

export interface CloudAuthorizeInput {
  state: string;
  codeChallenge: string;
  redirectUri: string;
  /** CPF sem máscara (opcional como dica de login no PSC). */
  loginHintCpf?: string;
}

export interface CloudExchangeCodeInput {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}

export interface CloudSignHashInput {
  accessToken: string;
  hashId: string;
  /** Descrição visível no app móvel do PSC; nunca deve conter dado clínico. */
  alias: string;
  /** Digest SHA-256 em Base64 padrão. */
  sha256Base64: string;
}

export class CloudSignatureError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'not_configured'
      | 'provider_rejected'
      | 'invalid_response'
      | 'unavailable',
  ) {
    super(message);
    this.name = 'CloudSignatureError';
  }
}

export interface CloudSignatureGateway {
  readonly provider: PscProvider;
  buildAuthorizeUrl(input: CloudAuthorizeInput): string;
  exchangeCode(input: CloudExchangeCodeInput): Promise<{ accessToken: string }>;
  signHash(input: CloudSignHashInput): Promise<{ cmsDer: Uint8Array }>;
}
