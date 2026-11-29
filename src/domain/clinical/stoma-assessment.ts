import { ValidationError } from '../shared/errors';
import { parseCodes } from './wound-assessment-extras';

/**
 * Campos da avaliação de estomia que o modelo da clínica pede além da DET e das complicações
 * (#960, 2ª parte): a estomia (mucosa, formato, diâmetro, altura, ângulo de drenagem), o efluente
 * e o débito em 24 h, o equipamento e os adjuvantes, o cateter da gastrostomia, o autocuidado e a
 * origem do equipamento. Ficam na avaliação porque mudam de uma consulta para outra. Códigos
 * estáveis em inglês; rótulos em `src/lib/format.ts`. Fonte:
 * `docs/clinico/aceleradores-estomaterapia.md` § 2.2.
 */
export const STOMA_MUCOSA_COLORS = [
  'bright_red',
  'pink',
  'pale',
  'cyanotic',
  'necrotic',
] as const;

export const STOMA_SHAPES = ['round', 'oval', 'irregular'] as const;

export const STOMA_HEIGHTS = [
  'protruding',
  'flush',
  'retracted',
  'prolapsed',
] as const;

/** Para onde a luz da estomia se abre (ângulo de drenagem). */
export const STOMA_DRAINAGE_ANGLES = [
  'central',
  'upper',
  'lower',
  'lateral',
] as const;

export const STOMA_EFFLUENTS = [
  'formed',
  'pasty',
  'semi_liquid',
  'liquid',
  'urine',
  'gastric',
] as const;

export const APPLIANCE_PIECES = ['one_piece', 'two_piece'] as const;
export const APPLIANCE_BAGS = ['drainable', 'closed', 'urostomy'] as const;
export const APPLIANCE_PLATES = ['flat', 'convex'] as const;
export const APPLIANCE_CUTS = ['precut', 'cut_to_fit', 'moldable'] as const;

export const STOMA_ADJUVANTS = [
  'powder',
  'paste',
  'ring',
  'barrier_spray',
  'belt',
  'filter',
  'other',
] as const;

/** Tarefas que o paciente ou o cuidador já faz sozinho. */
export const STOMA_SELF_CARE_TASKS = [
  'cleaning',
  'changing',
  'emptying',
] as const;

/** De onde vem o equipamento: programa público (polo), convênio ou compra. */
export const APPLIANCE_SOURCES = [
  'public_program',
  'health_plan',
  'purchase',
] as const;

export const GASTROSTOMY_CATHETERS = [
  'balloon_tube',
  'low_profile',
  'internal_bumper',
] as const;

/** Débito em 24 h acima deste valor é alto débito (§ 2.2). */
export const HIGH_OUTPUT_ML = 1000;

const MAX_MM = 200;
const MAX_OUTPUT_ML = 20_000;
const MAX_CHANGE_DAYS = 30;
const MIN_FRENCH = 6;
const MAX_FRENCH = 40;
const MAX_BALLOON_ML = 30;
const MAX_BUMPER_CM = 30;

export interface StomaAssessmentProps {
  stomaMucosaColor?: string | null;
  stomaShape?: string | null;
  stomaDiameterMm?: number | null;
  stomaHeight?: string | null;
  stomaHeightMm?: number | null;
  stomaDrainageAngle?: string | null;
  stomaEffluent?: string | null;
  stomaOutputMl?: number | null;
  appliancePieces?: string | null;
  applianceBag?: string | null;
  appliancePlate?: string | null;
  applianceCut?: string | null;
  applianceChangeDays?: number | null;
  /** CSV de STOMA_ADJUVANTS. */
  stomaAdjuvants?: string | null;
  /** CSV de STOMA_SELF_CARE_TASKS. */
  stomaSelfCare?: string | null;
  applianceSource?: string | null;
  gastroCatheter?: string | null;
  gastroFrench?: number | null;
  gastroBalloonMl?: number | null;
  gastroBumperCm?: number | null;
  gastroRotationFree?: boolean | null;
  /** AAAA-MM-DD. */
  gastroLastChange?: string | null;
}

const ENUMS: Array<[keyof StomaAssessmentProps, string, readonly string[]]> = [
  ['stomaMucosaColor', 'Cor da mucosa', STOMA_MUCOSA_COLORS],
  ['stomaShape', 'Formato', STOMA_SHAPES],
  ['stomaHeight', 'Altura', STOMA_HEIGHTS],
  ['stomaDrainageAngle', 'Ângulo de drenagem', STOMA_DRAINAGE_ANGLES],
  ['stomaEffluent', 'Efluente', STOMA_EFFLUENTS],
  ['appliancePieces', 'Peças do equipamento', APPLIANCE_PIECES],
  ['applianceBag', 'Bolsa', APPLIANCE_BAGS],
  ['appliancePlate', 'Placa', APPLIANCE_PLATES],
  ['applianceCut', 'Recorte da placa', APPLIANCE_CUTS],
  ['applianceSource', 'Origem do equipamento', APPLIANCE_SOURCES],
  ['gastroCatheter', 'Tipo de cateter', GASTROSTOMY_CATHETERS],
];

const RANGES: Array<[keyof StomaAssessmentProps, string, number, number]> = [
  ['stomaDiameterMm', 'Diâmetro', 0, MAX_MM],
  ['stomaHeightMm', 'Altura', 0, MAX_MM],
  ['stomaOutputMl', 'Débito em 24 h', 0, MAX_OUTPUT_ML],
  ['applianceChangeDays', 'Frequência de troca', 1, MAX_CHANGE_DAYS],
  ['gastroFrench', 'Calibre do cateter', MIN_FRENCH, MAX_FRENCH],
  ['gastroBalloonMl', 'Volume do balão', 0, MAX_BALLOON_ML],
  ['gastroBumperCm', 'Marca do anteparo', 0, MAX_BUMPER_CM],
];

const CODE_LISTS: Array<
  [keyof StomaAssessmentProps, string, readonly string[]]
> = [
  ['stomaAdjuvants', 'Adjuvantes', STOMA_ADJUVANTS],
  ['stomaSelfCare', 'Tarefas de autocuidado', STOMA_SELF_CARE_TASKS],
];

/** Campos que só valem para gastrostomia. */
export const GASTROSTOMY_FIELDS = [
  'gastroCatheter',
  'gastroFrench',
  'gastroBalloonMl',
  'gastroBumperCm',
  'gastroRotationFree',
  'gastroLastChange',
] as const satisfies readonly (keyof StomaAssessmentProps)[];

export const STOMA_ASSESSMENT_FIELDS: readonly (keyof StomaAssessmentProps)[] =
  [
    ...ENUMS.map(([field]) => field),
    ...RANGES.map(([field]) => field),
    ...CODE_LISTS.map(([field]) => field),
    'gastroRotationFree',
    'gastroLastChange',
  ];

const CIVIL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Data civil existente no calendário (rejeita 2026-02-30), sem ler o fuso do processo. */
function isCalendarDate(value: string): boolean {
  const match = CIVIL_DATE.exec(value);
  if (!match) {
    return false;
  }
  const [year, month, day] = [match[1], match[2], match[3]].map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateEnums(props: StomaAssessmentProps): void {
  for (const [field, label, allowed] of ENUMS) {
    const value = props[field];
    if (value != null && !allowed.includes(value as string)) {
      throw new ValidationError(`${label} inválido: ${value}`);
    }
  }
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function validateRanges(props: StomaAssessmentProps): void {
  for (const [field, label, min, max] of RANGES) {
    const value = props[field] as number | null | undefined;
    if (value != null && !inRange(value, min, max)) {
      throw new ValidationError(
        `${label} deve ser um inteiro de ${min} a ${max}`,
      );
    }
  }
}

function validateCodeLists(props: StomaAssessmentProps): void {
  for (const [field, label, allowed] of CODE_LISTS) {
    const codes = parseCodes(props[field] as string | null | undefined);
    const invalid = codes.filter((code) => !allowed.includes(code));
    if (invalid.length > 0) {
      throw new ValidationError(`${label} inválidos: ${invalid.join(', ')}`);
    }
  }
}

/** Valida os campos da estomia; todos opcionais (avaliação antiga segue válida). */
export function validateStomaAssessment(props: StomaAssessmentProps): void {
  validateEnums(props);
  validateRanges(props);
  validateCodeLists(props);
  const lastChange = props.gastroLastChange;
  if (lastChange != null && !isCalendarDate(lastChange)) {
    throw new ValidationError(
      'Data da última troca do cateter deve ser AAAA-MM-DD',
    );
  }
}

/** Campos gravados, com nulo no que não veio; CSV vazio vira nulo. */
export function normalizeStomaAssessment(
  props: StomaAssessmentProps,
): Required<StomaAssessmentProps> {
  const entries = STOMA_ASSESSMENT_FIELDS.map((field) => {
    const value = props[field];
    const empty = value == null || (typeof value === 'string' && !value.trim());
    return [field, empty ? null : value];
  });
  return Object.fromEntries(entries) as Required<StomaAssessmentProps>;
}

function droppedFields(
  kind: string,
  stomaType: string | null | undefined,
): readonly (keyof StomaAssessmentProps)[] {
  if (kind !== 'stoma') {
    return STOMA_ASSESSMENT_FIELDS;
  }
  return stomaType === 'gastrostomia' ? [] : GASTROSTOMY_FIELDS;
}

/**
 * Tira os campos que não valem para a condição avaliada: a ferida não recebe campos de estomia e
 * só a gastrostomia recebe os do cateter. O resto da avaliação segue igual.
 */
export function applicableStomaFields<T extends StomaAssessmentProps>(
  kind: string,
  stomaType: string | null | undefined,
  props: T,
): T {
  const kept = { ...props };
  for (const field of droppedFields(kind, stomaType)) {
    delete kept[field];
  }
  return kept;
}

/** Alto débito: acima de 1000 ml em 24 h. */
export function isHighOutput(outputMl: number | null | undefined): boolean {
  return outputMl != null && outputMl > HIGH_OUTPUT_ML;
}
