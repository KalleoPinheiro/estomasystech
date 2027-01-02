import type { CreatedClinic } from '@/application/platform/create-clinic';
import type { AuditEventRepository } from '@/domain/audit/audit-event-repository';
import { recordAuditNow } from '@/lib/audit';
import type { Session } from '@/lib/auth/session';
import { createdAudit } from './team-audit';

/**
 * Trilha da empresa criada pelo super_admin: a empresa, a conta do primeiro
 * admin e o cadastro profissional da autônoma (DEV-255), no escopo dela. A
 * mesma para o cadastro manual e para o pedido de acesso aprovado.
 */
export const clinicCreationAudit =
  (session: Session) =>
  async (
    auditEvents: AuditEventRepository,
    { clinic, admin, professional }: CreatedClinic,
  ): Promise<void> => {
    await recordAuditNow(auditEvents, session, {
      action: 'create',
      resourceType: 'clinic',
      resourceId: clinic.id,
      clinicId: clinic.id,
    });
    await recordAuditNow(auditEvents, session, {
      action: 'create',
      resourceType: 'account',
      resourceId: admin.id,
      clinicId: clinic.id,
    });
    if (professional) {
      await recordAuditNow(auditEvents, session, {
        ...createdAudit('professional', professional.id),
        clinicId: clinic.id,
      });
    }
  };
