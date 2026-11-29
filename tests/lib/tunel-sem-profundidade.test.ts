import { describe, expect, it } from 'vitest';
import type { AssessmentDto } from '@/lib/dto';
import { woundExtrasSummary } from '@/lib/wound-time-summary';

const base = { id: 'a1', createdAt: '2026-11-29T00:00:00.000Z' };

describe('Feature: posição do túnel sem profundidade (#1047)', () => {
  it('Dado só a posição do túnel, Então mostra a posição e avisa que a profundidade não foi medida', () => {
    expect(
      woundExtrasSummary({ ...base, tunnelClock: 6 } as AssessmentDto),
    ).toBe('Túnel às 6h (profundidade não medida)');
  });

  it('Dado a posição com a dor no curativo, Então o túnel entra na linha junto', () => {
    expect(
      woundExtrasSummary({
        ...base,
        tunnelClock: 6,
        painAtDressing: 0,
      } as AssessmentDto),
    ).toBe('Túnel às 6h (profundidade não medida) · Dor no curativo 0/10');
  });

  it('Dado nem profundidade nem posição, Então não há túnel na linha', () => {
    expect(
      woundExtrasSummary({ ...base, painAtDressing: 2 } as AssessmentDto),
    ).toBe('Dor no curativo 2/10');
  });
});
