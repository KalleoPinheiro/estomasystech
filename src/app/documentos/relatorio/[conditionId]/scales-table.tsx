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

/**
 * PUSH na ferida e DET na estomia (#1060): a avaliação de estomia pode trazer os dois escores, e o
 * da estomia é o DET. Sem o tipo da condição, vale o primeiro preenchido.
 */
function pushOrDet(assessment: AssessmentDto, kind?: string): string {
  const push = assessment.pushScore != null && kind !== 'stoma';
  if (push) return `PUSH ${assessment.pushScore}`;
  const det = assessment.detScore != null && kind !== 'wound';
  if (det) return `DET ${assessment.detScore}`;
  return '—';
}

/**
 * Série das escalas no relatório (#962): PUSH ou DET, RESVECH 2.0 e Braden por data. Só aparece
 * quando alguma avaliação tem Braden ou RESVECH; a tabela das avaliações segue igual.
 */
export function ScalesTable({
  assessments,
  kind,
}: {
  assessments: readonly AssessmentDto[];
  /** Tipo da condição (`wound` ou `stoma`), para escolher entre PUSH e DET. */
  kind?: string;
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
                <TableCell className="py-1 pr-2">
                  {pushOrDet(a, kind)}
                </TableCell>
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
