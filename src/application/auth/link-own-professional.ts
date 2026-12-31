import type { TransactionManager } from '@/application/ports/transaction-manager';
import type { AuditEventRepository } from '@/domain/audit/audit-event-repository';
import {
  ACCOUNT_ALREADY_LINKED,
  type UserAccount,
} from '@/domain/auth/user-account';
import type { Professional } from '@/domain/professional/professional';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '@/domain/shared/errors';

export const INACTIVE_PROFESSIONAL =
  'Este profissional está inativo. Reative o cadastro antes de ligar.';
export const PROFESSIONAL_HAS_ACCOUNT =
  'Este profissional já tem outra conta ativa.';

/**
 * O admin liga a própria conta ao cadastro profissional dele (DEV-254). Tudo
 * numa transação que tranca as contas de admin da clínica: dois admins (ou duas
 * abas) que disputam o mesmo profissional são avaliados um depois do outro.
 * `audit` roda antes da gravação: sem trilha, nada muda.
 */
export async function linkOwnProfessional(
  transactions: TransactionManager,
  account: UserAccount,
  professionalId: string,
  audit: (auditEvents: AuditEventRepository) => Promise<void>,
): Promise<Professional> {
  // Papel errado ou conta já ligada nem abre a transação.
  account.linkProfessional(professionalId);

  return transactions.run(
    async ({ userAccounts, professionals, auditEvents }) => {
      const admins = await userAccounts.findByRoleForUpdate('company_admin');
      const current = admins.find((admin) => admin.id === account.id);
      if (!current?.isActive) throw new NotFoundError('Conta', account.id);
      current.linkProfessional(professionalId);

      const professional = await professionals.findById(professionalId);
      if (!professional) {
        throw new NotFoundError('Profissional', professionalId);
      }
      if (!professional.isActive) {
        throw new ValidationError(INACTIVE_PROFESSIONAL);
      }
      if (await userAccounts.hasActiveAccountFor(professionalId)) {
        throw new ConflictError(PROFESSIONAL_HAS_ACCOUNT);
      }

      await audit(auditEvents);
      if (
        !(await userAccounts.saveProfessionalLink(current.id, professionalId))
      ) {
        throw new ConflictError(ACCOUNT_ALREADY_LINKED);
      }
      return professional;
    },
  );
}
