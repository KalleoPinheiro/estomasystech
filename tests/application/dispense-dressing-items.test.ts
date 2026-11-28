import { describe, expect, it, vi } from 'vitest';
import {
  DispenseDressingItems,
  DRESSING_REASON,
} from '@/application/inventory/dispense-dressing-items';
import type { RegisterStockMovement } from '@/application/inventory/register-stock-movement';
import type { DressingItem } from '@/domain/clinical/dressing-record';
import type { SupplyRepository } from '@/domain/inventory/inventory-repositories';
import { Supply } from '@/domain/inventory/supply';
import { InsufficientStockError } from '@/domain/shared/errors';

const supply = (name: string, stock: number) =>
  Supply.create({ name, unit: 'un', minQty: 0, priceCents: 100 }).registerEntry(
    stock,
  );

const setup = (supplies: Supply[], execute = vi.fn(async () => undefined)) => {
  const byId = new Map(supplies.map((s) => [s.id, s]));
  const repo = {
    findById: vi.fn(async (id: string) => byId.get(id) ?? null),
  } as unknown as SupplyRepository;
  const register = { execute } as unknown as RegisterStockMovement;
  return { dispense: new DispenseDressingItems(repo, register), execute };
};

const item = (
  supplyId: string,
  quantity: number,
  role: DressingItem['role'] = 'cobertura_primaria',
): DressingItem => ({ role, supplyId, quantity });

describe('Feature: baixa dos insumos do curativo (#963, T5)', () => {
  it('Dado o mesmo insumo em duas etapas, Quando baixa, Então sai numa saída só ligada à consulta', async () => {
    const gaze = supply('Gaze', 10);
    const { dispense, execute } = setup([gaze]);

    const warnings = await dispense.execute({
      appointmentId: 'apt-1',
      items: [
        item(gaze.id, 2, 'cobertura_secundaria'),
        item(gaze.id, 3, 'fixacao'),
      ],
    });

    expect(warnings).toEqual([]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith({
      supplyId: gaze.id,
      type: 'out',
      quantity: 5,
      reason: DRESSING_REASON,
      appointmentId: 'apt-1',
    });
  });

  it('Dado insumo inativo, inexistente ou sem saldo, Quando baixa, Então avisa e segue com os demais', async () => {
    const ok = supply('Alginato', 4);
    const inactive = supply('Hidrocoloide', 9).deactivate();
    const short = supply('Espuma', 1);
    const { dispense, execute } = setup([ok, inactive, short]);

    const warnings = await dispense.execute({
      appointmentId: 'apt-1',
      items: [
        item(inactive.id, 1),
        item('sumiu', 1, 'solucao'),
        item(short.id, 2, 'protecao'),
        item(ok.id, 4, 'fixacao'),
      ],
    });

    expect(warnings).toEqual([
      `Insumo do curativo indisponível (${inactive.id})`,
      'Insumo do curativo indisponível (sumiu)',
      'Estoque insuficiente de Espuma: precisa 2, há 1',
    ]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ supplyId: ok.id, quantity: 4 }),
    );
  });

  it('Dada outra baixa que levou o saldo no meio, Quando o banco recusa, Então vira aviso sem derrubar o registro', async () => {
    const gaze = supply('Gaze', 5);
    const { dispense } = setup(
      [gaze],
      vi.fn(async () => {
        throw new InsufficientStockError('Estoque insuficiente de "Gaze"');
      }),
    );

    await expect(
      dispense.execute({ appointmentId: 'apt-1', items: [item(gaze.id, 5)] }),
    ).resolves.toEqual(['Estoque insuficiente de "Gaze"']);
  });

  it('Dada falha do banco que não é falta de saldo, Quando baixa, Então o erro propaga', async () => {
    const gaze = supply('Gaze', 5);
    const { dispense } = setup(
      [gaze],
      vi.fn(async () => {
        throw new Error('banco fora do ar');
      }),
    );

    await expect(
      dispense.execute({ appointmentId: 'apt-1', items: [item(gaze.id, 1)] }),
    ).rejects.toThrow('banco fora do ar');
  });
});
