import type { AssessmentDto } from '@/lib/dto';
import {
  BIOFILM_SIGN_LABELS,
  INFECTION_LEVEL_LABELS,
  PERIWOUND_SKIN_LABELS,
  WOUND_CLASSIFICATION_LABELS,
  WOUND_EDGE_LABELS,
} from '@/lib/format';

/** Resumo de Infecção/Inflamação e Bordas para a tabela de avaliações. */
export function timeSummary(assessment: AssessmentDto): string {
  const parts = [
    assessment.infectionLevel
      ? (INFECTION_LEVEL_LABELS[assessment.infectionLevel] ??
        assessment.infectionLevel)
      : null,
    assessment.woundEdges
      ? `Bordas: ${(WOUND_EDGE_LABELS[assessment.woundEdges] ?? assessment.woundEdges).toLowerCase()}`
      : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(' · ') : '—';
}

/** Perfil de tecido ("Granulação 60% · Esfacelo 40%") quando há percentuais registrados. */
export function tissueProfile(assessment: AssessmentDto): string | null {
  const parts = [
    ['Granulação', assessment.granulationPct],
    ['Epitelização', assessment.epithelialPct],
    ['Esfacelo', assessment.sloughPct],
    ['Necrose', assessment.necroticPct],
  ]
    .filter(([, pct]) => pct != null)
    .map(([label, pct]) => `${label} ${pct}%`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

const joinLabels = (codes: string[], labels: Record<string, string>) =>
  codes.map((code) => (labels[code] ?? code).toLowerCase()).join(', ');

/**
 * Túnel com a profundidade e a posição. Só a posição gravada também aparece, marcada como
 * "profundidade não medida", para o dado não sumir da série nem do relatório (#1047).
 */
function tunnelSummary({
  tunnelDepthMm,
  tunnelClock,
}: AssessmentDto): string | null {
  const clock = tunnelClock ? ` às ${tunnelClock}h` : '';
  if (tunnelDepthMm != null) {
    return `Túnel ${tunnelDepthMm} mm${clock}`;
  }
  return clock ? `Túnel${clock} (profundidade não medida)` : null;
}

/**
 * Campos do modelo da clínica (#959) numa linha, para a série na ficha e no relatório:
 * classificação, túnel, pele adjacente, dor no curativo e biofilme. Null quando nenhum foi
 * preenchido (avaliação antiga não muda).
 */
export function woundExtrasSummary(assessment: AssessmentDto): string | null {
  const tunnel = tunnelSummary(assessment);
  const parts = [
    assessment.woundClassification
      ? (WOUND_CLASSIFICATION_LABELS[assessment.woundClassification] ??
        assessment.woundClassification)
      : null,
    tunnel,
    assessment.periwoundSkin?.length
      ? `Pele adjacente: ${joinLabels(assessment.periwoundSkin, PERIWOUND_SKIN_LABELS)}`
      : null,
    assessment.painAtDressing != null
      ? `Dor no curativo ${assessment.painAtDressing}/10`
      : null,
    assessment.biofilmSigns?.length
      ? `Biofilme: ${joinLabels(assessment.biofilmSigns, BIOFILM_SIGN_LABELS)}`
      : null,
  ].filter((part): part is string => part != null);
  return parts.length > 0 ? parts.join(' · ') : null;
}
