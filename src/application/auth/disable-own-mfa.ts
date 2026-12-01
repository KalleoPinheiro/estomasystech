import type { MfaFactor, MfaRepository } from '@/domain/auth/mfa';
import { verifyTotp } from '@/domain/auth/totp';
import type {
  UserAccount,
  UserAccountRepository,
} from '@/domain/auth/user-account';
import { ConflictError, ValidationError } from '@/domain/shared/errors';
import { findMatchingRecoveryCode } from '@/lib/auth/mfa-recovery-codes';
import { verifyPassword } from '@/lib/auth/password';
import { NO_MFA_FACTOR_MESSAGE } from './reset-account-mfa';

/** Um só texto para senha ou código errado: não diz qual dos dois falhou. */
export const DISABLE_MFA_REJECTED_MESSAGE =
  'Senha ou código inválido. Confira e tente de novo.';

const TOTP_FORMAT = /^\d{6}$/;

export interface DisableOwnMfaDeps {
  userAccounts: UserAccountRepository;
  mfa: MfaRepository;
  nowMs: number;
}

export interface DisableOwnMfaInput {
  currentPassword: string;
  /** Código de 6 dígitos do autenticador ou um código de recuperação. */
  code: string;
}

async function proveSecondFactor(
  deps: DisableOwnMfaDeps,
  factor: MfaFactor,
  code: string,
): Promise<boolean> {
  if (TOTP_FORMAT.test(code)) {
    const step = verifyTotp(
      factor.secret,
      code,
      deps.nowMs,
      factor.lastUsedStep,
    );
    return step !== null && deps.mfa.claimStep(factor.accountId, step);
  }
  const records = await deps.mfa.listUnusedRecoveryCodes(factor.accountId);
  const match = await findMatchingRecoveryCode(code, records);
  return (
    match !== null && deps.mfa.claimRecoveryCode(match.id, new Date(deps.nowMs))
  );
}

/**
 * A própria pessoa desliga o segundo fator em "Minha conta" (#1090, ADR-118).
 * Exige a senha atual e um código do autenticador ou de recuperação (step-up):
 * só a sessão aberta não basta. Erro genérico para qualquer das duas provas.
 *
 * `audit` roda antes de qualquer mudança (write-ahead, #184). As sessões caem
 * antes de o fator sair, como no reset pelo Admin; devolve a `session_version`
 * nova para a rota renovar só o cookie de quem desligou.
 */
export async function disableOwnMfa(
  deps: DisableOwnMfaDeps,
  account: UserAccount,
  input: DisableOwnMfaInput,
  audit: () => Promise<void>,
): Promise<number> {
  const factor = await deps.mfa.findFactor(account.id);
  if (!factor) {
    throw new ConflictError(NO_MFA_FACTOR_MESSAGE);
  }
  const passwordOk = await verifyPassword(
    input.currentPassword,
    account.passwordHash,
  );
  if (!passwordOk || !(await proveSecondFactor(deps, factor, input.code))) {
    throw new ValidationError(DISABLE_MFA_REJECTED_MESSAGE);
  }
  await audit();
  await deps.userAccounts.revokeSessions(account.id);
  await deps.mfa.removeFactor(account.id);
  const updated = await deps.userAccounts.findById(account.id);
  return updated?.sessionVersion ?? account.sessionVersion + 1;
}
