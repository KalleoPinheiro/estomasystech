import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_ALREADY_LINKED,
  LINK_ONLY_ADMIN,
  UserAccount,
} from '@/domain/auth/user-account';
import { USER_ROLES, type UserRole } from '@/domain/auth/user-role';
import { ConflictError, ForbiddenError } from '@/domain/shared/errors';

const account = (role: UserRole, professionalId: string | null = null) =>
  UserAccount.create({
    email: 'conta@clinica.test',
    passwordHash: 'scrypt$1$s$h',
    role,
    clinicId: 'c-1',
    professionalId,
  });

describe('Feature: Ligar a conta do admin ao cadastro profissional (DEV-254)', () => {
  it('Dado admin sem vínculo, Quando liga, Então só o vínculo muda e a conta original fica como estava', () => {
    const admin = account('company_admin');

    const linked = admin.linkProfessional('p-1');

    expect(linked.professionalId).toBe('p-1');
    expect([linked.id, linked.email, linked.role, linked.isActive]).toEqual([
      admin.id,
      admin.email,
      'company_admin',
      true,
    ]);
    expect(admin.professionalId).toBeNull();
  });

  it.each(USER_ROLES.filter((role) => role !== 'company_admin'))(
    'Dado papel %s, Quando liga, Então é proibido',
    (role) => {
      const act = () => account(role).linkProfessional('p-1');
      expect(act).toThrow(ForbiddenError);
      expect(act).toThrow(LINK_ONLY_ADMIN);
    },
  );

  it.each(['p-1', 'p-2'])(
    'Dado admin já ligado a p-1, Quando liga a %s, Então é conflito',
    (professionalId) => {
      const act = () =>
        account('company_admin', 'p-1').linkProfessional(professionalId);
      expect(act).toThrow(ConflictError);
      expect(act).toThrow(ACCOUNT_ALREADY_LINKED);
    },
  );
});
