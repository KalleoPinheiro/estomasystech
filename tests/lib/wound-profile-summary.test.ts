import { describe, expect, it } from 'vitest';
import { WOUND_ETIOLOGIES } from '@/domain/clinical/wound-profile';
import {
  formatEvolutionTime,
  WOUND_CHRONICITY_LABELS,
  WOUND_ETIOLOGY_LABELS,
} from '@/lib/format';
import { conditionSchema } from '@/lib/patient-record-schemas';
import { woundNumbers, woundProfileSummary } from '@/lib/wound-profile-summary';

const NOW = new Date('2026-11-29T12:00:00Z');

describe('Feature: Perfil da ferida na tela e no relatório (#959)', () => {
  describe('Cenário: rótulos', () => {
    it('Dado cada etiologia do domínio, Então há rótulo em pt-BR', () => {
      expect(Object.keys(WOUND_ETIOLOGY_LABELS)).toEqual([...WOUND_ETIOLOGIES]);
      expect(WOUND_ETIOLOGY_LABELS.incontinence_dermatitis).toBe(
        'Dermatite associada à incontinência (DAI)',
      );
      expect(WOUND_CHRONICITY_LABELS).toEqual({
        acute: 'Aguda',
        chronic: 'Crônica',
      });
    });
  });

  describe('Cenário: tempo de evolução legível', () => {
    it.each([
      [null, null],
      [0, '0 dias'],
      [1, '1 dia'],
      [59, '59 dias'],
      [60, '2 meses'],
      [729, '24 meses'],
      [719, '23 meses'],
      [730, '2 anos'],
    ])('Dado %s dias, Então mostra %s', (days, expected) => {
      expect(formatEvolutionTime(days)).toBe(expected);
    });
  });

  describe('Cenário: numeração das feridas', () => {
    it('Dado feridas e estomias fora de ordem, Então numera só as feridas pela data de cadastro', () => {
      const numbers = woundNumbers([
        { id: 'b', kind: 'wound', createdAt: '2026-03-01T00:00:00.000Z' },
        { id: 's', kind: 'stoma', createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'a', kind: 'wound', createdAt: '2026-02-01T00:00:00.000Z' },
      ]);

      expect(numbers.get('a')).toBe(1);
      expect(numbers.get('b')).toBe(2);
      expect(numbers.has('s')).toBe(false);
    });
  });

  describe('Cenário: resumo do perfil', () => {
    it('Dado perfil completo com início, Então lista etiologia, cronicidade, recidiva e evolução', () => {
      expect(
        woundProfileSummary(
          {
            etiology: 'venous',
            chronicity: 'chronic',
            recurrent: true,
            startedAt: '2026-08-31T12:00:00.000Z',
          },
          NOW,
        ),
      ).toEqual([
        'Úlcera venosa',
        'Crônica',
        'Recidiva',
        'evolução de 3 meses',
      ]);
    });

    it('Dado condição antiga sem perfil nem início, Então o resumo é vazio', () => {
      expect(
        woundProfileSummary({ startedAt: null, recurrent: false }, NOW),
      ).toEqual([]);
    });

    it('Dado sem a data de referência, Então usa o momento atual', () => {
      expect(
        woundProfileSummary({
          startedAt: new Date().toISOString(),
          etiology: 'burn',
        }),
      ).toEqual(['Queimadura', 'evolução de 0 dias']);
    });
  });

  describe('Cenário: corpo da nova condição', () => {
    it('Dado perfil válido, Quando validar, Então aceita', () => {
      const body = conditionSchema.parse({
        kind: 'wound',
        title: 'Ferida',
        etiology: 'skin_tear',
        chronicity: 'acute',
        recurrent: false,
      });
      expect(body.etiology).toBe('skin_tear');
    });

    it('Dado etiologia fora da lista, Quando validar, Então recusa', () => {
      expect(
        conditionSchema.safeParse({
          kind: 'wound',
          title: 'Ferida',
          etiology: 'ulcera',
        }).success,
      ).toBe(false);
    });
  });
});
