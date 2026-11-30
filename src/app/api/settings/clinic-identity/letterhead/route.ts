import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { UpdateClinicLetterhead } from '@/application/clinic/update-clinic-letterhead';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { recordAudit } from '@/lib/audit';
import { requireStaffSession } from '@/lib/auth/require-session';
import { clinicScope, writeClinicId } from '@/lib/auth/tenant-scope';

// O formato é regra do domínio (`parseLetterhead`); aqui só o envelope.
const letterheadBodySchema = z.object({
  color: z.unknown().optional(),
  footer: z.unknown().optional(),
});

/**
 * Timbre dos documentos (#965): família `administrative` pelo prefixo
 * `/api/settings/clinic-identity` (só o Admin de Empresa, ADR-002). A leitura
 * vai em `GET /api/settings/clinic-info` (`letterheadColor`, `letterheadFooter`).
 */
export async function PUT(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;
  const clinicId = writeClinicId(guard.session);

  return handleRequest(async () => {
    const body = letterheadBodySchema.parse(await request.json());
    const { clinics, auditEvents } = await getRepositories(
      clinicScope(clinicId),
    );
    const letterhead = await new UpdateClinicLetterhead(clinics).execute(
      clinicId,
      body,
    );
    recordAudit(auditEvents, guard.session, {
      action: 'update',
      resourceType: 'clinic-letterhead',
      resourceId: clinicId,
      detail: `cor ${letterhead.color ?? 'nenhuma'}, rodapé ${letterhead.footer ? 'preenchido' : 'vazio'}`,
    });
    return { letterhead };
  });
}
