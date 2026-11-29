import { ValidationError } from '../shared/errors';

/**
 * Perfil da estomia (#960, 1ª parte): a cirurgia de confecção e o que descreve a estomia e não
 * muda a cada consulta (temporária ou definitiva, alça ou terminal, quadrante). Fica na condição,
 * como o perfil da ferida (PRO-RN-49). A data da cirurgia é o início da condição. Códigos estáveis
 * em inglês; rótulos em pt-BR em `src/lib/format.ts`. Fonte: modelo de avaliação inicial da
 * clínica (`docs/clinico/aceleradores-estomaterapia.md` § 2.2).
 */
export const STOMA_SURGERY_URGENCIES = ['elective', 'urgent'] as const;
export type StomaSurgeryUrgency = (typeof STOMA_SURGERY_URGENCIES)[number];

export const STOMA_PERMANENCES = ['temporary', 'permanent'] as const;
export type StomaPermanence = (typeof STOMA_PERMANENCES)[number];

export const STOMA_CONSTRUCTIONS = ['loop', 'end', 'double_barrel'] as const;
export type StomaConstruction = (typeof STOMA_CONSTRUCTIONS)[number];

/** Quadrantes do abdome, mais a linha média (epigástrio e hipogástrio/umbilical). */
export const STOMA_QUADRANTS = [
  'right_upper',
  'left_upper',
  'right_lower',
  'left_lower',
  'midline',
] as const;
export type StomaQuadrant = (typeof STOMA_QUADRANTS)[number];

export interface StomaProfileProps {
  surgeryUrgency?: string | null;
  preopMarking?: boolean | null;
  permanence?: string | null;
  construction?: string | null;
  quadrant?: string | null;
}

function validateEnum(
  label: string,
  value: string | null | undefined,
  allowed: readonly string[],
): void {
  if (value != null && !allowed.includes(value)) {
    throw new ValidationError(`${label} inválido: ${value}`);
  }
}

/** Valida o perfil; todos os campos são opcionais (estomia antiga segue válida). */
export function validateStomaProfile(props: StomaProfileProps): void {
  validateEnum(
    'Caráter da cirurgia',
    props.surgeryUrgency,
    STOMA_SURGERY_URGENCIES,
  );
  validateEnum('Tempo de permanência', props.permanence, STOMA_PERMANENCES);
  validateEnum('Tipo de construção', props.construction, STOMA_CONSTRUCTIONS);
  validateEnum('Quadrante', props.quadrant, STOMA_QUADRANTS);
}

/** Perfil gravado: só estomia tem perfil de estomia; em ferida fica nulo. */
export function normalizeStomaProfile(
  kind: string,
  props: StomaProfileProps,
): Required<StomaProfileProps> {
  if (kind !== 'stoma') {
    return {
      surgeryUrgency: null,
      preopMarking: null,
      permanence: null,
      construction: null,
      quadrant: null,
    };
  }
  return {
    surgeryUrgency: props.surgeryUrgency ?? null,
    preopMarking: props.preopMarking ?? null,
    permanence: props.permanence ?? null,
    construction: props.construction ?? null,
    quadrant: props.quadrant ?? null,
  };
}
