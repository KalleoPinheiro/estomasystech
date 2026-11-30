import { describe, expect, it } from 'vitest';
import { Supply } from '@/domain/inventory/supply';

const base = { name: 'Espuma', unit: 'un', minQty: 0, priceCents: 900 };

describe('Feature: versão do insumo (#1016)', () => {
  it('insumo novo nasce na versão 0 e editar não muda a versão', () => {
    const supply = Supply.create(base);
    expect(supply.version).toBe(0);
    expect(supply.update({ name: 'Espuma com prata' }).version).toBe(0);
    expect(supply.deactivate().version).toBe(0);
  });

  it('estado antigo sem versão é a versão 0; com versão, a mantém', () => {
    const state = {
      ...base,
      id: 's1',
      stockQty: 0,
      active: true,
      createdAt: new Date(),
    };
    expect(Supply.restore(state).version).toBe(0);
    expect(Supply.restore({ ...state, version: 4 }).version).toBe(4);
  });
});
