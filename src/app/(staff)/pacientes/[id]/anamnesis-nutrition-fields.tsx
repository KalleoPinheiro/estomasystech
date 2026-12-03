'use client';

import { Input } from '@still-void/ui/react';
import {
  type AnamnesisNutrition,
  type AnamnesisNutritionInput,
  calculateBmi,
  classifyBmi,
  hasSignificantWeightLoss,
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MAX_WEIGHT_LOSS_PERCENT,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
  MIN_WEIGHT_LOSS_PERCENT,
} from '@/domain/clinical/anamnesis-nutrition';
import { BMI_CATEGORY_LABELS } from '@/lib/anamnesis-labels';

export interface NutritionFormValues {
  weightKg: string;
  heightCm: string;
  weightLossPercent3m: string;
}

export const EMPTY_NUTRITION: NutritionFormValues = {
  weightKg: '',
  heightCm: '',
  weightLossPercent3m: '',
};

export function toNutritionFormValues(
  nutrition: AnamnesisNutrition | null | undefined,
): NutritionFormValues {
  return {
    weightKg:
      nutrition?.weightKg !== undefined ? String(nutrition.weightKg) : '',
    heightCm:
      nutrition?.heightCm !== undefined ? String(nutrition.heightCm) : '',
    weightLossPercent3m:
      nutrition?.weightLossPercent3m !== undefined
        ? String(nutrition.weightLossPercent3m)
        : '',
  };
}

function parseNutritionField(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return undefined;
  }
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseNutritionFormValues(
  values: NutritionFormValues,
): AnamnesisNutritionInput | undefined {
  const weightKg = parseNutritionField(values.weightKg);
  const heightCm = parseNutritionField(values.heightCm);
  const weightLossPercent3m = parseNutritionField(values.weightLossPercent3m);

  const result: AnamnesisNutritionInput = {};
  if (weightKg !== undefined) result.weightKg = weightKg;
  if (heightCm !== undefined) result.heightCm = heightCm;
  if (weightLossPercent3m !== undefined) {
    result.weightLossPercent3m = weightLossPercent3m;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function formatDecimalPt(val: number): string {
  return String(val).replace('.', ',');
}

interface AnamnesisNutritionFieldsProps {
  nutrition: NutritionFormValues;
  onChange: (next: NutritionFormValues) => void;
}

export function AnamnesisNutritionFields({
  nutrition,
  onChange,
}: AnamnesisNutritionFieldsProps) {
  const parsed = parseNutritionFormValues(nutrition);
  const bmi = calculateBmi(parsed?.weightKg, parsed?.heightCm);
  const loss = parsed?.weightLossPercent3m;
  const weightLossAlert = hasSignificantWeightLoss(loss);

  return (
    <fieldset>
      <legend className="mb-2 font-medium text-sm">Estado nutricional</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block font-medium text-sm">
          Peso (kg)
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min={MIN_WEIGHT_KG}
            max={MAX_WEIGHT_KG}
            placeholder="Ex.: 70"
            value={nutrition.weightKg}
            onChange={(e) =>
              onChange({ ...nutrition, weightKg: e.target.value })
            }
            className="mt-1 w-full"
          />
        </label>
        <label className="block font-medium text-sm">
          Altura (cm)
          <Input
            type="number"
            inputMode="decimal"
            step="1"
            min={MIN_HEIGHT_CM}
            max={MAX_HEIGHT_CM}
            placeholder="Ex.: 175"
            value={nutrition.heightCm}
            onChange={(e) =>
              onChange({ ...nutrition, heightCm: e.target.value })
            }
            className="mt-1 w-full"
          />
        </label>
        <label className="block font-medium text-sm">
          Perda ponderal em 3 meses (%)
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min={MIN_WEIGHT_LOSS_PERCENT}
            max={MAX_WEIGHT_LOSS_PERCENT}
            placeholder="Ex.: 5"
            value={nutrition.weightLossPercent3m}
            onChange={(e) =>
              onChange({ ...nutrition, weightLossPercent3m: e.target.value })
            }
            className="mt-1 w-full"
          />
        </label>
      </div>
      {bmi !== null && (
        <p aria-live="polite" className="mt-2 text-ink-2 text-sm">
          {`IMC: ${formatDecimalPt(bmi)} kg/m² (${BMI_CATEGORY_LABELS[classifyBmi(bmi)]})`}
        </p>
      )}
      {weightLossAlert && typeof loss === 'number' && (
        <p
          role="status"
          className="mt-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning"
        >
          {`Alerta nutricional: perda ponderal de ${formatDecimalPt(loss)}% em 3 meses (≥ 5%). Avaliar suporte nutricional.`}
        </p>
      )}
    </fieldset>
  );
}
