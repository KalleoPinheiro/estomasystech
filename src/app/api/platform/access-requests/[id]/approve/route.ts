import type { NextRequest } from 'next/server';
import { issueNewClinicInvite } from '@/application/auth/send-invite';
import { ApproveAccessRequest } from '@/application/platform/access-requests';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { recordAuditNow } from '@/lib/audit';
import { requireStaffSession } from '@/lib/auth/require-session';
import { clinicScope, sessionScope } from '@/lib/auth/tenant-scope';
import { clinicCreationAudit } from '@/lib/server/clinic-creation-audit';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Aprova o pedido (DEV-274): empresa, conta, cadastro profissional, decisão e
 * trilha gravam juntos. O convite sai depois do commit; se o e-mail não sair, o
 * link volta na resposta para repassar à mão, como no cadastro manual.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  return handleRequest(async () => {
    const { accessRequests, clinics, clinicProvisioning } =
      await getRepositories(sessionScope(guard.session));
    const { clinic, admin } = await new ApproveAccessRequest(
      accessRequests,
      clinics,
      clinicProvisioning,
    ).execute(
      id,
      { by: guard.session.subject, at: new Date() },
      async (auditEvents, created) => {
        await clinicCreationAudit(guard.session)(auditEvents, created);
        await recordAuditNow(auditEvents, guard.session, {
          action: 'update',
          resourceType: 'access_request',
          resourceId: id,
          detail: 'aprovado',
          clinicId: created.clinic.id,
        });
      },
    );

    const invite = await issueNewClinicInvite(
      await getRepositories(clinicScope(clinic.id)),
      admin,
    );
    return { clinicId: clinic.id, email: admin.email, ...invite };
  });
}
