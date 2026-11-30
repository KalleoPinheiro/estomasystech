import { ValidationError } from '../shared/errors';
import { newId } from '../shared/id';
import { zonedDateKey } from '../shared/time-zone';

/** Níveis das metas do plano, com o prazo de referência do protocolo da clínica (PRO-RN-56). */
export const CARE_PLAN_GOAL_LEVELS = [
  'seguranca',
  'transicao',
  'reabilitacao',
] as const;
export type CarePlanGoalLevel = (typeof CARE_PLAN_GOAL_LEVELS)[number];

/** Prazo sugerido, em dias a partir de hoje: segurança 0-15, transição 15-45, reabilitação 60+. */
export const GOAL_LEVEL_DEFAULT_DAYS: Record<CarePlanGoalLevel, number> = {
  seguranca: 15,
  transicao: 45,
  reabilitacao: 60,
};

export const CARE_PLAN_GOAL_KINDS = ['livre', 'area'] as const;
export type CarePlanGoalKind = (typeof CARE_PLAN_GOAL_KINDS)[number];

/** Indicador do protocolo: reduzir 30% da área em 4 semanas. */
export const AREA_GOAL_DEFAULT_PERCENT = 30;
export const AREA_GOAL_DEFAULT_DAYS = 28;
export const CARE_PLAN_GOAL_TEXT_MAX = 300;

export type CarePlanGoalStatus = 'atingida' | 'em-andamento' | 'prazo-vencido';

/** Medida de área usada pela meta: a última antes de criar a meta ou a mais recente depois. */
export interface AreaMeasure {
  areaMm2: number;
  measuredAt: Date;
}

export interface CarePlanGoalArea {
  baselineMm2: number;
  /** Quando a medida de partida foi tirada. */
  baselineAt: Date;
  reductionPercent: number;
}

export interface CarePlanGoalState {
  id: string;
  level: CarePlanGoalLevel;
  kind: CarePlanGoalKind;
  description: string | null;
  /** Data civil `AAAA-MM-DD` (ADR-073). */
  deadline: string;
  achievedAt: Date | null;
  area: CarePlanGoalArea | null;
  createdAt: Date;
}

export interface CarePlanGoalProps {
  level: CarePlanGoalLevel;
  kind: CarePlanGoalKind;
  description?: string | null;
  /** Ausente: o prazo sugerido pelo nível (ou 4 semanas na meta de área). */
  deadline?: string | null;
  /** Meta de área: a última medida da ferida e o percentual de redução (padrão 30). */
  baseline?: AreaMeasure | null;
  reductionPercent?: number | null;
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `AAAA-MM-DD` válido no calendário. */
export function isDateKey(value: string): boolean {
  const match = DATE_KEY.exec(value);
  if (!match) return false;
  const [year, month, day] = [match[1], match[2], match[3]].map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Dia civil `days` dias depois do dia de `now` no fuso da clínica. */
export function dateKeyPlusDays(now: Date, days: number): string {
  const [year, month, day] = zonedDateKey(now).split('-').map(Number) as [
    number,
    number,
    number,
  ];
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/** Prazo sugerido para a meta, a partir de hoje. */
export function suggestedGoalDeadline(
  level: CarePlanGoalLevel,
  kind: CarePlanGoalKind,
  now: Date,
): string {
  const days =
    kind === 'area' ? AREA_GOAL_DEFAULT_DAYS : GOAL_LEVEL_DEFAULT_DAYS[level];
  return dateKeyPlusDays(now, days);
}

function normalizeText(value: string | null | undefined): string | null {
  const text = value?.trim().replace(/\s+/g, ' ') ?? '';
  if (text.length > CARE_PLAN_GOAL_TEXT_MAX) {
    throw new ValidationError(
      `Meta deve ter no máximo ${CARE_PLAN_GOAL_TEXT_MAX} caracteres`,
    );
  }
  return text.length > 0 ? text : null;
}

function buildArea(props: CarePlanGoalProps): CarePlanGoalArea {
  const baseline = props.baseline;
  if (!baseline || !(baseline.areaMm2 > 0)) {
    throw new ValidationError(
      'Meta de área precisa de uma avaliação com comprimento e largura medidos',
    );
  }
  const percent = props.reductionPercent ?? AREA_GOAL_DEFAULT_PERCENT;
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) {
    throw new ValidationError(
      'Redução da área deve ser um percentual inteiro de 1 a 100',
    );
  }
  return {
    baselineMm2: baseline.areaMm2,
    baselineAt: baseline.measuredAt,
    reductionPercent: percent,
  };
}

/**
 * Meta do plano de cuidados (#966, PRO-RN-56): nível com prazo de referência; meta livre que a
 * profissional marca como atingida no retorno, ou meta de área que se confere sozinha pela
 * avaliação mais recente.
 */
export class CarePlanGoal {
  private constructor(private readonly state: CarePlanGoalState) {}

  static create(props: CarePlanGoalProps, now: Date): CarePlanGoal {
    if (!CARE_PLAN_GOAL_LEVELS.includes(props.level)) {
      throw new ValidationError('Nível da meta inválido');
    }
    if (!CARE_PLAN_GOAL_KINDS.includes(props.kind)) {
      throw new ValidationError('Tipo de meta inválido');
    }
    const description = normalizeText(props.description);
    if (props.kind === 'livre' && description === null) {
      throw new ValidationError('Descreva a meta');
    }
    const deadline =
      props.deadline?.trim() ||
      suggestedGoalDeadline(props.level, props.kind, now);
    if (!isDateKey(deadline)) {
      throw new ValidationError('Prazo da meta deve ser uma data válida');
    }
    if (deadline < zonedDateKey(now)) {
      throw new ValidationError('Prazo da meta não pode ser no passado');
    }
    return new CarePlanGoal({
      id: newId(),
      level: props.level,
      kind: props.kind,
      description,
      deadline,
      achievedAt: null,
      area: props.kind === 'area' ? buildArea(props) : null,
      createdAt: now,
    });
  }

  static restore(state: CarePlanGoalState): CarePlanGoal {
    return new CarePlanGoal({ ...state });
  }

  /** Meta livre conferida no retorno. A meta de área se confere pela medida, não por clique. */
  markAchieved(now: Date): CarePlanGoal {
    if (this.state.kind === 'area') {
      throw new ValidationError(
        'Meta de área é conferida pela avaliação, não marcada à mão',
      );
    }
    return new CarePlanGoal({ ...this.state, achievedAt: now });
  }

  /** Desfaz a marcação feita por engano. */
  unmarkAchieved(): CarePlanGoal {
    return new CarePlanGoal({ ...this.state, achievedAt: null });
  }

  /** Área-alvo em mm², arredondada para baixo: 30% de redução de 400 é 280. */
  get targetAreaMm2(): number | null {
    const area = this.state.area;
    if (!area) return null;
    return Math.floor((area.baselineMm2 * (100 - area.reductionPercent)) / 100);
  }

  /**
   * Situação no retorno. Meta de área: atingida quando uma medida tirada depois da de partida
   * chega à área-alvo. Sem isso, vencida depois do prazo; senão, em andamento.
   */
  status(now: Date, latest?: AreaMeasure | null): CarePlanGoalStatus {
    if (this.isAchieved(latest)) return 'atingida';
    return zonedDateKey(now) > this.state.deadline
      ? 'prazo-vencido'
      : 'em-andamento';
  }

  private isAchieved(latest: AreaMeasure | null | undefined): boolean {
    if (this.state.kind === 'livre') return this.state.achievedAt !== null;
    const area = this.state.area as CarePlanGoalArea;
    const target = this.targetAreaMm2 as number;
    return (
      !!latest &&
      latest.measuredAt.getTime() > area.baselineAt.getTime() &&
      latest.areaMm2 <= target
    );
  }

  get id(): string {
    return this.state.id;
  }

  get level(): CarePlanGoalLevel {
    return this.state.level;
  }

  get kind(): CarePlanGoalKind {
    return this.state.kind;
  }

  get description(): string | null {
    return this.state.description;
  }

  get deadline(): string {
    return this.state.deadline;
  }

  get achievedAt(): Date | null {
    return this.state.achievedAt;
  }

  get area(): CarePlanGoalArea | null {
    return this.state.area;
  }

  get createdAt(): Date {
    return this.state.createdAt;
  }

  toState(): CarePlanGoalState {
    return { ...this.state };
  }
}
