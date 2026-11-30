import { describe, expect, it } from 'vitest';
import { conditionProfileLines } from '@/lib/condition-profile-lines';

const NOW = new Date('2026-11-30T12:00:00Z');

const base = {
  startedAt: '2026-10-05',
  etiology: null,
  chronicity: null,
  recurrent: false,
  surgeryUrgency: null,
  preopMarking: null,
  permanence: null,
  construction: null,
  quadrant: null,
} as const;

describe('Feature: linha de perfil do relatório pelo tipo da condição (#1056)', () => {
  it('Dado estomia com data de início e perfil, Então uma linha "Estomia" traz o perfil e o tempo, sem "Ferida"', () => {
    const lines = conditionProfileLines(
      {
        ...base,
        kind: 'stoma',
        permanence: 'temporary',
        surgeryUrgency: 'urgent',
        preopMarking: false,
      },
      NOW,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]?.label).toBe('Estomia');
    expect(lines[0]?.parts.at(-1)).toBe('evolução de 56 dias');
    expect(lines[0]?.parts).toContain('sem demarcação pré-operatória');
    expect(lines.some((line) => line.label === 'Ferida')).toBe(false);
  });

  it('Dado estomia só com data de início, Então a linha "Estomia" traz só o tempo', () => {
    expect(conditionProfileLines({ ...base, kind: 'stoma' }, NOW)).toEqual([
      { label: 'Estomia', parts: ['evolução de 56 dias'] },
    ]);
  });

  it('Dado ferida, Então a linha segue rotulada "Ferida"', () => {
    expect(
      conditionProfileLines(
        { ...base, kind: 'wound', chronicity: 'chronic' },
        NOW,
      ),
    ).toEqual([{ label: 'Ferida', parts: ['Crônica', 'evolução de 56 dias'] }]);
  });

  it('Dado condição sem nenhum dado de perfil, Então não há linha', () => {
    expect(
      conditionProfileLines({ ...base, kind: 'stoma', startedAt: null }, NOW),
    ).toEqual([]);
  });

  it('Dado tipo sem rótulo conhecido, Então usa o próprio código', () => {
    expect(
      conditionProfileLines({ ...base, kind: 'other' as 'wound' }, NOW)[0]
        ?.label,
    ).toBe('other');
  });
});
