import { describe, expect, it } from 'vitest';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import { toAssessmentDto } from '@/lib/dto';
import {
  bradenLabel,
  isBradenHighRisk,
  resvechLabel,
  scalesSummary,
} from '@/lib/wound-scales-summary';

const braden = {
  bradenSensory: 2,
  bradenMoisture: 2,
  bradenActivity: 2,
  bradenMobility: 2,
  bradenNutrition: 2,
  bradenFriction: 2,
};
const resvech = {
  resvechDimension: 2,
  resvechDepth: 2,
  resvechEdges: 2,
  resvechTissue: 2,
  resvechExudate: 2,
};

const dto = (props: Record<string, unknown>) =>
  toAssessmentDto(ConditionAssessment.create({ conditionId: 'c1', ...props }));

describe('Feature: DTO das escalas (#962)', () => {
  it('Dado avaliação sem escalas, Então o DTO não traz os blocos', () => {
    const value = dto({});
    expect(value).not.toHaveProperty('braden');
    expect(value).not.toHaveProperty('resvech');
  });

  it('Dado as duas escalas completas, Então traz itens, escore e faixa', () => {
    const value = dto({ ...braden, ...resvech, resvechInfectionSigns: 'odor' });
    expect(value.braden).toEqual({ items: braden, score: 12, risk: 'high' });
    expect(value.resvech).toEqual({
      items: resvech,
      infectionSigns: ['odor'],
      score: 11,
    });
  });

  it('Dado só sinais de infecção, Então traz a RESVECH incompleta', () => {
    expect(dto({ resvechInfectionSigns: 'odor' }).resvech).toEqual({
      items: {},
      infectionSigns: ['odor'],
      score: null,
    });
  });

  it('Dado Braden parcial, Então traz só os itens preenchidos e sem escore', () => {
    expect(dto({ bradenSensory: 3 }).braden).toEqual({
      items: { bradenSensory: 3 },
      score: null,
      risk: null,
    });
  });
});

describe('Feature: resumo das escalas na série (#962)', () => {
  it('Dado as duas escalas, Então resume RESVECH e Braden com a faixa', () => {
    const value = dto({ ...braden, ...resvech });
    expect(bradenLabel(value)).toBe('Braden 12 (risco alto)');
    expect(resvechLabel(value)).toBe('RESVECH 10');
    expect(scalesSummary(value)).toBe('RESVECH 10 · Braden 12 (risco alto)');
    expect(isBradenHighRisk(value)).toBe(true);
  });

  it.each([
    [1, 'Braden 7 (risco muito alto)', true],
    [3, 'Braden 17 (risco baixo)', false],
  ] as const)('Dado itens em %i, Então mostra %s', (item, label, high) => {
    const value = dto({
      ...Object.fromEntries(Object.keys(braden).map((key) => [key, item])),
      bradenFriction: 2,
    });
    expect(bradenLabel(value)).toBe(label);
    expect(isBradenHighRisk(value)).toBe(high);
  });

  it('Dado Braden moderada, Então não destaca', () => {
    const value = dto({ ...braden, bradenSensory: 4 });
    expect(bradenLabel(value)).toBe('Braden 14 (risco moderado)');
    expect(isBradenHighRisk(value)).toBe(false);
  });

  it('Dado escalas incompletas, Então avisa sem escore', () => {
    const value = dto({ bradenSensory: 2, resvechDepth: 1 });
    expect(scalesSummary(value)).toBe('RESVECH incompleta · Braden incompleta');
    expect(isBradenHighRisk(value)).toBe(false);
  });

  it('Dado escore sem faixa, Então mostra só o número', () => {
    expect(bradenLabel({ braden: { items: {}, score: 30, risk: null } })).toBe(
      'Braden 30',
    );
  });

  it('Dado nenhuma escala, Então não há resumo', () => {
    const value = dto({});
    expect(bradenLabel(value)).toBeNull();
    expect(resvechLabel(value)).toBeNull();
    expect(scalesSummary(value)).toBeNull();
    expect(isBradenHighRisk(value)).toBe(false);
  });

  it('Dado só a RESVECH, Então o resumo traz só ela', () => {
    expect(scalesSummary(dto(resvech))).toBe('RESVECH 10');
  });
});
