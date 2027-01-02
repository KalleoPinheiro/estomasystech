import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  notifyRefusal,
  RefuseAccessRequest,
} from '@/application/platform/access-requests';
import { REFUSAL_NOTE_MAX } from '@/domain/access-request/access-request';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { recordAuditNow } from '@/lib/audit';
import { requireStaffSession } from '@/lib/auth/require-session';
import { sessionScope } from '@/lib/auth/tenant-scope';

type RouteContext = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  note: z.string().max(REFUSAL_NOTE_MAX).nullish(),
});

/**
 * Recusa o pedido (DEV-274). A observação fica só na plataforma: nem o e-mail,
 * pelo canal da plataforma, nem a trilha a levam.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  return handleRequest(async () => {
    const { note } = bodySchema.parse(await request.json().catch(() => ({})));
    const { accessRequests, clinicProvisioning, email } = await getRepositories(
      sessionScope(guard.session),
    );
    const refused = await new RefuseAccessRequest(
      accessRequests,
      clinicProvisioning,
    ).execute(
      id,
      { by: guard.session.subject, at: new Date(), note },
      (auditEvents) =>
        recordAuditNow(auditEvents, guard.session, {
          action: 'update',
          resourceType: 'access_request',
          resourceId: id,
          detail: 'recusado',
        }),
    );
    return { notified: await notifyRefusal(email, refused.email) };
  });
}
