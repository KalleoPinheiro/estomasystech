import { beforeEach, describe, expect, it, vi } from 'vitest';
import { issueNewClinicInvite } from '@/application/auth/send-invite';
import type { AuthTokenRepository } from '@/domain/auth/auth-token';
import type { UserAccount } from '@/domain/auth/user-account';

const account = { id: 'conta-1', email: 'ana@nova.test' } as UserAccount;

/** ADR-125: o convite da clínica nova sai quando há por onde enviar. */
describe('Feature: convite do primeiro admin da clínica nova', () => {
  const replaceUnused = vi.fn(async () => undefined);
  const authTokens = { replaceUnused } as unknown as AuthTokenRepository;

  beforeEach(() => {
    replaceUnused.mockClear();
  });

  it('Dado e-mail desligado, Quando emite, Então devolve o link sem tentar enviar', async () => {
    const send = vi.fn();

    const result = await issueNewClinicInvite(
      { authTokens, email: { isEnabled: async () => false, send } },
      account,
    );

    expect(result.delivered).toBe(false);
    expect(result.inviteUrl).toContain('/definir-senha?token=');
    expect(send).not.toHaveBeenCalled();
    expect(replaceUnused).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'invite' }),
      expect.any(Date),
    );
  });

  it('Dado e-mail ligado, Quando emite, Então envia e não devolve o link', async () => {
    const send = vi.fn(async () => undefined);

    const result = await issueNewClinicInvite(
      { authTokens, email: { isEnabled: async () => true, send } },
      account,
    );

    expect(result).toEqual({ delivered: true, inviteUrl: null });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@nova.test',
        subject: 'EstomaSysTech — defina sua senha de acesso',
      }),
    );
    expect(replaceUnused).toHaveBeenCalledTimes(1);
  });
});
