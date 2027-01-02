import { describe, expect, it, vi } from 'vitest';
import { IssueAuthToken } from '@/application/auth/auth-token-flow';
import type { EmailMessage } from '@/application/ports/email-gateway';
import type { AuthTokenRepository } from '@/domain/auth/auth-token';
import type { UserAccount } from '@/domain/auth/user-account';

/** ADR-125: convite e redefinição usam a fatia do teto reservada ao acesso. */
describe('Feature: tipo do e-mail de acesso', () => {
  it.each(['invite', 'reset'] as const)(
    'Dado o propósito %s, Quando o link é enviado, Então a mensagem é do tipo access',
    async (purpose) => {
      const send = vi.fn(async (_message: EmailMessage) => undefined);
      const tokens = {
        replaceUnused: vi.fn(async () => undefined),
      } as unknown as AuthTokenRepository;

      await new IssueAuthToken(tokens, {
        isEnabled: async () => true,
        send,
      }).execute({
        account: { id: 'conta-1', email: 'ana@clinica.test' } as UserAccount,
        purpose,
        appUrl: 'https://app.test',
      });

      expect(send.mock.calls[0][0]).toMatchObject({
        to: 'ana@clinica.test',
        kind: 'access',
      });
    },
  );
});
