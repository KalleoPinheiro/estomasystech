import { describe, expect, it } from 'vitest';
import {
  calculateBmi,
  classifyBmi,
  hasSignificantWeightLoss,
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MAX_WEIGHT_LOSS_PERCENT,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
  MIN_WEIGHT_LOSS_PERCENT,
  normalizeAnamnesisNutrition,
  WEIGHT_LOSS_ALERT_THRESHOLD_PERCENT,
} from '@/domain/clinical/anamnesis-nutrition';
import {
  normalizeAnamnesisStructured,
  parseAnamnesisStructured,
  serializeAnamnesisStructured,
} from '@/domain/clinical/anamnesis-structured';
import { ValidationError } from '@/domain/shared/errors';

describe('Feature: Nutrição na anamnese estruturada (domínio)', () => {
  it('expõe constantes canônicas de limites e alerta ponderal', () => {
    expect(MIN_WEIGHT_KG).toBe(0.5);
    expect(MAX_WEIGHT_KG).toBe(500);
    expect(MIN_HEIGHT_CM).toBe(30);
    expect(MAX_HEIGHT_CM).toBe(250);
    expect(MIN_WEIGHT_LOSS_PERCENT).toBe(0);
    expect(MAX_WEIGHT_LOSS_PERCENT).toBe(100);
    expect(WEIGHT_LOSS_ALERT_THRESHOLD_PERCENT).toBe(5);
  });

  describe('calculateBmi', () => {
    it('calcula IMC arredondado para 1 casa decimal', () => {
      expect(calculateBmi(70, 175)).toBe(22.9);
      expect(calculateBmi(0.5, 30)).toBe(5.6);
      expect(calculateBmi(500, 250)).toBe(80);
    });

    it('retorna null quando peso ou altura são ausentes, não finitos ou fora da faixa', () => {
      expect(calculateBmi(null, 175)).toBeNull();
      expect(calculateBmi(undefined, 175)).toBeNull();
      expect(calculateBmi(70, null)).toBeNull();
      expect(calculateBmi(70, undefined)).toBeNull();
      expect(calculateBmi(Number.NaN, 175)).toBeNull();
      expect(calculateBmi(70, Number.NaN)).toBeNull();
      expect(calculateBmi(Number.POSITIVE_INFINITY, 175)).toBeNull();
      expect(calculateBmi(70, Number.NEGATIVE_INFINITY)).toBeNull();
      expect(calculateBmi(0.49, 175)).toBeNull();
      expect(calculateBmi(500.01, 175)).toBeNull();
      expect(calculateBmi(70, 29.9)).toBeNull();
      expect(calculateBmi(70, 250.1)).toBeNull();
    });
  });

  describe('classifyBmi', () => {
    it('classifica faixas canônicas de IMC', () => {
      expect(classifyBmi(18.4)).toBe('underweight');
      expect(classifyBmi(18.5)).toBe('normal');
      expect(classifyBmi(22.9)).toBe('normal');
      expect(classifyBmi(24.9)).toBe('normal');
      expect(classifyBmi(25)).toBe('overweight');
      expect(classifyBmi(29.9)).toBe('overweight');
      expect(classifyBmi(30)).toBe('obesity');
      expect(classifyBmi(42.3)).toBe('obesity');
    });
  });

  describe('hasSignificantWeightLoss', () => {
    it('identifica perda ponderal significativa apenas a partir de 5%', () => {
      expect(hasSignificantWeightLoss(undefined)).toBe(false);
      expect(hasSignificantWeightLoss(null)).toBe(false);
      expect(hasSignificantWeightLoss(0)).toBe(false);
      expect(hasSignificantWeightLoss(4.9)).toBe(false);
      expect(hasSignificantWeightLoss(-1)).toBe(false);
      expect(hasSignificantWeightLoss(Number.NaN)).toBe(false);
      expect(hasSignificantWeightLoss(Number.POSITIVE_INFINITY)).toBe(false);
      expect(hasSignificantWeightLoss(Number.NEGATIVE_INFINITY)).toBe(false);
      expect(hasSignificantWeightLoss(5)).toBe(true);
      expect(hasSignificantWeightLoss(5.0)).toBe(true);
      expect(hasSignificantWeightLoss(12.5)).toBe(true);
    });
  });

  describe('normalizeAnamnesisNutrition', () => {
    it('retorna undefined para entrada nula, indefinida, vazia ou totalmente nula', () => {
      expect(normalizeAnamnesisNutrition(null)).toBeUndefined();
      expect(normalizeAnamnesisNutrition(undefined)).toBeUndefined();
      expect(normalizeAnamnesisNutrition({})).toBeUndefined();
      expect(
        normalizeAnamnesisNutrition({
          weightKg: null,
          heightCm: null,
          weightLossPercent3m: null,
        }),
      ).toBeUndefined();
      expect(
        normalizeAnamnesisNutrition({
          weightKg: undefined,
          heightCm: undefined,
          weightLossPercent3m: undefined,
        }),
      ).toBeUndefined();
    });

    it('mantém campos parciais válidos e remove campos nulos ou indefinidos', () => {
      expect(normalizeAnamnesisNutrition({ weightKg: 70 })).toEqual({
        weightKg: 70,
      });
      expect(normalizeAnamnesisNutrition({ heightCm: 175 })).toEqual({
        heightCm: 175,
      });
      expect(normalizeAnamnesisNutrition({ weightLossPercent3m: 6.5 })).toEqual(
        {
          weightLossPercent3m: 6.5,
        },
      );
      expect(
        normalizeAnamnesisNutrition({
          weightKg: 0.5,
          heightCm: null,
          weightLossPercent3m: 0,
        }),
      ).toEqual({
        weightKg: 0.5,
        weightLossPercent3m: 0,
      });
      expect(
        normalizeAnamnesisNutrition({
          weightKg: 500,
          heightCm: 250,
          weightLossPercent3m: 100,
        }),
      ).toEqual({
        weightKg: 500,
        heightCm: 250,
        weightLossPercent3m: 100,
      });
    });

    it('rejeita valores fora da faixa ou não finitos com ValidationError', () => {
      for (const badWeight of [
        0.49,
        500.01,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ]) {
        expect(() =>
          normalizeAnamnesisNutrition({ weightKg: badWeight }),
        ).toThrow(ValidationError);
        expect(() =>
          normalizeAnamnesisNutrition({ weightKg: badWeight }),
        ).toThrow('Peso deve estar entre 0,5 e 500 kg');
      }

      for (const badHeight of [
        29.9,
        250.1,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ]) {
        expect(() =>
          normalizeAnamnesisNutrition({ heightCm: badHeight }),
        ).toThrow(ValidationError);
        expect(() =>
          normalizeAnamnesisNutrition({ heightCm: badHeight }),
        ).toThrow('Altura deve estar entre 30 e 250 cm');
      }

      for (const badLoss of [
        -0.1,
        100.1,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ]) {
        expect(() =>
          normalizeAnamnesisNutrition({ weightLossPercent3m: badLoss }),
        ).toThrow(ValidationError);
        expect(() =>
          normalizeAnamnesisNutrition({ weightLossPercent3m: badLoss }),
        ).toThrow('Perda ponderal deve estar entre 0% e 100%');
      }
    });
  });

  describe('Integração com AnamnesisStructured', () => {
    it('preserva nutrition quando comorbidades e medicações estão vazias', () => {
      const normalized = normalizeAnamnesisStructured({
        comorbidities: [],
        healingDelayMedications: [],
        nutrition: { weightKg: 68.5, heightCm: 170, weightLossPercent3m: 5 },
      });

      expect(normalized).toEqual({
        comorbidities: [],
        healingDelayMedications: [],
        nutrition: { weightKg: 68.5, heightCm: 170, weightLossPercent3m: 5 },
      });

      const json = serializeAnamnesisStructured(normalized);
      expect(json).not.toBeNull();
      expect(parseAnamnesisStructured(json)).toEqual(normalized);
    });

    it('retorna null ao limpar nutrition quando listas estão vazias e omite nutrition quando nula com listas preenchidas', () => {
      expect(
        normalizeAnamnesisStructured({
          comorbidities: [],
          healingDelayMedications: [],
          nutrition: { weightKg: null, heightCm: null },
        }),
      ).toBeNull();

      expect(
        serializeAnamnesisStructured({
          comorbidities: [],
          healingDelayMedications: [],
          nutrition: {},
        }),
      ).toBeNull();

      const withComorbidityOnly = normalizeAnamnesisStructured({
        comorbidities: ['dm'],
        nutrition: null,
      });
      expect(withComorbidityOnly).toEqual({
        comorbidities: ['dm'],
        healingDelayMedications: [],
      });
      expect(Object.hasOwn(withComorbidityOnly ?? {}, 'nutrition')).toBe(false);
    });

    it('rejeita nutrition inválida ao fazer parse de JSON', () => {
      expect(() =>
        parseAnamnesisStructured(
          JSON.stringify({
            comorbidities: [],
            healingDelayMedications: [],
            nutrition: { weightKg: 0 },
          }),
        ),
      ).toThrow(ValidationError);
    });
  });
});
