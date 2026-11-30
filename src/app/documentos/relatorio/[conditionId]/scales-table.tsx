import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@still-void/ui/react';
import type { AssessmentDto } from '@/lib/dto';
import { formatDate } from '@/lib/format';
import { bradenLabel, resvechLabel } from '@/lib/wound-scales-summary';

function pushOrDet(assessment: AssessmentDto): string {
  if (assessment.pushScore != null) return `PUSH ${assessment.pushScore}`;
  if (assessment.detScore != null) return `DET ${assessment.detScore}`;
  return '—';
}

/**
 * Série das escalas no relatório (#962): PUSH ou DET, RESVECH 2.0 e Braden por data. Só aparece
 * quando alguma avaliação tem Braden ou RESVECH; a tabela das avaliações segue igual.
 */
export function ScalesTable({
  assessments,
}: {
  assessments: readonly AssessmentDto[];
}) {
  const rows = assessments.filter((a) => a.braden || a.resvech);
  if (rows.length === 0) {
    return null;
  }
  return (
    <>
      <h3 className="mt-6 mb-2 font-semibold">Escalas</h3>
      {/* SPEC_DEVIATION: override neutro de impressão (AD-006), como a tabela das avaliações. */}
      <div className="overflow-x-auto">
        <Table className="w-full border-collapse text-black text-xs print:text-[9px]">
          <TableHeader>
            <TableRow className="border-black border-b text-left">
              <TableHead className="py-1 pr-2 text-black">Data</TableHead>
              <TableHead className="py-1 pr-2 text-black">PUSH/DET</TableHead>
              <TableHead className="py-1 pr-2 text-black">
                RESVECH 2.0
              </TableHead>
              <TableHead className="py-1 text-black">Braden</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((a) => (
              <TableRow key={a.id} className="border-black/60 border-b">
                <TableCell className="py-1 pr-2">
                  {formatDate(a.createdAt)}
                </TableCell>
                <TableCell className="py-1 pr-2">{pushOrDet(a)}</TableCell>
                <TableCell className="py-1 pr-2">
                  {resvechLabel(a) ?? '—'}
                </TableCell>
                <TableCell className="py-1">{bradenLabel(a) ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
