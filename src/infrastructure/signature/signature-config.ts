import { X509Certificate } from 'node:crypto';
import type { CloudSignatureGateway } from '@/application/ports/cloud-signature-gateway';
import { logger } from '@/lib/observability/logger';
import { VidaasGateway, vidaasConfigFromEnv } from './vidaas-gateway';

/**
 * Liga a assinatura ICP-Brasil do receituário (#958, ADR-119) só com tudo
 * configurado: credenciais do VIDaaS, `VIDAAS_BASE_URL` explícita (o host de
 * homologação ainda não foi confirmado pela Valid, então não há padrão que
 * ligue o recurso sozinho), `APP_URL` para o retorno do OAuth2 e as âncoras de
 * confiança ICP-Brasil. Faltou qualquer uma: recurso desligado (falha fechado).
 */

export const SIGNATURE_CALLBACK_PATH =
  '/api/care-plans/assinatura-icp/callback';

const PEM_CERTIFICATE =
  /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;

export interface PrescriptionSigningConfig {
  gateway: CloudSignatureGateway;
  /** ACs raiz ICP-Brasil (PEM) em que a cadeia da signatária precisa terminar. */
  trustedCaPems: string[];
  /** URL de retorno registrada no VIDaaS. */
  redirectUri: string;
}

/**
 * `ICP_BRASIL_TRUST_ANCHORS`: o pacote PEM das ACs raiz, em texto ou em Base64
 * (uma linha, como o Coolify e a Vercel guardam). Certificado ilegível
 * invalida o pacote inteiro: melhor desligado do que confiando pela metade.
 */
export function parseTrustAnchors(raw: string | undefined): string[] {
  const value = raw?.trim();
  if (!value) return [];
  const text = value.includes('-----BEGIN')
    ? value
    : Buffer.from(value, 'base64').toString('utf8');
  const pems = text.match(PEM_CERTIFICATE) ?? [];
  // Bloco aberto sem fim (pacote truncado) também invalida tudo.
  const opened = text.match(/-----BEGIN CERTIFICATE-----/g)?.length ?? 0;
  if (opened !== pems.length) return [];
  try {
    for (const pem of pems) new X509Certificate(pem);
  } catch {
    return [];
  }
  return pems;
}

let warnedAnchors = false;

export function prescriptionSigningConfigFromEnv(): PrescriptionSigningConfig | null {
  const appUrl = process.env.APP_URL?.trim();
  const vidaas = vidaasConfigFromEnv();
  if (!process.env.VIDAAS_BASE_URL?.trim() || !vidaas || !appUrl) return null;
  const trustedCaPems = parseTrustAnchors(process.env.ICP_BRASIL_TRUST_ANCHORS);
  if (trustedCaPems.length === 0) {
    if (warnedAnchors) return null;
    warnedAnchors = true;
    logger.warn(
      '[config] ICP_BRASIL_TRUST_ANCHORS ausente ou inválida: assinatura ICP-Brasil desligada.',
    );
    return null;
  }
  return {
    gateway: new VidaasGateway(vidaas),
    trustedCaPems,
    redirectUri: `${appUrl.replace(/\/+$/, '')}${SIGNATURE_CALLBACK_PATH}`,
  };
}
