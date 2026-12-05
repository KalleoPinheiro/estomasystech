import type {
  CloudAuthorizeInput,
  CloudExchangeCodeInput,
  CloudSignatureGateway,
  CloudSignHashInput,
} from '@/application/ports/cloud-signature-gateway';
import { buildFakeCmsSignedData, type TestIcpIdentity } from './fake-icp-cms';

/**
 * PSC falso para o fluxo de assinatura do receituário (#958): devolve um CMS
 * real, assinado pela identidade de teste, sobre o hash que recebeu. Guarda o
 * que foi pedido para o teste conferir que só o hash saiu do servidor.
 */
export class FakeSignatureGateway implements CloudSignatureGateway {
  readonly provider = 'vidaas' as const;
  readonly authorizeCalls: CloudAuthorizeInput[] = [];
  readonly exchangeCalls: CloudExchangeCodeInput[] = [];
  readonly signCalls: CloudSignHashInput[] = [];
  /** Roda dentro do `signHash`, antes de devolver (ex.: simular corrida). */
  beforeSign: (() => Promise<void>) | null = null;

  constructor(private readonly identity: TestIcpIdentity) {}

  buildAuthorizeUrl(input: CloudAuthorizeInput): string {
    this.authorizeCalls.push(input);
    const url = new URL('https://psc.test/v0/oauth/authorize');
    url.searchParams.set('state', input.state);
    url.searchParams.set('code_challenge', input.codeChallenge);
    return url.toString();
  }

  async exchangeCode(
    input: CloudExchangeCodeInput,
  ): Promise<{ accessToken: string }> {
    this.exchangeCalls.push(input);
    return { accessToken: 'token-de-teste' };
  }

  async signHash(input: CloudSignHashInput): Promise<{ cmsDer: Uint8Array }> {
    this.signCalls.push(input);
    await this.beforeSign?.();
    return {
      cmsDer: buildFakeCmsSignedData({
        digest: new Uint8Array(Buffer.from(input.sha256Base64, 'base64')),
        signerCert: this.identity.signerCert,
        signerPrivateKey: this.identity.signerPrivateKey,
        extraCerts: [this.identity.caCert],
      }),
    };
  }
}
