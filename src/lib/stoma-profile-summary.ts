import type { ConditionDto } from '@/lib/dto';
import {
  STOMA_CONSTRUCTION_LABELS,
  STOMA_PERMANENCE_LABELS,
  STOMA_QUADRANT_LABELS,
  STOMA_SURGERY_URGENCY_LABELS,
} from '@/lib/format';

type StomaSummaryFields = Pick<
  ConditionDto,
  'surgeryUrgency' | 'preopMarking' | 'permanence' | 'construction' | 'quadrant'
>;

function label(
  labels: Record<string, string>,
  code: string | null | undefined,
): string | null {
  return code ? (labels[code] ?? code) : null;
}

function markingLabel(marking: boolean | null | undefined): string | null {
  if (marking == null) {
    return null;
  }
  return marking
    ? 'com demarcação pré-operatória'
    : 'sem demarcação pré-operatória';
}

/** Resumo do perfil da estomia (#960): permanência, construção, quadrante e cirurgia. */
export function stomaProfileSummary(condition: StomaSummaryFields): string[] {
  return [
    label(STOMA_PERMANENCE_LABELS, condition.permanence),
    label(STOMA_CONSTRUCTION_LABELS, condition.construction),
    label(STOMA_QUADRANT_LABELS, condition.quadrant),
    label(STOMA_SURGERY_URGENCY_LABELS, condition.surgeryUrgency),
    markingLabel(condition.preopMarking),
  ].filter((part): part is string => part != null);
}
