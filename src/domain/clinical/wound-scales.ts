import { ValidationError } from '../shared/errors';
import { parseCodes } from './wound-assessment-extras';

/**
 * Escalas Braden e RESVECH 2.0 na avaliação (#962). A Braden mede o risco de lesão por pressão
 * do paciente (Bergstrom 1987; faixas de Ayello e Braden 2002, usadas no Brasil). A RESVECH 2.0
 * mede a evolução da ferida crônica (Restrepo-Medrano 2015, validação brasileira de 2019): quanto
 * menor, melhor, e 0 é a ferida cicatrizada. Fonte: `docs/clinico/aceleradores-estomaterapia.md`
 * § 2.4. Escore só com todos os itens preenchidos: nunca é chutado, como o PUSH.
 */

/** Itens da Braden e o máximo de cada um (mínimo 1). Fricção e cisalhamento vai até 3. */
export const BRADEN_ITEMS = [
  ['bradenSensory', 'Percepção sensorial', 4],
  ['bradenMoisture', 'Umidade', 4],
  ['bradenActivity', 'Atividade', 4],
  ['bradenMobility', 'Mobilidade', 4],
  ['bradenNutrition', 'Nutrição', 4],
  ['bradenFriction', 'Fricção e cisalhamento', 3],
] as const;

/** Menor escore possível da Braden: seis itens valendo 1. */
const BRADEN_MIN_SCORE = 6;

export type BradenRisk = 'none' | 'mild' | 'moderate' | 'high' | 'very_high';

/** Faixas da Braden (6 a 23): o limite superior de cada faixa, da mais grave para a mais leve. */
export const BRADEN_RISK_BANDS: ReadonlyArray<readonly [number, BradenRisk]> = [
  [9, 'very_high'],
  [12, 'high'],
  [14, 'moderate'],
  [18, 'mild'],
  [23, 'none'],
];

/**
 * Itens 1 a 5 da RESVECH 2.0 e o maior código aceito (mínimo 0). Nos itens 1 a 4 o código é a
 * pontuação. No exsudato o código é a opção, porque seco e com vazamento valem 3 e precisam
 * continuar distintos: a pontuação sai de RESVECH_EXUDATE_POINTS (#1060).
 */
export const RESVECH_ITEMS = [
  ['resvechDimension', 'Dimensão da lesão', 6],
  ['resvechDepth', 'Profundidade e tecidos atingidos', 4],
  ['resvechEdges', 'Bordas', 4],
  ['resvechTissue', 'Tipo de tecido no leito', 4],
  ['resvechExudate', 'Exsudato', 4],
] as const;

/** Pontuação do exsudato pela opção: seco, úmido, molhado, saturado, com vazamento (0 a 3). */
export const RESVECH_EXUDATE_POINTS: readonly number[] = [3, 0, 1, 2, 3];

/** Item 6 da RESVECH 2.0: sinais de infecção e inflamação, um ponto cada (0 a 14). */
export const RESVECH_INFECTION_SIGNS = [
  'increasing_pain',
  'periwound_erythema',
  'periwound_edema',
  'increased_temperature',
  'increasing_exudate',
  'purulent_exudate',
  'friable_tissue',
  'stalled_wound',
  'biofilm_tissue',
  'odor',
  'hypergranulation',
  'increasing_size',
  'satellite_lesions',
  'tissue_pallor',
] as const;

/** Dimensão da RESVECH pela área em cm²: limite exclusivo de cada pontuação de 1 a 5. */
const RESVECH_DIMENSION_LIMITS = [4, 16, 36, 64, 100];

type BradenKey = (typeof BRADEN_ITEMS)[number][0];
type ResvechKey = (typeof RESVECH_ITEMS)[number][0];

export type WoundScalesProps = Partial<
  Record<BradenKey | ResvechKey, number | null>
> & {
  /** CSV de RESVECH_INFECTION_SIGNS. */
  resvechInfectionSigns?: string | null;
};

export const BRADEN_FIELDS: readonly BradenKey[] = BRADEN_ITEMS.map(
  ([key]) => key,
);
export const RESVECH_FIELDS: readonly (ResvechKey | 'resvechInfectionSigns')[] =
  [...RESVECH_ITEMS.map(([key]) => key), 'resvechInfectionSigns'];

function validateItems(
  props: WoundScalesProps,
  items: ReadonlyArray<readonly [string, string, number]>,
  min: number,
  scale: string,
): void {
  for (const [key, label, max] of items) {
    const value = props[key as BradenKey | ResvechKey];
    if (value == null) {
      continue;
    }
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new ValidationError(
        `${scale}: ${label} deve ser de ${min} a ${max}`,
      );
    }
  }
}

/** Valida os itens; todos opcionais (avaliação antiga segue válida). */
export function validateWoundScales(props: WoundScalesProps): void {
  validateItems(props, BRADEN_ITEMS, 1, 'Braden');
  validateItems(props, RESVECH_ITEMS, 0, 'RESVECH');
  const invalid = parseCodes(props.resvechInfectionSigns).filter(
    (code) => !(RESVECH_INFECTION_SIGNS as readonly string[]).includes(code),
  );
  if (invalid.length > 0) {
    throw new ValidationError(
      `RESVECH: sinais de infecção inválidos: ${invalid.join(', ')}`,
    );
  }
}

/** Sinais marcados, cada um uma vez, na ordem em que vieram. */
function distinctSigns(csv: string | null | undefined): string[] {
  return [...new Set(parseCodes(csv))];
}

/** Itens gravados, com nulo no que não veio; lista vazia vira nulo; sinal repetido grava uma vez. */
export function normalizeWoundScales(
  props: WoundScalesProps,
): Required<WoundScalesProps> {
  const numbers = [...BRADEN_FIELDS, ...RESVECH_ITEMS.map(([key]) => key)].map(
    (key) => [key, props[key] ?? null],
  );
  const signs = distinctSigns(props.resvechInfectionSigns);
  return {
    ...Object.fromEntries(numbers),
    resvechInfectionSigns: signs.length > 0 ? signs.join(',') : null,
  } as Required<WoundScalesProps>;
}

function sumItems(
  props: WoundScalesProps,
  keys: readonly (BradenKey | ResvechKey)[],
): number | null {
  let total = 0;
  for (const key of keys) {
    const value = props[key];
    if (value == null) {
      return null;
    }
    total += value;
  }
  return total;
}

/** Braden de 6 a 23, ou null sem os seis itens. */
export function bradenScore(props: WoundScalesProps): number | null {
  return sumItems(props, BRADEN_FIELDS);
}

/** Faixa de risco da Braden: quanto menor o escore, maior o risco. */
export function bradenRisk(score: number | null): BradenRisk | null {
  if (score == null) {
    return null;
  }
  if (score < BRADEN_MIN_SCORE) {
    return null;
  }
  const band = BRADEN_RISK_BANDS.find(([max]) => score <= max);
  return band ? band[1] : null;
}

/**
 * RESVECH 2.0 de 0 a 35, ou null sem os cinco primeiros itens. O exsudato soma a pontuação da
 * opção (máximo 3); o item de infecção conta os sinais distintos marcados: nenhum marcado vale 0.
 */
export function resvechScore(props: WoundScalesProps): number | null {
  const exudate = props.resvechExudate;
  const points = exudate == null ? undefined : RESVECH_EXUDATE_POINTS[exudate];
  const others = sumItems(
    props,
    RESVECH_ITEMS.map(([key]) => key).filter((key) => key !== 'resvechExudate'),
  );
  if (others == null || points === undefined) {
    return null;
  }
  return others + points + distinctSigns(props.resvechInfectionSigns).length;
}

/** Sugestão do item Dimensão pela área medida (C×L em mm²); null sem medida. */
export function resvechDimensionFromArea(
  areaMm2: number | null,
): number | null {
  if (areaMm2 == null) {
    return null;
  }
  if (areaMm2 <= 0) {
    return 0;
  }
  const cm2 = areaMm2 / 100;
  const index = RESVECH_DIMENSION_LIMITS.findIndex((limit) => cm2 < limit);
  return index === -1 ? RESVECH_DIMENSION_LIMITS.length + 1 : index + 1;
}

/** A RESVECH é da ferida: na estomia os itens dela são descartados; a Braden vale para as duas. */
type ResvechField = (typeof RESVECH_FIELDS)[number];

/** Sem a RESVECH garantida: o tipo diz que esses campos podem faltar (CodeRabbit, #1060). */
export type WithoutGuaranteedResvech<T> = Omit<T, ResvechField> &
  Partial<Pick<T, Extract<keyof T, ResvechField>>>;

export function applicableScaleFields<T extends WoundScalesProps>(
  kind: string,
  props: T,
): WithoutGuaranteedResvech<T> {
  if (kind === 'wound') {
    return props;
  }
  const kept = { ...props };
  for (const field of RESVECH_FIELDS) {
    delete kept[field];
  }
  return kept;
}
