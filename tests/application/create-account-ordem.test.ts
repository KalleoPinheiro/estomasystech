import { describe, expect, it, vi } from 'vitest';
import {
  CreateAccount,
  type CreateAccountActor,
} from '@/application/auth/create-account';
import type { UserAccountRepository } from '@/domain/auth/user-account';

const actor: CreateAccountActor = {
  role: 'company_admin',
  clinicId: 'clinic-x',
};

const LINKS = { patientId: 'pac-1', partnerId: 'par-1', guardianId: 'resp-1' };

function setup(taken: { portal?: boolean; email?: boolean } = {}) {
  const accounts = {
    findByPortalLink: vi.fn(async () => (taken.portal ? {} : null)),
    findByEmail: vi.fn(async () => (taken.email ? {} : null)),
    save: vi.fn(async () => undefined),
  };
  const useCase = new CreateAccount(
    accounts as unknown as UserAccountRepository,
  );
  const execute = (role: string, extra: Record<string, unknown> = {}) =>
    useCase.execute(actor, {
      email: 'nova@x.com',
      passwordHash: 'scrypt$16384$salt$hash',
      clinicId: 'clinic-x',
      role,
      ...extra,
    } as never);
  return { accounts, execute };
}

describe('Feature: guardas do cadastro de conta, na ordem de sempre (#815)', () => {
  it.each([
    ['patient', 'patientId é obrigatório para o papel paciente'],
    ['partner', 'partnerId é obrigatório para o papel parceiro'],
    ['guardian', 'guardianId é obrigatório para o papel responsável'],
  ])(
    'Dado %s sem o próprio vínculo, Quando cadastrar, Então recusa sem consultar conta nem gravar',
    async (role, message) => {
      const { accounts, execute } = setup({ portal: true, email: true });
      const own = {
        patient: 'patientId',
        partner: 'partnerId',
        guardian: 'guardianId',
      }[role] as string;

      await expect(execute(role, { ...LINKS, [own]: '' })).rejects.toThrow(
        message,
      );
      expect(accounts.findByPortalLink).not.toHaveBeenCalled();
      expect(accounts.findByEmail).not.toHaveBeenCalled();
      expect(accounts.save).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'patient',
      { patientId: 'pac-1' },
      'Este paciente já tem acesso ao portal',
    ],
    [
      'partner',
      { partnerId: 'par-1' },
      'Este parceiro já tem acesso ao portal',
    ],
    [
      'guardian',
      { guardianId: 'resp-1' },
      'Este responsável já tem acesso ao portal',
    ],
  ])(
    'Dado %s que já tem acesso, Quando cadastrar, Então procura só pelo vínculo do papel e recusa antes do e-mail',
    async (role, link, message) => {
      const { accounts, execute } = setup({ portal: true, email: true });

      await expect(execute(role, LINKS)).rejects.toThrow(message);
      expect(accounts.findByPortalLink.mock.calls).toEqual([[link]]);
      expect(accounts.findByEmail).not.toHaveBeenCalled();
      expect(accounts.save).not.toHaveBeenCalled();
    },
  );

  it('Dado papel da equipe, Quando cadastrar, Então não consulta vínculo de portal nem o grava', async () => {
    const { accounts, execute } = setup({ portal: true });

    const account = await execute('atendente', LINKS);

    expect(accounts.findByPortalLink).not.toHaveBeenCalled();
    expect(accounts.save).toHaveBeenCalledWith(account);
    expect([account.patientId, account.partnerId, account.guardianId]).toEqual([
      null,
      null,
      null,
    ]);
  });
});
