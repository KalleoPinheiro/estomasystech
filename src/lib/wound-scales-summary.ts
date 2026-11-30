import type { AssessmentDto } from '@/lib/dto';
import { BRADEN_RISK_LABELS } from '@/lib/format';

type ScalesFields = Pick<AssessmentDto, 'braden' | 'resvech'>;

/** "Braden 12 (risco alto)", ou "Braden incompleta" quando faltam itens; null sem Braden. */
export function bradenLabel(assessment: ScalesFields): string | null {
  const braden = assessment.braden;
  if (!braden) {
    return null;
  }
  if (braden.score == null) {
    return 'Braden incompleta';
  }
  const risk = braden.risk ? BRADEN_RISK_LABELS[braden.risk] : null;
  return risk ? `Braden ${braden.score} (${risk})` : `Braden ${braden.score}`;
}

/** "RESVECH 14", ou "RESVECH incompleta"; null sem RESVECH. */
export function resvechLabel(assessment: ScalesFields): string | null {
  const resvech = assessment.resvech;
  if (!resvech) {
    return null;
  }
  return resvech.score == null
    ? 'RESVECH incompleta'
    : `RESVECH ${resvech.score}`;
}

/** As duas escalas numa linha, para a série na ficha. Null sem nenhuma. */
export function scalesSummary(assessment: ScalesFields): string | null {
  const parts = [resvechLabel(assessment), bradenLabel(assessment)].filter(
    (part): part is string => part != null,
  );
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Braden em risco alto ou muito alto ganha destaque na série. */
export function isBradenHighRisk(assessment: ScalesFields): boolean {
  const risk = assessment.braden?.risk;
  return risk === 'high' || risk === 'very_high';
}
