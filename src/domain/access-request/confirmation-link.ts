import { randomBytes } from 'node:crypto';
import { hashAuthTokenSecret } from '../auth/auth-token';
import type { AccessRequest } from './access-request';

export const CONFIRMATION_TTL_HOURS = 48;
const SECRET_BYTES = 32;

/**
 * Link de uso único que prova a posse do e-mail. O segredo só existe no link;
 * o pedido guarda o hash. Fora de `access-request.ts` porque a tela importa
 * aquele módulo, e `node:crypto` não vai para o navegador.
 */
export function issueConfirmationLink(
  request: AccessRequest,
  now: Date,
): { request: AccessRequest; secret: string } {
  const secret = randomBytes(SECRET_BYTES).toString('base64url');
  return {
    secret,
    request: request.withConfirmation({
      hash: hashConfirmationSecret(secret),
      expiresAt: new Date(
        now.getTime() + CONFIRMATION_TTL_HOURS * 60 * 60 * 1000,
      ),
    }),
  };
}

export const hashConfirmationSecret = hashAuthTokenSecret;
