import { ValidationError } from '../shared/errors';

export const PULSE_ARTERIES = [
  'femoral',
  'popliteal',
  'posterior_tibial',
  'dorsalis_pedis',
] as const;

export const PULSE_STATUSES = ['present', 'reduced', 'absent'] as const;

export const COMPARED_TEMPERATURES = ['symmetric', 'cooler', 'warmer'] as const;

export const CAPILLARY_REFILL_OPTIONS = [
  'normal_le_2s',
  'delayed_gt_2s',
] as const;

export const EDEMA_GRADES = ['absent', '1+', '2+', '3+', '4+'] as const;

export const SENSITIVITY_RESULTS = ['preserved', 'reduced', 'absent'] as const;

export const MIN_ABI = 0.1;
export const MAX_ABI = 2.0;

export const ABI_RANGES = [
  'critical_ischemia',
  'severe_pad',
  'moderate_pad',
  'mild_pad',
  'normal',
  'calcified',
] as const;

const SENSITIVITY_FIELDS = [
  'monofilament10g',
  'tuningFork128Hz',
  'thermal',
] as const;

export type PulseArtery = (typeof PULSE_ARTERIES)[number];
export type PulseStatus = (typeof PULSE_STATUSES)[number];
export type ComparedTemperature = (typeof COMPARED_TEMPERATURES)[number];
export type CapillaryRefill = (typeof CAPILLARY_REFILL_OPTIONS)[number];
export type EdemaGrade = (typeof EDEMA_GRADES)[number];
export type SensitivityResult = (typeof SENSITIVITY_RESULTS)[number];
export type AbiRange = (typeof ABI_RANGES)[number];

export type AnamnesisPulses = Partial<Record<PulseArtery, PulseStatus>>;
export type AnamnesisPulsesInput = Partial<
  Record<PulseArtery, string | null | undefined>
>;

export interface AnamnesisSensitivity {
  monofilament10g?: SensitivityResult;
  tuningFork128Hz?: SensitivityResult;
  thermal?: SensitivityResult;
}

export interface AnamnesisSensitivityInput {
  monofilament10g?: string | null;
  tuningFork128Hz?: string | null;
  thermal?: string | null;
}

export interface AnamnesisVascular {
  pulses?: AnamnesisPulses;
  comparedTemperature?: ComparedTemperature;
  capillaryRefill?: CapillaryRefill;
  abi?: number;
  edema?: EdemaGrade;
  sensitivity?: AnamnesisSensitivity;
}

export interface AnamnesisVascularInput {
  pulses?: AnamnesisPulsesInput | null;
  comparedTemperature?: string | null;
  capillaryRefill?: string | null;
  abi?: number | null;
  edema?: string | null;
  sensitivity?: AnamnesisSensitivityInput | null;
}

function normalizeEnum<T extends string>(
  value: string | null | undefined,
  allowed: readonly T[],
  label: string,
): T | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (!(allowed as readonly string[]).includes(value)) {
    throw new ValidationError(`${label} inválido: ${value}`);
  }
  return value as T;
}

function normalizeEnumRecord<K extends string, V extends string>(
  input: Partial<Record<K, string | null | undefined>> | null | undefined,
  keys: readonly K[],
  allowed: readonly V[],
  label: string,
): Partial<Record<K, V>> | undefined {
  if (!input) {
    return undefined;
  }
  const result: Partial<Record<K, V>> = {};
  for (const key of keys) {
    const normalized = normalizeEnum(input[key], allowed, label);
    if (normalized !== undefined) {
      result[key] = normalized;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function normalizeAbi(abi: number | null | undefined): number | undefined {
  if (abi === null || abi === undefined) {
    return undefined;
  }
  if (!Number.isFinite(abi) || abi < MIN_ABI || abi > MAX_ABI) {
    throw new ValidationError('ITB deve estar entre 0,1 e 2,0');
  }
  return abi;
}

function assignIfDefined<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K] | undefined,
): void {
  if (value !== undefined) {
    target[key] = value;
  }
}

export function classifyAbi(abi: number): AbiRange {
  if (abi < 0.4) {
    return 'critical_ischemia';
  }
  if (abi < 0.5) {
    return 'severe_pad';
  }
  if (abi < 0.8) {
    return 'moderate_pad';
  }
  if (abi < 0.9) {
    return 'mild_pad';
  }
  if (abi <= 1.3) {
    return 'normal';
  }
  return 'calcified';
}

export function isAbiCompressionAlert(abi: number | null | undefined): boolean {
  return (
    typeof abi === 'number' && Number.isFinite(abi) && (abi < 0.8 || abi > 1.3)
  );
}

export function normalizeAnamnesisVascular(
  input: AnamnesisVascularInput | null | undefined,
): AnamnesisVascular | undefined {
  if (!input) {
    return undefined;
  }

  const result: AnamnesisVascular = {};

  assignIfDefined(
    result,
    'pulses',
    normalizeEnumRecord(input.pulses, PULSE_ARTERIES, PULSE_STATUSES, 'Pulso'),
  );
  assignIfDefined(
    result,
    'comparedTemperature',
    normalizeEnum(
      input.comparedTemperature,
      COMPARED_TEMPERATURES,
      'Temperatura comparada',
    ),
  );
  assignIfDefined(
    result,
    'capillaryRefill',
    normalizeEnum(
      input.capillaryRefill,
      CAPILLARY_REFILL_OPTIONS,
      'Enchimento capilar',
    ),
  );
  assignIfDefined(result, 'abi', normalizeAbi(input.abi));
  assignIfDefined(
    result,
    'edema',
    normalizeEnum(input.edema, EDEMA_GRADES, 'Edema'),
  );
  assignIfDefined(
    result,
    'sensitivity',
    normalizeEnumRecord(
      input.sensitivity,
      SENSITIVITY_FIELDS,
      SENSITIVITY_RESULTS,
      'Sensibilidade',
    ),
  );

  return Object.keys(result).length > 0 ? result : undefined;
}
