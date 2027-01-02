import { after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { AccessRequest } from '@/domain/access-request/access-request';
import { describeFailure, fail, ok } from '@/lib/api-response';
import { clientIp } from '@/lib/auth/client-ip';
import { SharedRateLimiter } from '@/lib/auth/rate-limit';
import {
  intakeNotice,
  openIntake,
  submitAccessRequest,
} from '@/lib/server/access-request-intake';

const MINUTE_LIMIT = new SharedRateLimiter('access-request', 5, 60_000);
const DAY_LIMIT = new SharedRateLimiter(
  'access-request-day',
  3,
  24 * 60 * 60 * 1000,
);

const schema = z.object({
  fullName: z.string().max(200),
  email: z.string().max(200),
  corenState: z.string().max(2),
  corenNumber: z.string().max(20),
  /** Campo escondido: gente não vê, robô preenche. */
  website: z.string().max(500).optional(),
});

/** A mesma resposta para e-mail novo, repetido ou já cliente. */
const NEUTRAL_RESPONSE = { received: true };

/** Pedido de acesso da autônoma (DEV-274). Grava e envia só depois de responder. */
export async function POST(request: NextRequest) {
  const intake = openIntake();
  if (!intake) return fail('Página indisponível', 404);
  const ip = clientIp(request);
  if (!(await MINUTE_LIMIT.allow(ip))) {
    return fail('Muitas tentativas, aguarde um minuto', 429);
  }
  let draft: AccessRequest;
  try {
    const body = schema.parse(await request.json().catch(() => null));
    draft = AccessRequest.create(body, new Date());
    if (body.website) return ok(NEUTRAL_RESPONSE);
  } catch (error) {
    const { message, status } = describeFailure(error);
    return fail(message, status);
  }
  // Antes do limite da rede: quem não pode pedir agora não gasta a vez dela.
  const notice = await intakeNotice();
  if (notice) return ok({ received: false, notice });
  if (!(await DAY_LIMIT.allow(ip))) {
    return fail('Muitos pedidos hoje. Tente de novo amanhã.', 429);
  }
  after(() => submitAccessRequest(intake, draft));
  return ok(NEUTRAL_RESPONSE);
}
