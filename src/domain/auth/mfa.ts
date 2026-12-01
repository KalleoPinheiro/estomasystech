import type { UserRole } from './user-role';

/**
 * Segundo fator TOTP (ADR-008, ADR-012). A linha do fator só existe depois de
 * confirmada; o cadastro em andamento vive no token pendente.
 */

/**
 * Quem usa o segundo fator (#291, #1090/ADR-118): opcional para toda a equipe,
 * inclusive super_admin e company_admin — pedido no login só se a conta
 * cadastrou, e a própria pessoa pode desligá-lo em "Minha conta"; inexistente
 * para os portais (paciente, parceiro e responsável). O cadastro forçado no
 * login só acontece depois de usar um código de recuperação.
 */
export type MfaPolicy = 'optional' | 'none';

const MFA_POLICY: Record<UserRole, MfaPolicy> = {
  super_admin: 'optional',
  company_admin: 'optional',
  atendente: 'optional',
  profissional: 'optional',
  patient: 'none',
  partner: 'none',
  guardian: 'none',
};

export function mfaPolicy(role: UserRole): MfaPolicy {
  return MFA_POLICY[role];
}

export interface MfaFactor {
  accountId: string;
  /** Chave base32 em claro — o repositório cifra e decifra (ADR-006). */
  secret: string;
  enrolledAt: Date;
  lastUsedStep: number;
}

export interface RecoveryCodeRecord {
  id: string;
  codeHash: string;
}

export interface CompleteEnrollmentInput {
  accountId: string;
  secret: string;
  step: number;
  recoveryCodeHashes: readonly string[];
  /** `session_version` que o token pendente carregava (compare-and-set). */
  expectedSessionVersion: number;
  now: Date;
}

export interface MfaRepository {
  findFactor(accountId: string): Promise<MfaFactor | null>;
  /**
   * Grava `step` como último passo usado só se ele for maior que o atual, numa
   * única instrução — de dois usos simultâneos do mesmo código, um perde.
   */
  claimStep(accountId: string, step: number): Promise<boolean>;
  /**
   * Numa transação: incrementa `session_version` se ainda for
   * `expectedSessionVersion`, grava (ou troca) o fator e substitui todos os
   * códigos de recuperação. `false` = token já consumido; nada muda.
   */
  completeEnrollment(input: CompleteEnrollmentInput): Promise<boolean>;
  /**
   * Remove o fator e todos os códigos de recuperação (reset pelo Admin,
   * #295). `false` = a conta não tinha fator; nada muda.
   */
  removeFactor(accountId: string): Promise<boolean>;
  listUnusedRecoveryCodes(accountId: string): Promise<RecoveryCodeRecord[]>;
  /** Marca o código como usado se ainda não estava (atômico). */
  claimRecoveryCode(id: string, usedAt: Date): Promise<boolean>;
}
