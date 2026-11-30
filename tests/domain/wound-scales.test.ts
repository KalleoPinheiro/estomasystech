import { describe, expect, it } from 'vitest';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import {
  applicableScaleFields,
  BRADEN_FIELDS,
  BRADEN_ITEMS,
  bradenRisk,
  bradenScore,
  normalizeWoundScales,
  RESVECH_FIELDS,
  RESVECH_INFECTION_SIGNS,
  RESVECH_ITEMS,
  resvechDimensionFromArea,
  resvechScore,
  validateWoundScales,
} from '@/domain/clinical/wound-scales';
import { ValidationError } from '@/domain/shared/errors';

const fullBraden = {
  bradenSensory: 3,
  bradenMoisture: 2,
  bradenActivity: 2,
  bradenMobility: 3,
  bradenNutrition: 2,
  bradenFriction: 1,
};

const fullResvech = {
  resvechDimension: 3,
  resvechDepth: 2,
  resvechEdges: 1,
  resvechTissue: 3,
  resvechExudate: 2,
};

describe('Feature: escala de Braden (#962)', () => {
  it('Dado os seis itens, Então a lista de campos é a da escala', () => {
    expect(BRADEN_FIELDS).toEqual([
      'bradenSensory',
      'bradenMoisture',
      'bradenActivity',
      'bradenMobility',
      'bradenNutrition',
      'bradenFriction',
    ]);
    expect(BRADEN_ITEMS.map(([, , max]) => max)).toEqual([4, 4, 4, 4, 4, 3]);
  });

  it.each(BRADEN_ITEMS.map(([key, label, max]) => [key, label, max] as const))(
    'Dado %s, Então aceita de 1 ao máximo e recusa fora disso',
    (key, label, max) => {
      expect(() => validateWoundScales({ [key]: 1 })).not.toThrow();
      expect(() => validateWoundScales({ [key]: max })).not.toThrow();
      for (const bad of [0, max + 1, 1.5]) {
        expect(() => validateWoundScales({ [key]: bad })).toThrow(
          new ValidationError(`Braden: ${label} deve ser de 1 a ${max}`),
        );
      }
    },
  );

  it('Dado os seis itens, Então o escore é a soma', () => {
    expect(bradenScore(fullBraden)).toBe(13);
    expect(bradenScore({ ...fullBraden, bradenFriction: 3 })).toBe(15);
  });

  it('Dado um item faltando, Então não há escore', () => {
    const { bradenFriction: _, ...partial } = fullBraden;
    expect(bradenScore(partial)).toBeNull();
    expect(bradenScore({ ...fullBraden, bradenSensory: null })).toBeNull();
    expect(bradenScore({})).toBeNull();
  });

  it.each([
    [6, 'very_high'],
    [9, 'very_high'],
    [10, 'high'],
    [12, 'high'],
    [13, 'moderate'],
    [14, 'moderate'],
    [15, 'mild'],
    [18, 'mild'],
    [19, 'none'],
    [23, 'none'],
  ] as const)('Dado Braden %i, Então o risco é %s', (score, risk) => {
    expect(bradenRisk(score)).toBe(risk);
  });

  it('Dado escore nulo ou fora da escala, Então não há faixa', () => {
    expect(bradenRisk(null)).toBeNull();
    expect(bradenRisk(24)).toBeNull();
  });
});

describe('Feature: escala RESVECH 2.0 (#962)', () => {
  it('Dado os itens, Então a lista de campos inclui os sinais de infecção', () => {
    expect(RESVECH_FIELDS).toEqual([
      'resvechDimension',
      'resvechDepth',
      'resvechEdges',
      'resvechTissue',
      'resvechExudate',
      'resvechInfectionSigns',
    ]);
    expect(RESVECH_ITEMS.map(([, , max]) => max)).toEqual([6, 4, 4, 4, 4]);
    expect(RESVECH_INFECTION_SIGNS).toHaveLength(14);
  });

  it.each(RESVECH_ITEMS.map(([key, label, max]) => [key, label, max] as const))(
    'Dado %s, Então aceita de 0 ao máximo e recusa fora disso',
    (key, label, max) => {
      expect(() => validateWoundScales({ [key]: 0 })).not.toThrow();
      expect(() => validateWoundScales({ [key]: max })).not.toThrow();
      for (const bad of [-1, max + 1, 0.5]) {
        expect(() => validateWoundScales({ [key]: bad })).toThrow(
          new ValidationError(`RESVECH: ${label} deve ser de 0 a ${max}`),
        );
      }
    },
  );

  it('Dado sinal desconhecido, Então recusa listando os inválidos', () => {
    expect(() =>
      validateWoundScales({
        resvechInfectionSigns: 'odor,febre,dor_forte',
      }),
    ).toThrow(
      new ValidationError(
        'RESVECH: sinais de infecção inválidos: febre, dor_forte',
      ),
    );
    expect(() =>
      validateWoundScales({
        resvechInfectionSigns: RESVECH_INFECTION_SIGNS.join(','),
      }),
    ).not.toThrow();
    expect(() => validateWoundScales({})).not.toThrow();
  });

  it('Dado os cinco itens e sinais, Então o escore soma itens e conta os sinais', () => {
    // Exsudato na opção 2 (molhado) vale 1 ponto (#1060).
    expect(resvechScore(fullResvech)).toBe(10);
    expect(
      resvechScore({
        ...fullResvech,
        resvechInfectionSigns: 'odor,biofilm_tissue',
      }),
    ).toBe(12);
    expect(resvechScore({ ...fullResvech, resvechInfectionSigns: '' })).toBe(
      10,
    );
  });

  it('Dado itens no mínimo e exsudato úmido, Então o escore é zero', () => {
    expect(
      resvechScore({
        resvechDimension: 0,
        resvechDepth: 0,
        resvechEdges: 0,
        resvechTissue: 0,
        resvechExudate: 1,
      }),
    ).toBe(0);
  });

  it('Dado item faltando, Então não há escore, mesmo com sinais', () => {
    expect(
      resvechScore({
        ...fullResvech,
        resvechExudate: null,
        resvechInfectionSigns: 'odor',
      }),
    ).toBeNull();
  });

  it.each([
    [null, null],
    [0, 0],
    [-5, 0],
    [1, 1],
    [399, 1],
    [400, 2],
    [1599, 2],
    [1600, 3],
    [3599, 3],
    [3600, 4],
    [6399, 4],
    [6400, 5],
    [9999, 5],
    [10000, 6],
    [50000, 6],
  ] as const)(
    'Dado área de %s mm², Então a dimensão sugerida é %s',
    (area, score) => {
      expect(resvechDimensionFromArea(area)).toBe(score);
    },
  );
});

describe('Feature: escalas na avaliação (#962)', () => {
  it('Dado normalização, Então grava nulo no que não veio e lista vazia vira nulo', () => {
    const normalized = normalizeWoundScales({
      bradenSensory: 2,
      resvechInfectionSigns: ' , ',
    });
    expect(normalized).toEqual({
      bradenSensory: 2,
      bradenMoisture: null,
      bradenActivity: null,
      bradenMobility: null,
      bradenNutrition: null,
      bradenFriction: null,
      resvechDimension: null,
      resvechDepth: null,
      resvechEdges: null,
      resvechTissue: null,
      resvechExudate: null,
      resvechInfectionSigns: null,
    });
    expect(
      normalizeWoundScales({ resvechInfectionSigns: 'odor, hypergranulation' })
        .resvechInfectionSigns,
    ).toBe('odor,hypergranulation');
  });

  it('Dado estomia, Então descarta a RESVECH e mantém a Braden', () => {
    const props = {
      ...fullBraden,
      ...fullResvech,
      resvechInfectionSigns: 'odor',
      notes: 'x',
    };
    const stoma = applicableScaleFields('stoma', props);
    expect(stoma).toEqual({ ...fullBraden, notes: 'x' });
    expect(props.resvechDepth).toBe(2);
    expect(applicableScaleFields('wound', props)).toBe(props);
  });

  it('Dado avaliação com as escalas, Então a entidade expõe itens e escores', () => {
    const assessment = ConditionAssessment.create({
      conditionId: 'c1',
      ...fullBraden,
      ...fullResvech,
      resvechInfectionSigns: 'odor',
    });
    expect(assessment.bradenScore).toBe(13);
    expect(assessment.resvechScore).toBe(11);
    expect(assessment.scales).toMatchObject({
      ...fullBraden,
      ...fullResvech,
      resvechInfectionSigns: 'odor',
    });
  });

  it('Dado item inválido, Então a avaliação não é criada', () => {
    expect(() =>
      ConditionAssessment.create({ conditionId: 'c1', bradenFriction: 4 }),
    ).toThrow('Braden: Fricção e cisalhamento deve ser de 1 a 3');
  });

  it('Dado avaliação antiga sem escalas, Então os escores são nulos', () => {
    const assessment = ConditionAssessment.create({ conditionId: 'c1' });
    expect(assessment.bradenScore).toBeNull();
    expect(assessment.resvechScore).toBeNull();
  });
});
