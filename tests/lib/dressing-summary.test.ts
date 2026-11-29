import { describe, expect, it } from 'vitest';
import type { DressingContent } from '@/domain/clinical/dressing-record';
import {
  dressingSummariesFor,
  dressingSummaryText,
} from '@/lib/dressing-summary';

const content = (extra: Partial<DressingContent> = {}): DressingContent => ({
  painBefore: null,
  removal: null,
  cleansingMethod: null,
  cleansingSolution: null,
  debridementType: null,
  debridementResult: null,
  adjuvantTherapy: null,
  periwoundProtection: null,
  primaryCover: 'Alginato',
  secondaryCover: null,
  fixation: null,
  guidance: null,
  painAfter: null,
  nextChangeOn: '2026-12-02',
  laser: null,
  ...extra,
});

describe('Feature: resumo do curativo na evolução (#963, T7)', () => {
  it('Dado só a cobertura primária, Quando resume, Então traz a cobertura e a próxima troca', () => {
    expect(dressingSummaryText(content())).toBe(
      'Alginato · próxima troca 02/12/2026',
    );
  });

  it('Dado cobertura secundária e laser, Quando resume, Então inclui os dois', () => {
    expect(
      dressingSummaryText(
        content({
          secondaryCover: 'Espuma',
          laser: {
            bed: null,
            edge: null,
            periwound: null,
            pdt: false,
            ilib: true,
          },
        }),
      ),
    ).toBe('Alginato + Espuma com laser · próxima troca 02/12/2026');
  });

  it('Dado conteúdo anonimizado, Quando resume, Então não há resumo', () => {
    expect(dressingSummaryText(null)).toBeNull();
  });

  it('Dado curativos de várias consultas, Quando filtra pela consulta da evolução, Então traz só os dela, sem os anonimizados', () => {
    const records = [
      { appointmentId: 'apt-1', content: content() },
      {
        appointmentId: 'apt-2',
        content: content({ primaryCover: 'Hidrogel' }),
      },
      { appointmentId: 'apt-1', content: null },
    ];

    expect(dressingSummariesFor(records, 'apt-1')).toEqual([
      'Alginato · próxima troca 02/12/2026',
    ]);
    expect(dressingSummariesFor(records, null)).toEqual([]);
  });
});
