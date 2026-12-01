import { describe, expect, it, vi } from 'vitest';
import {
  DISABLE_MFA_REJECTED_MESSAGE,
  disableOwnMfa,
} from '@/application/auth/disable-own-mfa';
import { NO_MFA_FACTOR_MESSAGE } from '@/application/auth/reset-account-mfa';
import type { MfaFactor, MfaRepository } from '@/domain/auth/mfa';
import { totpCode, totpStep } from '@/domain/auth/totp';
import {
  UserAccount,
  type UserAccountRepository,
} from '@/domain/auth/user-account';
import { ConflictError, ValidationError } from '@/domain/shared/errors';
import { hashRecoveryCode } from '@/lib/auth/mfa-recovery-codes';
import { hashPassword } from '@/lib/auth/password';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const PASSWORD = 'senha-atual-segura-1';
const RECOVERY = 'abcde-fghij';

const passwordHash = await hashPassword(PASSWORD);
const recoveryHash = await hashRecoveryCode(RECOVERY);

const account = (sessionVersion = 4) =>
  UserAccount.restore({
    id: 'acc-1',
    email: 'admin@clinica.com',
    passwordHash,
    role: 'company_admin',
    clinicId: 'clinic-1',
    active: true,
    createdAt: new Date(NOW),
    sessionVersion,
  });

interface Setup {
  factor?: MfaFactor | null;
  claimStep?: boolean;
  claimRecovery?: boolean;
  reloaded?: UserAccount | null;
}

function build(setup: Setup = {}) {
  const calls: string[] = [];
  const factor =
    setup.factor === undefined
      ? {
          accountId: 'acc-1',
          secret: SECRET,
          enrolledAt: new Date(NOW),
          lastUsedStep: totpStep(NOW) - 5,
        }
      : setup.factor;
  const mfa = {
    findFactor: vi.fn(async () => factor),
    claimStep: vi.fn(async () => setup.claimStep ?? true),
    listUnusedRecoveryCodes: vi.fn(async () => [
      { id: 'rc-1', codeHash: recoveryHash },
    ]),
    claimRecoveryCode: vi.fn(async () => setup.claimRecovery ?? true),
    removeFactor: vi.fn(async () => {
      calls.push('removeFactor');
      return true;
    }),
  };
  const userAccounts = {
    revokeSessions: vi.fn(async () => {
      calls.push('revokeSessions');
    }),
    findById: vi.fn(async () =>
      setup.reloaded === undefined ? account(5) : setup.reloaded,
    ),
  };
  const audit = vi.fn(async () => {
    calls.push('audit');
  });
  const deps = {
    mfa: mfa as unknown as MfaRepository,
    userAccounts: userAccounts as unknown as UserAccountRepository,
    nowMs: NOW,
  };
  return { deps, mfa, userAccounts, audit, calls };
}

const codeNow = () => totpCode(SECRET, totpStep(NOW));

describe('Feature: desativar o próprio segundo fator (#1090, ADR-118)', () => {
  it('Dado senha e código TOTP certos, Quando desativar, Então audita antes, derruba as sessões, remove o fator e devolve a versão nova', async () => {
    const { deps, mfa, audit, calls } = build();

    const version = await disableOwnMfa(
      deps,
      account(),
      { currentPassword: PASSWORD, code: codeNow() },
      audit,
    );

    expect(version).toBe(5);
    expect(calls).toEqual(['audit', 'revokeSessions', 'removeFactor']);
    expect(mfa.claimStep).toHaveBeenCalledWith('acc-1', totpStep(NOW));
    expect(mfa.removeFactor).toHaveBeenCalledWith('acc-1');
    expect(mfa.listUnusedRecoveryCodes).not.toHaveBeenCalled();
  });

  it('Dado código de recuperação certo, Quando desativar, Então consome o código e remove o fator', async () => {
    const { deps, mfa, audit } = build();

    await disableOwnMfa(
      deps,
      account(),
      { currentPassword: PASSWORD, code: RECOVERY.toUpperCase() },
      audit,
    );

    expect(mfa.claimRecoveryCode).toHaveBeenCalledWith('rc-1', new Date(NOW));
    expect(mfa.claimStep).not.toHaveBeenCalled();
    expect(mfa.removeFactor).toHaveBeenCalledOnce();
  });

  it('Dado conta que sumiu ao recarregar, Quando desativar, Então devolve a versão + 1', async () => {
    const { deps, audit } = build({ reloaded: null });

    const version = await disableOwnMfa(
      deps,
      account(7),
      { currentPassword: PASSWORD, code: codeNow() },
      audit,
    );

    expect(version).toBe(8);
  });

  it('Dado conta sem fator, Quando desativar, Então conflito e nada é conferido', async () => {
    const { deps, mfa, audit } = build({ factor: null });

    const result = disableOwnMfa(
      deps,
      account(),
      { currentPassword: PASSWORD, code: codeNow() },
      audit,
    );

    await expect(result).rejects.toThrow(ConflictError);
    await expect(result).rejects.toThrow(NO_MFA_FACTOR_MESSAGE);
    expect(mfa.claimStep).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it.each<[string, Setup, () => string, string]>([
    ['senha errada', {}, codeNow, 'outra-senha'],
    ['código TOTP errado', {}, () => '000000', PASSWORD],
    ['recuperação inexistente', {}, () => 'zzzzz-zzzzz', PASSWORD],
  ])(
    'Dado %s, Quando desativar, Então erro genérico e nada muda',
    async (_, setup, code, currentPassword) => {
      const { deps, mfa, userAccounts, audit } = build(setup);

      const result = disableOwnMfa(
        deps,
        account(),
        { currentPassword, code: code() },
        audit,
      );

      await expect(result).rejects.toThrow(ValidationError);
      await expect(result).rejects.toThrow(DISABLE_MFA_REJECTED_MESSAGE);
      expect(audit).not.toHaveBeenCalled();
      expect(userAccounts.revokeSessions).not.toHaveBeenCalled();
      expect(mfa.removeFactor).not.toHaveBeenCalled();
    },
  );

  it.each<[string, Setup, () => string]>([
    ['código TOTP usado no meio do caminho', { claimStep: false }, codeNow],
    [
      'recuperação usada no meio do caminho',
      { claimRecovery: false },
      () => RECOVERY,
    ],
  ])(
    'Dado %s, Quando desativar, Então audita a tentativa, recusa e nada muda',
    async (_, setup, code) => {
      const { deps, mfa, userAccounts, audit } = build(setup);

      await expect(
        disableOwnMfa(
          deps,
          account(),
          { currentPassword: PASSWORD, code: code() },
          audit,
        ),
      ).rejects.toThrow(DISABLE_MFA_REJECTED_MESSAGE);
      expect(audit).toHaveBeenCalledOnce();
      expect(userAccounts.revokeSessions).not.toHaveBeenCalled();
      expect(mfa.removeFactor).not.toHaveBeenCalled();
    },
  );

  it('Dado senha errada, Quando desativar, Então não gasta o código do autenticador', async () => {
    const { deps, mfa, audit } = build();

    await expect(
      disableOwnMfa(
        deps,
        account(),
        { currentPassword: 'outra-senha', code: codeNow() },
        audit,
      ),
    ).rejects.toThrow(DISABLE_MFA_REJECTED_MESSAGE);
    expect(mfa.claimStep).not.toHaveBeenCalled();
  });

  it('Dado código TOTP de um passo já usado, Quando desativar, Então recusa sem tentar gravar', async () => {
    const { deps, mfa, audit } = build({
      factor: {
        accountId: 'acc-1',
        secret: SECRET,
        enrolledAt: new Date(NOW),
        lastUsedStep: totpStep(NOW) + 1,
      },
    });

    await expect(
      disableOwnMfa(
        deps,
        account(),
        { currentPassword: PASSWORD, code: codeNow() },
        audit,
      ),
    ).rejects.toThrow(DISABLE_MFA_REJECTED_MESSAGE);
    expect(mfa.claimStep).not.toHaveBeenCalled();
  });

  it('Dado falha na auditoria, Quando desativar, Então nada muda', async () => {
    const { deps, mfa, userAccounts } = build();

    await expect(
      disableOwnMfa(
        deps,
        account(),
        { currentPassword: PASSWORD, code: codeNow() },
        async () => {
          throw new Error('auditoria indisponível');
        },
      ),
    ).rejects.toThrow('auditoria indisponível');
    expect(userAccounts.revokeSessions).not.toHaveBeenCalled();
    expect(mfa.removeFactor).not.toHaveBeenCalled();
    // O código não é gasto: a pessoa repete com o mesmo código.
    expect(mfa.claimStep).not.toHaveBeenCalled();
  });

  it('Dado falha na auditoria com código de recuperação, Quando desativar, Então o código continua válido', async () => {
    const { deps, mfa } = build();

    await expect(
      disableOwnMfa(
        deps,
        account(),
        { currentPassword: PASSWORD, code: RECOVERY },
        async () => {
          throw new Error('auditoria indisponível');
        },
      ),
    ).rejects.toThrow('auditoria indisponível');
    expect(mfa.claimRecoveryCode).not.toHaveBeenCalled();
  });
});
