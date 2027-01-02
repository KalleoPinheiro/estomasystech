import type { AccessRequest } from './access-request';

/** Pedidos de acesso: dado de plataforma, sem empresa. */
export interface AccessRequestRepository {
  /** Grava um pedido novo. Lança se já houver um aberto com o mesmo e-mail. */
  create(request: AccessRequest): Promise<void>;
  /**
   * Grava o pedido novo no lugar do não confirmado com o mesmo e-mail, cujo
   * link deixa de valer. `false` = esse e-mail já tem pedido à espera de
   * decisão, e nada mudou.
   */
  replacePending(request: AccessRequest): Promise<boolean>;
  /** O pedido não confirmado dono deste link, se o link ainda vale. */
  findPendingByConfirmation(
    confirmationHash: string,
    now: Date,
  ): Promise<AccessRequest | null>;
  findById(id: string): Promise<AccessRequest | null>;
  /** Os que o operador vê: confirmados e decididos, do mais antigo ao mais novo. */
  findVisible(): Promise<AccessRequest[]>;
  countConfirmed(): Promise<number>;
  /**
   * Grava a mudança só se o pedido ainda estiver em `from`. `false` = outra
   * ação mudou o pedido antes, e nada foi gravado.
   */
  saveTransition(
    request: AccessRequest,
    from: 'pending' | 'confirmed',
  ): Promise<boolean>;
  /**
   * Roda `work` com a fila só para ele: outra confirmação espera a vez. Erro
   * lançado desfaz tudo o que `work` gravou.
   */
  exclusively<T>(
    work: (requests: AccessRequestRepository) => Promise<T>,
  ): Promise<T>;
  /** Outro pedido à espera de decisão tem o mesmo CPF deste? */
  hasOtherConfirmedWithSameCpf(request: AccessRequest): Promise<boolean>;
  delete(id: string): Promise<void>;
  /** Apaga os vencidos e devolve quantos saíram. */
  deleteExpired(cutoffs: { pending: Date; settled: Date }): Promise<number>;
}
