import type { AccessRequest } from './access-request';

/** Pedidos de acesso: dado de plataforma, sem empresa. */
export interface AccessRequestRepository {
  /** Grava um pedido novo. Lança se já houver um aberto com o mesmo e-mail. */
  create(request: AccessRequest): Promise<void>;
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
  /** Apaga os vencidos e devolve quantos saíram. */
  deleteExpired(cutoffs: { pending: Date; settled: Date }): Promise<number>;
}
