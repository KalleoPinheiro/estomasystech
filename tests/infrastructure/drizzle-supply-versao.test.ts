import { drizzle } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { Supply } from '@/domain/inventory/supply';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleSupplyRepository } from '@/infrastructure/persistence/drizzle/drizzle-inventory-repositories';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { createPgliteFromTemplate } from '../support/pglite-template';

describe('Feature: trava otimista na edição do insumo (#1016)', () => {
  let db: AppDb;
  let repo: DrizzleSupplyRepository;

  beforeAll(async () => {
    const client = await createPgliteFromTemplate();
    db = drizzle(client, { schema }) as unknown as AppDb;
    repo = new DrizzleSupplyRepository(db, 'legacy-clinic');
  });

  it('grava com a versão certa, sobe a versão e recusa a versão velha', async () => {
    const supply = Supply.create({
      name: 'Hidrocoloide',
      unit: 'un',
      minQty: 1,
      priceCents: 1500,
    });
    await repo.save(supply);
    await repo.adjustStock(supply.id, 6);

    const saved = await repo.updateIfVersion(
      supply.update({ priceCents: 1800, category: 'cobertura' }).deactivate(),
      0,
    );
    expect(saved?.version).toBe(1);
    expect(saved?.priceCents).toBe(1800);
    expect(saved?.category).toBe('cobertura');
    expect(saved?.isActive).toBe(false);
    // O saldo gravado fica: a edição não o sobrescreve com o lido.
    expect(saved?.stockQty).toBe(6);

    const stale = await repo.updateIfVersion(
      supply.update({ name: 'Por cima' }),
      0,
    );
    expect(stale).toBeNull();
    const stored = await repo.findById(supply.id);
    expect(stored?.name).toBe('Hidrocoloide');
    expect(stored?.version).toBe(1);
  });

  it('não edita insumo de outra empresa', async () => {
    const supply = Supply.create({
      name: 'Gaze',
      unit: 'pct',
      minQty: 0,
      priceCents: 300,
    });
    await repo.save(supply);
    const otherClinic = new DrizzleSupplyRepository(db, 'outra-clinica');
    expect(
      await otherClinic.updateIfVersion(supply.update({ name: 'X' }), 0),
    ).toBeNull();
  });

  it('papel de sistema não edita', async () => {
    const system = new DrizzleSupplyRepository(db, null);
    await expect(
      system.updateIfVersion(
        Supply.create({ name: 'A', unit: 'un', minQty: 0, priceCents: 0 }),
        0,
      ),
    ).rejects.toThrow('Papel de sistema não pode editar insumo');
  });
});
