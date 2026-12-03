import { ValidationError } from '../shared/errors';
import {
  type AnamnesisNutrition,
  type AnamnesisNutritionInput,
  normalizeAnamnesisNutrition,
} from './anamnesis-nutrition';
import {
  type AnamnesisVascular,
  type AnamnesisVascularInput,
  normalizeAnamnesisVascular,
} from './anamnesis-vascular';

export const ANAMNESIS_COMORBIDITIES = [
  'dm',
  'has',
  'dap',
  'ivc',
  'neuropathy',
  'renal',
  'hepatic',
  'immunosuppression',
  'cancer',
] as const;

export type AnamnesisComorbidity = (typeof ANAMNESIS_COMORBIDITIES)[number];

export const HEALING_DELAY_MEDICATIONS = [
  'corticosteroid',
  'anticoagulant',
  'immunosuppressant',
] as const;

export type HealingDelayMedication = (typeof HEALING_DELAY_MEDICATIONS)[number];

export const MAX_CANCER_TREATMENT_LENGTH = 200;

export interface AnamnesisStructured {
  comorbidities: AnamnesisComorbidity[];
  renalDialysis?: boolean;
  cancerTreatment?: string | null;
  healingDelayMedications: HealingDelayMedication[];
  nutrition?: AnamnesisNutrition;
  vascular?: AnamnesisVascular;
}

export interface AnamnesisStructuredInput {
  comorbidities?: readonly string[];
  renalDialysis?: boolean;
  cancerTreatment?: string | null;
  healingDelayMedications?: readonly string[];
  nutrition?: AnamnesisNutritionInput | null;
  vascular?: AnamnesisVascularInput | null;
}

function normalizeCodeList<T extends string>(
  raw: readonly string[] | undefined,
  canonical: readonly T[],
  errorLabel: string,
): T[] {
  const allowed = new Set<string>(canonical);
  const selected = new Set<string>();
  for (const item of raw ?? []) {
    if (!allowed.has(item)) {
      throw new ValidationError(`${errorLabel} inválida: ${item}`);
    }
    selected.add(item);
  }
  return canonical.filter((code) => selected.has(code));
}

function normalizeCancerTreatment(
  hasCancer: boolean,
  raw: string | null | undefined,
): string | undefined {
  if (!hasCancer) {
    return undefined;
  }
  const trimmed = raw?.trim() ?? '';
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > MAX_CANCER_TREATMENT_LENGTH) {
    throw new ValidationError(
      `Tratamento oncológico deve ter no máximo ${MAX_CANCER_TREATMENT_LENGTH} caracteres`,
    );
  }
  return trimmed;
}

export function normalizeAnamnesisStructured(
  input: AnamnesisStructuredInput | null | undefined,
): AnamnesisStructured | null {
  if (!input) {
    return null;
  }

  const comorbidities = normalizeCodeList(
    input.comorbidities,
    ANAMNESIS_COMORBIDITIES,
    'Comorbidade',
  );
  const healingDelayMedications = normalizeCodeList(
    input.healingDelayMedications,
    HEALING_DELAY_MEDICATIONS,
    'Medicação',
  );

  const hasCancer = comorbidities.includes('cancer');
  const cancerTreatment = normalizeCancerTreatment(
    hasCancer,
    input.cancerTreatment,
  );
  const nutrition = normalizeAnamnesisNutrition(input.nutrition);
  const vascular = normalizeAnamnesisVascular(input.vascular);

  if (
    comorbidities.length === 0 &&
    healingDelayMedications.length === 0 &&
    nutrition === undefined &&
    vascular === undefined
  ) {
    return null;
  }

  const result: AnamnesisStructured = {
    comorbidities,
    healingDelayMedications,
  };

  if (comorbidities.includes('renal') && input.renalDialysis === true) {
    result.renalDialysis = true;
  }
  if (cancerTreatment !== undefined) {
    result.cancerTreatment = cancerTreatment;
  }
  if (nutrition !== undefined) {
    result.nutrition = nutrition;
  }
  if (vascular !== undefined) {
    result.vascular = vascular;
  }

  return result;
}

export function serializeAnamnesisStructured(
  structured: AnamnesisStructured | null | undefined,
): string | null {
  if (!structured) {
    return null;
  }
  const normalized = normalizeAnamnesisStructured(structured);
  return normalized ? JSON.stringify(normalized) : null;
}

export function parseAnamnesisStructured(
  raw: string | null | undefined,
): AnamnesisStructured | null {
  if (!raw || raw.trim() === '') {
    return null;
  }
  const parsed: unknown = JSON.parse(raw);
  if (
    parsed !== null &&
    (typeof parsed !== 'object' || Array.isArray(parsed))
  ) {
    throw new ValidationError('Anamnese estruturada inválida');
  }
  return normalizeAnamnesisStructured(
    parsed as AnamnesisStructuredInput | null,
  );
}
