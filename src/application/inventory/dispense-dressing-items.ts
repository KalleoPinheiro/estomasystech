import type { DressingItem } from '@/domain/clinical/dressing-record';
import type { SupplyRepository } from '@/domain/inventory/inventory-repositories';
import { InsufficientStockError } from '@/domain/shared/errors';
import type { RegisterStockMovement } from './register-stock-movement';

export const DRESSING_REASON = 'Curativo';

/** O que o curativo baixa: a consulta e os insumos usados nas etapas. */
export interface DressingDispenseInput {
  appointmentId: string;
  items: readonly DressingItem[];
}

/** Soma o mesmo insumo usado em etapas diferentes numa saída só. */
const totalsBySupply = (items: readonly DressingItem[]) => {
  const totals = new Map<string, number>();
  for (const item of items) {
    totals.set(item.supplyId, (totals.get(item.supplyId) ?? 0) + item.quantity);
  }
  return totals;
};

/**
 * Baixa no estoque dos insumos do curativo (#963, T5). D1 (Kalléo, 2026-11-23):
 * tudo o que foi usado na consulta sai do estoque, então o curativo baixa além
 * do kit, que segue baixando na conclusão. Roda na mesma transação do registro,
 * que é criado uma vez só: a baixa não se repete. Como o kit (O2.4), nunca
 * bloqueia o registro: insumo inativo ou sem saldo vira aviso e os demais seguem.
 */
export class DispenseDressingItems {
  constructor(
    private readonly supplies: SupplyRepository,
    private readonly register: RegisterStockMovement,
  ) {}

  async execute(input: DressingDispenseInput): Promise<string[]> {
    const warnings: string[] = [];
    for (const [supplyId, quantity] of totalsBySupply(input.items)) {
      const warning = await this.dispense(
        supplyId,
        quantity,
        input.appointmentId,
      );
      if (warning) warnings.push(warning);
    }
    return warnings;
  }

  private async dispense(
    supplyId: string,
    quantity: number,
    appointmentId: string,
  ): Promise<string | null> {
    const supply = await this.supplies.findById(supplyId);
    if (!supply?.isActive) {
      return `Insumo do curativo indisponível (${supplyId})`;
    }
    if (supply.stockQty < quantity) {
      return `Estoque insuficiente de ${supply.name}: precisa ${quantity}, há ${supply.stockQty}`;
    }
    try {
      await this.register.execute({
        supplyId,
        type: 'out',
        quantity,
        reason: DRESSING_REASON,
        appointmentId,
      });
      return null;
    } catch (error) {
      // Corrida com outra baixa: a condição do banco recusou, sem gravar nada.
      if (error instanceof InsufficientStockError) return error.message;
      throw error;
    }
  }
}
