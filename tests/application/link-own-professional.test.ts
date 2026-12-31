import { describe, expect, it, vi } from 'vitest';
import {
  linkOwnProfessional,
  PROFESSIONAL_HAS_ACCOUNT,
} from '@/application/auth/link-own-professional';
import type { TransactionManager } from '@/application/ports/transaction-manager';
import {
  ACCOUNT_ALREADY_LINKED,
  UserAccount,
} from '@/domain/auth/user-account';
import { Professional } from '@/domain/professional/professional';
import { InMemoryUserAccountRepository } from '@/infrastructure/persistence/in-memory/in-memory-foundation-repositories';

const admin = () =>
  UserAccount.create({
    email: 'dona@clinica.test',
    passwordHash: 'scrypt$1$s$h',
    role: 'company_admin',
    clinicId: 'c-1',
  });

const setup = async (stored: UserAccount[]) => {
  const userAccounts = new InMemoryUserAccountRepository();
  for (const account of stored) await userAccounts.save(account);
  const professional = Professional.create({ fullName: 'Ana Sintética' });
  const run = vi.fn((work: (tx: unknown) => Promise<unknown>) =>
    work({
      userAccounts,
      professionals: {
        findById: async (id: string) =>
          id === professional.id ? professional : null,
      },
      auditEvents: {},
    }),
  );
  return {
    userAccounts,
    professional,
    run,
    transactions: { run } as unknown as TransactionManager,
    audit: vi.fn(async () => {}),
  };
};

describe('Feature: Ligação avaliada com o estado de dentro da transação (DEV-254)', () => {
  it('Dada conta livre, Quando liga, Então audita antes de gravar e devolve o profissional', async () => {
    const account = admin();
    const t = await setup([account]);
    t.audit.mockImplementation(async () => {
      expect(
        (await t.userAccounts.findById(account.id))?.professionalId,
      ).toBeNull();
    });

    const result = await linkOwnProfessional(
      t.transactions,
      account,
      t.professional.id,
      t.audit,
    );

    expect(result).toBe(t.professional);
    expect(t.audit).toHaveBeenCalledTimes(1);
    expect((await t.userAccounts.findById(account.id))?.professionalId).toBe(
      t.professional.id,
    );
  });

  it('Dada conta já ligada na leitura inicial, Quando liga, Então nem abre a transação', async () => {
    const account = admin().linkProfessional('p-antigo');
    const t = await setup([account]);

    await expect(
      linkOwnProfessional(t.transactions, account, t.professional.id, t.audit),
    ).rejects.toThrow(ACCOUNT_ALREADY_LINKED);
    expect(t.run).not.toHaveBeenCalled();
  });

  it('Dada conta ligada, desativada ou removida depois da leitura, Quando liga, Então recusa sem auditar', async () => {
    const account = admin();
    const cases: Array<[UserAccount[], string]> = [
      [[account.linkProfessional('p-outro')], ACCOUNT_ALREADY_LINKED],
      [[account.deactivate()], 'Conta não encontrado(a)'],
      [[], 'Conta não encontrado(a)'],
    ];
    for (const [stored, message] of cases) {
      const t = await setup(stored);
      await expect(
        linkOwnProfessional(
          t.transactions,
          account,
          t.professional.id,
          t.audit,
        ),
      ).rejects.toThrow(message);
      expect(t.audit).not.toHaveBeenCalled();
    }
  });

  it('Dado profissional com outra conta ativa, Quando liga, Então recusa; com ela inativa, liga', async () => {
    const account = admin();
    const other = admin();
    const t = await setup([account]);
    await t.userAccounts.save(other.linkProfessional(t.professional.id));
    const link = () =>
      linkOwnProfessional(t.transactions, account, t.professional.id, t.audit);

    await expect(link()).rejects.toThrow(PROFESSIONAL_HAS_ACCOUNT);
    await t.userAccounts.save(
      other.linkProfessional(t.professional.id).deactivate(),
    );
    await expect(link()).resolves.toBe(t.professional);
  });

  it('Dada gravação que não encontra a conta livre, Quando liga, Então é conflito', async () => {
    const account = admin();
    const t = await setup([account]);
    vi.spyOn(t.userAccounts, 'saveProfessionalLink').mockResolvedValue(false);

    await expect(
      linkOwnProfessional(t.transactions, account, t.professional.id, t.audit),
    ).rejects.toThrow(ACCOUNT_ALREADY_LINKED);
  });
});
