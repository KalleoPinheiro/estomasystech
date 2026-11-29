import { ValidationError } from '../shared/errors';
import type { WoundEtiology } from './wound-profile';

/**
 * Campos da avaliação de ferida que o modelo da clínica pede além do TIME (#959, 2ª parte):
 * classificação própria de cada etiologia, túnel, pele adjacente, dor no curativo e biofilme.
 * Códigos estáveis em inglês; rótulos em `src/lib/format.ts`. Fontes: NPIAP 2016 (LP), ISTAP
 * 2018 (lesão por fricção), GLOBIAD 2017 (DAI), McNichol 2013 (MARSI), SACS (periestomal),
 * WUWHS 2018 (deiscência, Sandy), IWII 2022 e Schultz 2017 (biofilme) e
 * `docs/clinico/aceleradores-estomaterapia.md` § 2.1.
 */
export const WOUND_CLASSIFICATIONS: Partial<
  Record<WoundEtiology, readonly string[]>
> = {
  pressure_injury: [
    'stage_1',
    'stage_2',
    'stage_3',
    'stage_4',
    'unstageable',
    'deep_tissue',
  ],
  burn: [
    'first_degree',
    'superficial_second_degree',
    'deep_second_degree',
    'third_degree',
  ],
  dehiscence: [
    'grade_1',
    'grade_2',
    'grade_3',
    'grade_4',
    'grade_5',
    'grade_6',
  ],
  skin_tear: ['type_1', 'type_2', 'type_3'],
  incontinence_dermatitis: [
    'category_1a',
    'category_1b',
    'category_2a',
    'category_2b',
  ],
  marsi: [
    'skin_stripping',
    'tension_blister',
    'skin_tear',
    'irritant_dermatitis',
    'allergic_dermatitis',
    'maceration',
    'folliculitis',
  ],
  peristomal_dermatitis: ['l1', 'l2', 'l3', 'l4', 'lx'],
};

/** Pele adjacente, de 10 a 20 cm ao redor da borda. */
export const PERIWOUND_SKIN_SIGNS = [
  'intact',
  'erythema',
  'maceration',
  'edema',
  'induration',
  'xerosis',
  'hyperkeratosis',
  'eczema',
  'hyperpigmentation',
  'excoriation',
] as const;
export type PeriwoundSkinSign = (typeof PERIWOUND_SKIN_SIGNS)[number];

/** Sinal direto de biofilme: película visível que volta logo depois de removida. */
export const BIOFILM_DIRECT_SIGNS = ['visible_film'] as const;

/** Sinais indiretos de biofilme (IWII 2022). */
export const BIOFILM_INDIRECT_SIGNS = [
  'slough_reforms',
  'antimicrobial_failure',
  'recurrent_infection',
  'stalled_healing',
  'excess_exudate',
  'chronic_inflammation',
] as const;

export const BIOFILM_SIGNS = [
  ...BIOFILM_DIRECT_SIGNS,
  ...BIOFILM_INDIRECT_SIGNS,
] as const;
export type BiofilmSign = (typeof BIOFILM_SIGNS)[number];

/** Infecção superficial (NERDS): uma letra por grupo de sinais do `INFECTION_SIGNS`. */
export const NERDS_SIGNS: readonly (readonly string[])[] = [
  ['delayed_healing'],
  ['increased_exudate'],
  ['friable_granulation'],
  ['debris'],
  ['malodor'],
];

/** Infecção profunda (STONEES): eritema e edema contam como uma letra só. */
export const STONEES_SIGNS: readonly (readonly string[])[] = [
  ['wound_enlargement'],
  ['heat'],
  ['probes_to_bone'],
  ['satellite_breakdown'],
  ['increased_exudate'],
  ['erythema', 'edema'],
  ['malodor'],
];

/** Sinais sistêmicos: pedem encaminhamento na hora (§ 2.1). */
export const SYSTEMIC_INFECTION_SIGNS: readonly string[] = [
  'fever',
  'malaise',
  'lethargy',
  'appetite_loss',
];

/** Três ou mais sinais de um mnemônico sugerem a infecção daquele nível (Sibbald, 2006). */
export const MNEMONIC_THRESHOLD = 3;

const MAX_PAIN = 10;
const CLOCK_HOURS = 12;

export interface WoundAssessmentExtrasProps {
  woundClassification?: string | null;
  tunnelDepthMm?: number | null;
  /** Posição do túnel em horas do relógio (12 = cabeça do paciente). */
  tunnelClock?: number | null;
  /** CSV de PeriwoundSkinSign. */
  periwoundSkin?: string | null;
  painAtDressing?: number | null;
  /** CSV de BiofilmSign. */
  biofilmSigns?: string | null;
}

export function parseCodes(csv: string | null | undefined): string[] {
  return (csv ?? '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
}

function validateCodes(
  label: string,
  csv: string | null | undefined,
  allowed: readonly string[],
): void {
  const invalid = parseCodes(csv).filter((code) => !allowed.includes(code));
  if (invalid.length > 0) {
    throw new ValidationError(`${label} inválidos: ${invalid.join(', ')}`);
  }
}

function validateIntRange(
  message: string,
  value: number | null | undefined,
  min: number,
  max: number,
): void {
  if (value == null) {
    return;
  }
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(message);
  }
}

/** Valida os campos extras; todos opcionais (avaliação antiga segue válida). */
export function validateWoundAssessmentExtras(
  props: WoundAssessmentExtrasProps,
): void {
  validateIntRange(
    'Profundidade do túnel não pode ser negativa',
    props.tunnelDepthMm,
    0,
    Number.MAX_SAFE_INTEGER,
  );
  validateIntRange(
    `Posição do túnel deve ser uma hora de 1 a ${CLOCK_HOURS}`,
    props.tunnelClock,
    1,
    CLOCK_HOURS,
  );
  validateIntRange(
    `Dor no curativo deve estar entre 0 e ${MAX_PAIN}`,
    props.painAtDressing,
    0,
    MAX_PAIN,
  );
  validateCodes(
    'Sinais da pele adjacente',
    props.periwoundSkin,
    PERIWOUND_SKIN_SIGNS,
  );
  validateCodes('Sinais de biofilme', props.biofilmSigns, BIOFILM_SIGNS);
}

/** Classificações possíveis para a etiologia da ferida (vazio quando ela não tem escala). */
export function classificationsFor(
  etiology: string | null | undefined,
): readonly string[] {
  if (!etiology) {
    return [];
  }
  return WOUND_CLASSIFICATIONS[etiology as WoundEtiology] ?? [];
}

/** A classificação precisa ser uma das da etiologia da ferida. */
export function validateWoundClassification(
  etiology: string | null | undefined,
  classification: string | null | undefined,
): void {
  if (!classification) {
    return;
  }
  if (!classificationsFor(etiology).includes(classification)) {
    throw new ValidationError(
      `Classificação ${classification} não se aplica à etiologia da ferida`,
    );
  }
}

export interface InfectionScreen {
  nerds: number;
  stonees: number;
  systemic: boolean;
}

/** Conta os sinais de NERDS e STONEES e diz se há sinal sistêmico. */
export function infectionScreen(
  signsCsv: string | null | undefined,
): InfectionScreen {
  const signs = parseCodes(signsCsv);
  const count = (letters: readonly (readonly string[])[]) =>
    letters.filter((letter) => letter.some((sign) => signs.includes(sign)))
      .length;
  return {
    nerds: count(NERDS_SIGNS),
    stonees: count(STONEES_SIGNS),
    systemic: signs.some((sign) => SYSTEMIC_INFECTION_SIGNS.includes(sign)),
  };
}

/** Avisos da triagem de infecção. Nunca bloqueiam: orientam a conduta (ADR-063). */
export function infectionScreenWarnings(screen: InfectionScreen): string[] {
  const rules: Array<[boolean, string]> = [
    [
      screen.systemic,
      'Sinal sistêmico de infecção: encaminhe o paciente para avaliação médica agora.',
    ],
    [
      screen.stonees >= MNEMONIC_THRESHOLD,
      `${screen.stonees} sinais de STONEES: sugere infecção profunda.`,
    ],
    [
      screen.nerds >= MNEMONIC_THRESHOLD,
      `${screen.nerds} sinais de NERDS: sugere infecção superficial.`,
    ],
  ];
  return rules.filter(([applies]) => applies).map(([, message]) => message);
}
