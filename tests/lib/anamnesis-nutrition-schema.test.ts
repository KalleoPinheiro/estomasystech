import { describe, expect, it } from 'vitest';
import { Anamnesis } from '@/domain/clinical/anamnesis';
import {
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MAX_WEIGHT_LOSS_PERCENT,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
  MIN_WEIGHT_LOSS_PERCENT,
} from '@/domain/clinical/anamnesis-nutrition';
import { BMI_CATEGORY_LABELS } from '@/lib/anamnesis-labels';
import { toAnamnesisDto } from '@/lib/dto/anamnesis';
import {
  anamnesisNutritionSchema,
  anamnesisSchema,
} from '@/lib/patient-record-schemas';

describe('Feature: Schema, rótulos e DTO de nutrição na anamnese', () => {
  it('expõe rótulos em português para todas as categorias de IMC', () => {
    expect(BMI_CATEGORY_LABELS).toEqual({
      underweight: 'Abaixo do peso',
      normal: 'Peso adequado',
      overweight: 'Sobrepeso',
      obesity: 'Obesidade',
    });
  });

  it('valida limites mínimos, máximos e campos nulos/ausentes em anamnesisNutritionSchema', () => {
    expect(
      anamnesisNutritionSchema.parse({
        weightKg: MIN_WEIGHT_KG,
        heightCm: MIN_HEIGHT_CM,
        weightLossPercent3m: MIN_WEIGHT_LOSS_PERCENT,
      }),
    ).toEqual({
      weightKg: MIN_WEIGHT_KG,
      heightCm: MIN_HEIGHT_CM,
      weightLossPercent3m: MIN_WEIGHT_LOSS_PERCENT,
    });

    expect(
      anamnesisNutritionSchema.parse({
        weightKg: MAX_WEIGHT_KG,
        heightCm: MAX_HEIGHT_CM,
        weightLossPercent3m: MAX_WEIGHT_LOSS_PERCENT,
      }),
    ).toEqual({
      weightKg: MAX_WEIGHT_KG,
      heightCm: MAX_HEIGHT_CM,
      weightLossPercent3m: MAX_WEIGHT_LOSS_PERCENT,
    });

    expect(anamnesisNutritionSchema.parse({})).toEqual({});
    expect(
      anamnesisNutritionSchema.parse({
        weightKg: null,
        heightCm: undefined,
        weightLossPercent3m: null,
      }),
    ).toEqual({
      weightKg: null,
      weightLossPercent3m: null,
    });
  });

  it('rejeita valores fora dos limites em anamnesisNutritionSchema e anamnesisSchema', () => {
    expect(() =>
      anamnesisNutritionSchema.parse({ weightKg: MIN_WEIGHT_KG - 0.01 }),
    ).toThrow();
    expect(() =>
      anamnesisNutritionSchema.parse({ weightKg: MAX_WEIGHT_KG + 0.01 }),
    ).toThrow();
    expect(() =>
      anamnesisNutritionSchema.parse({ heightCm: MIN_HEIGHT_CM - 0.1 }),
    ).toThrow();
    expect(() =>
      anamnesisNutritionSchema.parse({ heightCm: MAX_HEIGHT_CM + 0.1 }),
    ).toThrow();
    expect(() =>
      anamnesisNutritionSchema.parse({
        weightLossPercent3m: MIN_WEIGHT_LOSS_PERCENT - 0.1,
      }),
    ).toThrow();
    expect(() =>
      anamnesisNutritionSchema.parse({
        weightLossPercent3m: MAX_WEIGHT_LOSS_PERCENT + 0.1,
      }),
    ).toThrow();

    expect(() =>
      anamnesisSchema.parse({
        structured: { nutrition: { weightKg: 600 } },
      }),
    ).toThrow();
  });

  it('aceita nutrition em anamnesisSchema.parse, incluindo nullish', () => {
    const parsed = anamnesisSchema.parse({
      structured: {
        nutrition: {
          weightKg: 72.5,
          heightCm: 168,
          weightLossPercent3m: 5,
        },
      },
    });
    expect(parsed.structured).toEqual({
      nutrition: {
        weightKg: 72.5,
        heightCm: 168,
        weightLossPercent3m: 5,
      },
    });

    const parsedNullNutrition = anamnesisSchema.parse({
      structured: { nutrition: null },
    });
    expect(parsedNullNutrition.structured).toEqual({ nutrition: null });
  });

  it('mapeia toAnamnesisDto com nutrition isolada, combinada e omite structured quando null', () => {
    const nutritionOnly = Anamnesis.create({
      patientId: 'pac-1',
      structured: {
        nutrition: { weightKg: 70, heightCm: 175, weightLossPercent3m: 6 },
      },
    });
    expect(toAnamnesisDto(nutritionOnly).structured).toEqual({
      comorbidities: [],
      healingDelayMedications: [],
      nutrition: { weightKg: 70, heightCm: 175, weightLossPercent3m: 6 },
    });

    const combined = Anamnesis.create({
      patientId: 'pac-1',
      structured: {
        comorbidities: ['dm'],
        healingDelayMedications: ['corticosteroid'],
        nutrition: { weightKg: 68 },
      },
    });
    expect(toAnamnesisDto(combined).structured).toEqual({
      comorbidities: ['dm'],
      healingDelayMedications: ['corticosteroid'],
      nutrition: { weightKg: 68 },
    });

    const cleared = Anamnesis.create({
      patientId: 'pac-1',
      structured: {
        comorbidities: [],
        healingDelayMedications: [],
        nutrition: {},
      },
    });
    expect(Object.hasOwn(toAnamnesisDto(cleared), 'structured')).toBe(false);
    expect(
      Object.hasOwn(
        toAnamnesisDto(
          Anamnesis.create({ patientId: 'pac-1', structured: null }),
        ),
        'structured',
      ),
    ).toBe(false);
  });
});
