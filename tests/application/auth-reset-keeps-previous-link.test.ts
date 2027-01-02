import { describe, expect, it, vi } from 'vitest';
import { IssueAuthToken } from '@/application/auth/auth-token-flow';
import type { AuthTokenRepository } from '@/domain/auth/auth-token';
import type { UserAccount } from '@/domain/auth/user-account';

const input = {
  account: { id: 'conta-1', email: 'ana@clinica.test' } as UserAccount,
  purpose: 'reset' as const,
  appUrl: 'https://app.test/',
};

/** ADR-125: pedido de redefinição que não sai não mata o link que a pessoa já tem. */
describe('Feature: redefinição de senha recusada no envio', () => {
  it('Dado envio que falha, Quando pede o link, Então o anterior não é invalidado', async () => {
    const replaceUnused = vi.fn(async () => undefined);
    const issue = new IssueAuthToken(
      { replaceUnused } as unknown as AuthTokenRepository,
      {
        isEnabled: async () => true,
        send: async () => {
          throw new Error('teto');
        },
      },
    );

    await expect(issue.execute(input)).rejects.toThrow('teto');
    expect(replaceUnused).not.toHaveBeenCalled();
  });

  it('Dado envio que sai, Quando pede o link, Então grava o novo e invalida os anteriores', async () => {
    const replaceUnused = vi.fn(async () => undefined);
    const send = vi.fn(async () => undefined);

    const link = await new IssueAuthToken(
      { replaceUnused } as unknown as AuthTokenRepository,
      { isEnabled: async () => true, send },
    ).execute(input);

    expect(link).toMatch(/^https:\/\/app\.test\/definir-senha\?token=.+/);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining(link) }),
    );
    expect(replaceUnused).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ purpose: 'reset', accountId: 'conta-1' }),
      expect.any(Date),
    );
  });
});
