import type {
  CarePlanGoalLevel,
  CarePlanGoalStatus,
} from '@/domain/clinical/care-plan-goal';
import type { CarePlanGoalDto } from '@/lib/dto';

/** Rótulos dos níveis com o prazo de referência do protocolo (PRO-RN-56). */
export const CARE_PLAN_GOAL_LEVEL_LABELS: Record<CarePlanGoalLevel, string> = {
  seguranca: 'Segurança (até 15 dias)',
  transicao: 'Transição e treino (15 a 45 dias)',
  reabilitacao: 'Reabilitação (acima de 45 dias)',
};

export const CARE_PLAN_GOAL_STATUS_LABELS: Record<CarePlanGoalStatus, string> =
  {
    atingida: 'Atingida',
    'em-andamento': 'Em andamento',
    'prazo-vencido': 'Prazo vencido',
  };

/** Cor do selo: as chaves do `StatusBadge` (concluído, agendado, falta). */
export const CARE_PLAN_GOAL_STATUS_BADGE: Record<CarePlanGoalStatus, string> = {
  atingida: 'completed',
  'em-andamento': 'scheduled',
  'prazo-vencido': 'no_show',
};

const cm2 = (mm2: number): string =>
  `${(mm2 / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} cm²`;

/** "Reduzir 30%: de 4 cm² para 2,8 cm² · última medida 3 cm²". */
export function goalAreaSummary(
  area: NonNullable<CarePlanGoalDto['area']>,
): string {
  const base = `Reduzir ${area.reductionPercent}% da área: de ${cm2(area.baselineMm2)} para ${cm2(area.targetMm2)}`;
  return area.latestMm2 === null
    ? base
    : `${base} · última medida ${cm2(area.latestMm2)}`;
}
