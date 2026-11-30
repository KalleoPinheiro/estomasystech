import { describe, expect, it } from 'vitest';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import {
  applicableScaleFields,
  bradenRisk,
  normalizeWoundScales,
  RESVECH_EXUDATE_POINTS,
  resvechScore,
} from '@/domain/clinical/wound-scales';

const others = {
  resvechDimension: 2,
  resvechDepth: 1,
  resvechEdges: 2,
  resvechTissue: 3,
};

describe('Feature: pontuação do exsudato da RESVECH 2.0 (#1060)', () => {
  it('Dado as cinco opções, Então a pontuação é a do instrumento', () => {
    expect(RESVECH_EXUDATE_POINTS).toEqual([3, 0, 1, 2, 3]);
  });

  it.each([
    [0, 'seco', 11],
    [1, 'úmido', 8],
    [2, 'molhado', 9],
    [3, 'saturado', 10],
    [4, 'com vazamento', 11],
  ] as const)(
    'Dado exsudato na opção %i (%s), Então o escore é %i',
    (option, _label, score) => {
      expect(resvechScore({ ...others, resvechExudate: option })).toBe(score);
    },
  );

  it('Dado opção de exsudato fora da lista, Então não há escore', () => {
    expect(resvechScore({ ...others, resvechExudate: 5 })).toBeNull();
  });

  it('Dado exsudato preenchido e outro item faltando, Então não há escore', () => {
    expect(
      resvechScore({ ...others, resvechTissue: null, resvechExudate: 1 }),
    ).toBeNull();
  });

  it('Dado exsudato faltando, Então não há escore', () => {
    expect(resvechScore(others)).toBeNull();
  });

  it('Dado o pior caso, Então o total é 35', () => {
    expect(
      resvechScore({
        resvechDimension: 6,
        resvechDepth: 4,
        resvechEdges: 4,
        resvechTissue: 4,
        resvechExudate: 4,
        resvechInfectionSigns:
          'increasing_pain,periwound_erythema,periwound_edema,increased_temperature,increasing_exudate,purulent_exudate,friable_tissue,stalled_wound,biofilm_tissue,odor,hypergranulation,increasing_size,satellite_lesions,tissue_pallor',
      }),
    ).toBe(35);
  });
});

describe('Feature: sinal de infecção repetido conta uma vez (#1060)', () => {
  it('Dado sinal repetido, Então soma um ponto por sinal distinto', () => {
    expect(
      resvechScore({
        ...others,
        resvechExudate: 1,
        resvechInfectionSigns: 'odor, odor,hypergranulation',
      }),
    ).toBe(10);
  });

  it('Dado sinal repetido, Então grava uma vez, na ordem em que veio', () => {
    expect(
      normalizeWoundScales({
        resvechInfectionSigns: 'odor,hypergranulation,odor',
      }).resvechInfectionSigns,
    ).toBe('odor,hypergranulation');
  });

  it('Dado avaliação com sinal repetido, Então a entidade conta uma vez', () => {
    const assessment = ConditionAssessment.create({
      conditionId: 'c1',
      ...others,
      resvechExudate: 1,
      resvechInfectionSigns: 'odor,odor',
    });
    expect(assessment.scales.resvechInfectionSigns).toBe('odor');
    expect(assessment.resvechScore).toBe(9);
  });
});

describe('Feature: Braden fora da escala sem faixa (#1060)', () => {
  it.each([
    [5, null],
    [0, null],
    [6, 'very_high'],
  ] as const)('Dado Braden %i, Então a faixa é %s', (score, risk) => {
    expect(bradenRisk(score)).toBe(risk);
  });
});

describe('Feature: tipo sem a RESVECH na estomia (#1060)', () => {
  it('Dado estomia, Então os campos da RESVECH somem do resultado', () => {
    const kept = applicableScaleFields('stoma', {
      bradenFriction: 1,
      resvechDepth: 2,
    });
    expect(kept.resvechDepth).toBeUndefined();
    expect(kept).toEqual({ bradenFriction: 1 });
  });
});
