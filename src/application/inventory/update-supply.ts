import type { SupplyRepository } from '@/domain/inventory/inventory-repositories';
import {
  SUPPLY_EDIT_CONFLICT_MESSAGE,
  type Supply,
  type SupplyProps,
} from '@/domain/inventory/supply';
import { ConflictError, NotFoundError } from '@/domain/shared/errors';

export interface UpdateSupplyInput extends Partial<SupplyProps> {
  id: string;
  active?: boolean;
  /**
   * Versão que a tela abriu (#1016). Diferente da gravada: outra pessoa editou
   * no meio e a edição é recusada. Ausente: confere só contra a leitura.
   */
  expectedVersion?: number;
}

export class UpdateSupply {
  constructor(private readonly supplies: SupplyRepository) {}

  async execute(input: UpdateSupplyInput): Promise<Supply> {
    const supply = await this.supplies.findById(input.id);
    if (!supply) {
      throw new NotFoundError('Insumo', input.id);
    }
    const expectedVersion = input.expectedVersion ?? supply.version;
    if (supply.version !== expectedVersion) {
      throw new ConflictError(SUPPLY_EDIT_CONFLICT_MESSAGE);
    }
    let updated = supply.update(input);
    if (input.active !== undefined) {
      updated = input.active ? updated.reactivate() : updated.deactivate();
    }
    const saved = await this.supplies.updateIfVersion(updated, expectedVersion);
    if (!saved) {
      throw new ConflictError(SUPPLY_EDIT_CONFLICT_MESSAGE);
    }
    return saved;
  }
}
