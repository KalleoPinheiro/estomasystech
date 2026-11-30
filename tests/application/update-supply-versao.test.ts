import { beforeEach, describe, expect, it } from 'vitest';
import { CreateSupply } from '@/application/inventory/create-supply';
import { UpdateSupply } from '@/application/inventory/update-supply';
import { SUPPLY_EDIT_CONFLICT_MESSAGE } from '@/domain/inventory/supply';
import { ConflictError, NotFoundError } from '@/domain/shared/errors';
import { InMemorySupplyRepository } from '@/infrastructure/persistence/in-memory/in-memory-inventory-repositories';

describe('Feature: edição simultânea do insumo (#1016)', () => {
  let supplies: InMemorySupplyRepository;

  beforeEach(() => {
    supplies = new InMemorySupplyRepository();
  });

  const createAlginato = () =>
    new CreateSupply(supplies).execute({
      name: 'Alginato',
      unit: 'un',
      minQty: 2,
      priceCents: 2000,
    });

  it('Dado insumo novo, Quando edita com a versão aberta, Então grava e sobe a versão', async () => {
    const supply = await createAlginato();
    expect(supply.version).toBe(0);

    const saved = await new UpdateSupply(supplies).execute({
      id: supply.id,
      priceCents: 2500,
      expectedVersion: 0,
    });

    expect(saved.version).toBe(1);
    expect(saved.priceCents).toBe(2500);
    const stored = await supplies.findById(supply.id);
    expect(stored?.version).toBe(1);
    expect(stored?.priceCents).toBe(2500);
  });

  it('Dado duas pessoas com a mesma versão aberta, Quando a segunda salva, Então é recusada e a primeira fica', async () => {
    const supply = await createAlginato();
    await new UpdateSupply(supplies).execute({
      id: supply.id,
      name: 'Alginato de cálcio',
      expectedVersion: 0,
    });

    const second = new UpdateSupply(supplies).execute({
      id: supply.id,
      minQty: 9,
      expectedVersion: 0,
    });

    await expect(second).rejects.toThrow(ConflictError);
    await expect(second).rejects.toThrow(SUPPLY_EDIT_CONFLICT_MESSAGE);
    const stored = await supplies.findById(supply.id);
    expect(stored?.name).toBe('Alginato de cálcio');
    expect(stored?.minQty).toBe(2);
    expect(stored?.version).toBe(1);
  });

  it('Dado edição sem versão informada, Quando salva, Então confere só contra a leitura e grava', async () => {
    const supply = await createAlginato();
    await new UpdateSupply(supplies).execute({ id: supply.id, minQty: 3 });

    const saved = await new UpdateSupply(supplies).execute({
      id: supply.id,
      minQty: 4,
    });

    expect(saved.version).toBe(2);
    expect(saved.minQty).toBe(4);
  });

  it('Dado outra gravação entre a leitura e a escrita, Quando salva, Então é recusada', async () => {
    const supply = await createAlginato();
    const original = supplies.updateIfVersion.bind(supplies);
    supplies.updateIfVersion = async (next, expected) => {
      await original(next.update({ name: 'Outra edição' }), expected);
      return original(next, expected);
    };

    await expect(
      new UpdateSupply(supplies).execute({ id: supply.id, minQty: 5 }),
    ).rejects.toThrow(SUPPLY_EDIT_CONFLICT_MESSAGE);
    expect((await supplies.findById(supply.id))?.name).toBe('Outra edição');
  });

  it('Dado edição que desativa, Quando salva, Então mantém o saldo gravado e sobe a versão', async () => {
    const supply = await createAlginato();
    await supplies.adjustStock(supply.id, 7);

    const saved = await new UpdateSupply(supplies).execute({
      id: supply.id,
      active: false,
      expectedVersion: 0,
    });

    expect(saved.isActive).toBe(false);
    expect(saved.stockQty).toBe(7);
    expect(saved.version).toBe(1);
    expect(saved.createdAt).toEqual(supply.createdAt);
  });

  it('Dado insumo inexistente, Quando edita, Então NotFoundError', async () => {
    await expect(
      new UpdateSupply(supplies).execute({ id: 'ghost', expectedVersion: 0 }),
    ).rejects.toThrow(NotFoundError);
  });

  it('Dado id inexistente no repositório, Quando updateIfVersion, Então null', async () => {
    const supply = await createAlginato();
    const other = new InMemorySupplyRepository();
    expect(await other.updateIfVersion(supply, 0)).toBeNull();
  });
});
