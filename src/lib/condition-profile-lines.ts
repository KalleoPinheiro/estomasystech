import type { ConditionDto } from '@/lib/dto';
import { CONDITION_KIND_LABELS } from '@/lib/format';
import { stomaProfileSummary } from '@/lib/stoma-profile-summary';
import { woundProfileSummary } from '@/lib/wound-profile-summary';

type ProfileFields = Pick<
  ConditionDto,
  | 'kind'
  | 'startedAt'
  | 'etiology'
  | 'chronicity'
  | 'recurrent'
  | 'surgeryUrgency'
  | 'preopMarking'
  | 'permanence'
  | 'construction'
  | 'quadrant'
>;

export type ConditionProfileLine = { label: string; parts: string[] };

/**
 * Linha de perfil do relatório de evolução, rotulada pelo tipo da condição (#1056):
 * a estomia nunca sai como "Ferida"; o tempo de evolução vai na própria linha da estomia.
 */
export function conditionProfileLines(
  condition: ProfileFields,
  now: Date = new Date(),
): ConditionProfileLine[] {
  const general = woundProfileSummary(condition, now);
  const parts =
    condition.kind === 'stoma'
      ? [...stomaProfileSummary(condition), ...general]
      : general;
  if (parts.length === 0) return [];
  const label = CONDITION_KIND_LABELS[condition.kind] ?? condition.kind;
  return [{ label, parts }];
}
