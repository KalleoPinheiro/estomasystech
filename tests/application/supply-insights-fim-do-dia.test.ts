import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateSupply } from '@/application/inventory/create-supply';
import { GetSupplyInsights } from '@/application/inventory/get-supply-insights';
import { RegisterStockMovement } from '@/application/inventory/register-stock-movement';
import {
  InMemoryStockMovementRepository,
  InMemorySupplyBatchRepository,
  InMemorySupplyRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-inventory-repositories';

/** Validade é data civil (#1044): o lote vale até o fim do dia no fuso da clínica. */
const VALIDADE_01_08 = new Date('2026-08-01T00:00:00.000Z');
const sp = (iso: string) => new Date(`${iso}-03:00`);

describe('Feature: aviso de validade conta até o fim do dia (#1044)', () => {
  let supplies: InMemorySupplyRepository;
  let movements: InMemoryStockMovementRepository;
  let batches: InMemorySupplyBatchRepository;

  beforeEach(async () => {
    vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
    supplies = new InMemorySupplyRepository();
    movements = new InMemoryStockMovementRepository();
    batches = new InMemorySupplyBatchRepository();
    const supply = await new CreateSupply(supplies).execute({
      name: 'Alginato',
      unit: 'un',
      minQty: 1,
      priceCents: 1000,
    });
    await new RegisterStockMovement(
      supplies,
      movements,
      undefined,
      batches,
    ).execute({
      supplyId: supply.id,
      type: 'in',
      quantity: 3,
      reason: 'Compra',
      batchLabel: 'L1',
      expiresAt: VALIDADE_01_08,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const insightsAt = (now: Date) =>
    new GetSupplyInsights(supplies, movements, batches).execute(now);

  it('Dado validade 01/08, Quando são 02/07 às 23h em SP, Então ainda não entra no aviso de 30 dias', async () => {
    const insights = await insightsAt(sp('2026-07-02T23:00:00'));
    expect(insights.expiringBatches).toHaveLength(0);
  });

  it('Dado validade 01/08, Quando é 01/08 às 22h em SP, Então avisa como a vencer, não vencido', async () => {
    const insights = await insightsAt(sp('2026-08-01T22:00:00'));
    expect(insights.expiringBatches).toHaveLength(1);
    expect(insights.expiringBatches[0].isExpired).toBe(false);
  });

  it('Dado validade 01/08, Quando é 02/08 em SP, Então aparece vencido', async () => {
    const insights = await insightsAt(sp('2026-08-02T08:00:00'));
    expect(insights.expiringBatches[0].isExpired).toBe(true);
  });
});
