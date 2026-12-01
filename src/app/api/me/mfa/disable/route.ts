import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { disableOwnMfa } from '@/application/auth/disable-own-mfa';
import { fail, handleRequest } from '@/lib/api-response';
import { recordAuditNow } from '@/lib/audit';
import { requireOwnAccount, withRenewedSession } from '@/lib/auth/own-account';
import { SharedRateLimiter } from '@/lib/auth/rate-limit';
import { forgetSessionStatus } from '@/lib/auth/staff-revocation';

/** Por conta: senha e código são adivinháveis por quem roubou uma sessão. */
const RATE_LIMIT = new SharedRateLimiter('own-account-mfa-disable', 5, 60_000);

const bodySchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    code: z.string().trim().min(1).max(40),
  })
  .strict();

/**
 * Desliga o segundo fator de quem está logado (#1090, ADR-118): pede a senha
 * atual e um código do autenticador ou de recuperação. A ação é auditada antes
 * de mudar (`mfa_disabled_self`), derruba as outras sessões e renova o cookie
 * desta. Senha ou código errado → `400` com mensagem única; sem fator → `409`.
 */
export async function POST(request: NextRequest) {
  const own = await requireOwnAccount(request);
  if (!own.ok) return own.response;
  if (!(await RATE_LIMIT.allow(own.account.id))) {
    return fail('Muitas tentativas, aguarde um minuto', 429);
  }

  let sessionVersion: number | null = null;
  const response = await handleRequest(async () => {
    const body = bodySchema.parse(await request.json().catch(() => null));
    const { account, session, services } = own;
    sessionVersion = await disableOwnMfa(
      {
        userAccounts: services.userAccounts,
        mfa: services.mfa,
        nowMs: Date.now(),
      },
      account,
      body,
      () =>
        recordAuditNow(services.auditEvents, session, {
          action: 'update',
          resourceType: 'account',
          resourceId: account.id,
          detail: 'mfa_disabled_self',
        }),
    );
    forgetSessionStatus(account.email, account.clinicId);
    return { mfaDisabled: true };
  });
  return sessionVersion === null
    ? response
    : withRenewedSession(response, own.authSecret, own.account, sessionVersion);
}
