import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { fail, handleRequest } from '@/lib/api-response';
import { clientIp } from '@/lib/auth/client-ip';
import { SharedRateLimiter } from '@/lib/auth/rate-limit';
import {
  confirmAccessRequest,
  openIntake,
} from '@/lib/server/access-request-intake';

const CONFIRM_LIMIT = new SharedRateLimiter(
  'access-request-confirm',
  5,
  60_000,
);

const schema = z.object({
  token: z.string().max(400),
  cpf: z.string().max(20),
  phone: z.string().max(30),
});

/** Confirma o e-mail do pedido (DEV-274): a autorização é o link de uso único. */
export async function POST(request: NextRequest) {
  if (!openIntake()) return fail('Página indisponível', 404);
  if (!(await CONFIRM_LIMIT.allow(clientIp(request)))) {
    return fail('Muitas tentativas, aguarde um minuto', 429);
  }
  return handleRequest(async () => {
    const { token, ...contact } = schema.parse(
      await request.json().catch(() => null),
    );
    await confirmAccessRequest(token, contact);
    return { confirmed: true };
  });
}
