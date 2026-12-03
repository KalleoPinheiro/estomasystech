import { ValidationError } from '../shared/errors';

export const MIN_WEIGHT_KG = 0.5;
export const MAX_WEIGHT_KG = 500;
export const MIN_HEIGHT_CM = 30;
export const MAX_HEIGHT_CM = 250;
export const MIN_WEIGHT_LOSS_PERCENT = 0;
export const MAX_WEIGHT_LOSS_PERCENT = 100;
export const WEIGHT_LOSS_ALERT_THRESHOLD_PERCENT = 5;

export type BmiCategory = 'underweight' | 'normal' | 'overweight' | 'obesity';

export interface AnamnesisNutrition {
  weightKg?: number;
  heightCm?: number;
  weightLossPercent3m?: number;
}

export interface AnamnesisNutritionInput {
  weightKg?: number | null;
  heightCm?: number | null;
  weightLossPercent3m?: number | null;
}

function isInRange(
  value: number | null | undefined,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

function normalizeMetric(
  value: number | null | undefined,
  min: number,
  max: number,
  message: string,
): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (!isInRange(value, min, max)) {
    throw new ValidationError(message);
  }
  return value;
}

export function calculateBmi(
  weightKg: number | null | undefined,
  heightCm: number | null | undefined,
): number | null {
  if (
    !isInRange(weightKg, MIN_WEIGHT_KG, MAX_WEIGHT_KG) ||
    !isInRange(heightCm, MIN_HEIGHT_CM, MAX_HEIGHT_CM)
  ) {
    return null;
  }
  const heightMeters = heightCm / 100;
  return Math.round((weightKg / (heightMeters * heightMeters)) * 10) / 10;
}

export function classifyBmi(bmi: number): BmiCategory {
  if (bmi < 18.5) {
    return 'underweight';
  }
  if (bmi < 25) {
    return 'normal';
  }
  if (bmi < 30) {
    return 'overweight';
  }
  return 'obesity';
}

export function hasSignificantWeightLoss(
  weightLossPercent3m: number | null | undefined,
): boolean {
  return (
    typeof weightLossPercent3m === 'number' &&
    Number.isFinite(weightLossPercent3m) &&
    weightLossPercent3m >= WEIGHT_LOSS_ALERT_THRESHOLD_PERCENT
  );
}

export function normalizeAnamnesisNutrition(
  input: AnamnesisNutritionInput | null | undefined,
): AnamnesisNutrition | undefined {
  if (!input) {
    return undefined;
  }

  const weightKg = normalizeMetric(
    input.weightKg,
    MIN_WEIGHT_KG,
    MAX_WEIGHT_KG,
    'Peso deve estar entre 0,5 e 500 kg',
  );
  const heightCm = normalizeMetric(
    input.heightCm,
    MIN_HEIGHT_CM,
    MAX_HEIGHT_CM,
    'Altura deve estar entre 30 e 250 cm',
  );
  const weightLossPercent3m = normalizeMetric(
    input.weightLossPercent3m,
    MIN_WEIGHT_LOSS_PERCENT,
    MAX_WEIGHT_LOSS_PERCENT,
    'Perda ponderal deve estar entre 0% e 100%',
  );

  const result: AnamnesisNutrition = {};
  if (weightKg !== undefined) {
    result.weightKg = weightKg;
  }
  if (heightCm !== undefined) {
    result.heightCm = heightCm;
  }
  if (weightLossPercent3m !== undefined) {
    result.weightLossPercent3m = weightLossPercent3m;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}
