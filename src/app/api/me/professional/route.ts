import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { linkOwnProfessional } from '@/application/auth/link-own-professional';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { recordAuditNow } from '@/lib/audit';
import { PROFESSIONAL_LINK_DETAIL } from '@/lib/audit-labels';
import { requireOwnAccount } from '@/lib/auth/own-account';
import { writeScope } from '@/lib/auth/tenant-scope';
import { ownProfessionalView } from '@/lib/server/data/settings';

/** Só o profissional: a conta é sempre a da sessão, nunca vem no corpo. */
const bodySchema = z
  .object({ professionalId: z.string().min(1).max(100) })
  .strict();

/**
 * "Meu cadastro profissional" (DEV-254, ACE-RN-78): o Admin de Empresa que
 * também atende liga a própria conta, uma única vez, a um profissional ativo
 * da mesma clínica. Vale na hora para a autoria do que ele escrever.
 */
export async function POST(request: NextRequest) {
  const own = await requireOwnAccount(request);
  if (!own.ok) return own.response;

  return handleRequest(async () => {
    const { professionalId } = bodySchema.parse(
      await request.json().catch(() => null),
    );
    const { account, session } = own;
    const { transactions } = await getRepositories(writeScope(session));
    const professional = await linkOwnProfessional(
      transactions,
      account,
      professionalId,
      (auditEvents) =>
        recordAuditNow(auditEvents, session, {
          action: 'update',
          resourceType: 'account',
          resourceId: account.id,
          detail: `${PROFESSIONAL_LINK_DETAIL}${professionalId}`,
        }),
    );
    return ownProfessionalView(professional);
  });
}
