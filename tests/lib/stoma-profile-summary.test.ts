import { describe, expect, it } from 'vitest';
import { stomaProfileSummary } from '@/lib/stoma-profile-summary';

describe('Feature: resumo do perfil da estomia (#960)', () => {
  it('Dado perfil completo, Então lista permanência, construção, quadrante, cirurgia e demarcação', () => {
    expect(
      stomaProfileSummary({
        permanence: 'permanent',
        construction: 'end',
        quadrant: 'left_lower',
        surgeryUrgency: 'urgent',
        preopMarking: false,
      }),
    ).toEqual([
      'Definitiva',
      'Terminal',
      'Quadrante inferior esquerdo',
      'Cirurgia de urgência',
      'sem demarcação pré-operatória',
    ]);
  });

  it('Dado demarcação feita, Então diz com demarcação', () => {
    expect(stomaProfileSummary({ preopMarking: true })).toEqual([
      'com demarcação pré-operatória',
    ]);
  });

  it('Dado condição sem perfil, Então o resumo é vazio', () => {
    expect(stomaProfileSummary({})).toEqual([]);
    expect(
      stomaProfileSummary({
        permanence: null,
        construction: null,
        quadrant: null,
        surgeryUrgency: null,
        preopMarking: null,
      }),
    ).toEqual([]);
  });

  it('Dado código desconhecido, Então mostra o próprio código', () => {
    expect(stomaProfileSummary({ quadrant: 'novo' })).toEqual(['novo']);
  });
});
