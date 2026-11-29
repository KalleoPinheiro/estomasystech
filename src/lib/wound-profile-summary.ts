import { evolutionDays } from '@/domain/clinical/wound-profile';
import type { ConditionDto } from '@/lib/dto';
import {
  formatEvolutionTime,
  WOUND_CHRONICITY_LABELS,
  WOUND_ETIOLOGY_LABELS,
} from '@/lib/format';

type WoundSummaryFields = Pick<
  ConditionDto,
  'startedAt' | 'etiology' | 'chronicity' | 'recurrent'
>;

/** Número de cada ferida do paciente, pela ordem de cadastro (Ferida 1, Ferida 2...). */
export function woundNumbers(
  conditions: Pick<ConditionDto, 'id' | 'kind' | 'createdAt'>[],
): Map<string, number> {
  const wounds = conditions
    .filter((condition) => condition.kind === 'wound')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return new Map(wounds.map((wound, index) => [wound.id, index + 1]));
}

/** Resumo do perfil da ferida na linha da condição: etiologia, cronicidade, recidiva e tempo. */
export function woundProfileSummary(
  condition: WoundSummaryFields,
  now: Date = new Date(),
): string[] {
  const days = evolutionDays(
    condition.startedAt ? new Date(condition.startedAt) : null,
    now,
  );
  const evolution = formatEvolutionTime(days);
  return [
    condition.etiology ? WOUND_ETIOLOGY_LABELS[condition.etiology] : null,
    condition.chronicity ? WOUND_CHRONICITY_LABELS[condition.chronicity] : null,
    condition.recurrent ? 'Recidiva' : null,
    evolution ? `evolução de ${evolution}` : null,
  ].filter((part): part is string => part != null);
}
