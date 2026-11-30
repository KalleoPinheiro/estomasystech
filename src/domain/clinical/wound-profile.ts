import { ValidationError } from '../shared/errors';
import { civilDaysUntil } from '../shared/time-zone';

/**
 * Perfil da ferida (#959): etiologia, se é aguda ou crônica e se é recidiva. Fica na condição,
 * não na avaliação, porque descreve a lesão e não muda a cada consulta. Códigos estáveis em
 * inglês; os rótulos em pt-BR ficam em `src/lib/format.ts`. Fonte: modelo de avaliação inicial
 * da clínica (`docs/clinico/aceleradores-estomaterapia.md` § 2.1).
 */
export const WOUND_ETIOLOGIES = [
  'pressure_injury',
  'burn',
  'dehiscence',
  'malignant',
  'radiodermatitis',
  'skin_tear',
  'incontinence_dermatitis',
  'marsi',
  'peristomal_dermatitis',
  'kennedy_terminal',
  'venous',
  'arterial',
  'mixed',
  'diabetic_foot',
  'other',
] as const;
export type WoundEtiology = (typeof WOUND_ETIOLOGIES)[number];

export const WOUND_CHRONICITIES = ['acute', 'chronic'] as const;
export type WoundChronicity = (typeof WOUND_CHRONICITIES)[number];

/** Ferida aberta há mais de 90 dias costuma ser chamada de crônica (§ 2.1). */
export const CHRONIC_AFTER_DAYS = 90;

export interface WoundProfileProps {
  etiology?: string | null;
  chronicity?: string | null;
  recurrent?: boolean | null;
}

function validateEnum(
  label: string,
  value: string | null | undefined,
  allowed: readonly string[],
): void {
  if (value != null && !allowed.includes(value)) {
    throw new ValidationError(`${label} inválida: ${value}`);
  }
}

/** Valida o perfil; todos os campos são opcionais (condição antiga segue válida). */
export function validateWoundProfile(props: WoundProfileProps): void {
  validateEnum('Etiologia', props.etiology, WOUND_ETIOLOGIES);
  validateEnum('Cronicidade', props.chronicity, WOUND_CHRONICITIES);
}

/** Perfil gravado: só ferida tem etiologia, cronicidade e recidiva; em estomia fica nulo. */
export function normalizeWoundProfile(
  kind: string,
  props: WoundProfileProps,
): Required<WoundProfileProps> {
  if (kind !== 'wound') {
    return { etiology: null, chronicity: null, recurrent: null };
  }
  return {
    etiology: props.etiology ?? null,
    chronicity: props.chronicity ?? null,
    recurrent: props.recurrent ?? null,
  };
}

/**
 * Dias de calendário desde o início da lesão (tempo de evolução), ou null sem data de início.
 * O início é data civil (ADR-073): conta do dia digitado até hoje no fuso da clínica (#1044).
 */
export function evolutionDays(
  startedAt: Date | null | undefined,
  now: Date,
): number | null {
  if (!startedAt) {
    return null;
  }
  return Math.max(civilDaysUntil(startedAt, now), 0);
}

/**
 * Aviso de coerência entre a cronicidade marcada e o tempo de evolução. Nunca bloqueia: quem
 * classifica é a profissional (mesma regra dos avisos de infecção, ADR-063).
 */
export function chronicityWarning(
  chronicity: string | null | undefined,
  days: number | null,
): string | null {
  if (days == null) {
    return null;
  }
  if (chronicity === 'acute' && days > CHRONIC_AFTER_DAYS) {
    return `A lesão tem mais de ${CHRONIC_AFTER_DAYS} dias; confira se não é crônica.`;
  }
  return null;
}
