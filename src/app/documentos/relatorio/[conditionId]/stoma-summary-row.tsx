import { TableCell, TableRow } from '@still-void/ui/react';
import { TableVisibleWidth } from '@/components/table-visible-width';
import type { AssessmentDto } from '@/lib/dto';
import {
  hasHighOutput,
  stomaAssessmentSummary,
} from '@/lib/stoma-assessment-summary';

/** Colunas da tabela de avaliações; a linha da estomia ocupa todas (#1058). */
const REPORT_COLUMNS = 7;

/**
 * Resumo da estomia numa linha de largura total abaixo da avaliação (#1058),
 * em vez de dentro de "Infecção / Bordas". Folha P&B: o alto débito se
 * destaca em negrito, não em cor.
 */
export function StomaSummaryRow({ assessment }: { assessment: AssessmentDto }) {
  const summary = stomaAssessmentSummary(assessment.stoma);
  if (!summary) {
    return null;
  }
  return (
    <TableRow className="border-black/60 border-b">
      <TableCell colSpan={REPORT_COLUMNS} className="pt-0 pb-1">
        <TableVisibleWidth>
          <span>Estomia: </span>
          <span
            className={
              hasHighOutput(assessment.stoma) ? 'font-bold' : undefined
            }
          >
            {summary}
          </span>
        </TableVisibleWidth>
      </TableCell>
    </TableRow>
  );
}
