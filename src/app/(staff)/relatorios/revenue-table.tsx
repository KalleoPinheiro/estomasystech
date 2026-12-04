import {
  Card,
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@still-void/ui/react';
import type { MonthlyReport } from '@/application/reports/get-monthly-report';
import { EmptyState } from '@/components/feedback';
import { formatCurrency } from '@/lib/format';

type RevenueRow = MonthlyReport['revenueByProcedure'][number];

function marginTone(row: RevenueRow): string {
  if (!row.supplyCostKnown) return 'text-ink-3';
  return row.marginCents >= 0 ? 'text-success' : 'text-danger';
}

function summarizeRevenueTotals(rows: RevenueRow[], knownRows: RevenueRow[]) {
  const count = rows.reduce((sum, row) => sum + row.count, 0);
  const totalCents = rows.reduce((sum, row) => sum + row.totalCents, 0);
  const hasKnown = knownRows.length > 0;
  const supplyCostCents = knownRows.reduce(
    (sum, row) => sum + row.supplyCostCents,
    0,
  );
  const marginCents = knownRows.reduce((sum, row) => sum + row.marginCents, 0);
  return {
    count,
    totalLabel: formatCurrency(totalCents),
    supplyCostLabel: hasKnown ? formatCurrency(supplyCostCents) : 'Não apurado',
    marginLabel: hasKnown ? formatCurrency(marginCents) : '—',
  };
}

function RevenueProcedureRow({ row }: { row: RevenueRow }) {
  return (
    <TableRow>
      <TableCell label="Procedimento" className="py-2">
        {row.procedure}
      </TableCell>
      <TableCell label="Qtde" className="py-2 text-right">
        {row.count}
      </TableCell>
      <TableCell label="Receita" className="py-2 text-right font-medium">
        {formatCurrency(row.totalCents)}
      </TableCell>
      <TableCell label="Insumos" className="py-2 text-right text-ink-3">
        {row.supplyCostKnown
          ? formatCurrency(row.supplyCostCents)
          : 'Não apurado'}
      </TableCell>
      <TableCell
        label="Margem"
        className={`py-2 text-right font-medium ${marginTone(row)}`}
      >
        {row.supplyCostKnown ? formatCurrency(row.marginCents) : '—'}
      </TableCell>
    </TableRow>
  );
}

function RevenueTableFooter({
  rows,
  knownRows,
}: {
  rows: RevenueRow[];
  knownRows: RevenueRow[];
}) {
  const totals = summarizeRevenueTotals(rows, knownRows);
  return (
    <TableFooter>
      <TableRow>
        <TableCell className="py-2 font-semibold">Total</TableCell>
        <TableCell label="Qtde" className="py-2 text-right font-semibold">
          {totals.count}
        </TableCell>
        <TableCell label="Receita" className="py-2 text-right font-semibold">
          {totals.totalLabel}
        </TableCell>
        <TableCell label="Insumos" className="py-2 text-right font-semibold">
          {totals.supplyCostLabel}
        </TableCell>
        <TableCell label="Margem" className="py-2 text-right font-semibold">
          {totals.marginLabel}
        </TableCell>
      </TableRow>
    </TableFooter>
  );
}

function RevenueCostNotices({
  hasUnknownCost,
  unattributedSupplyCostCents,
}: {
  hasUnknownCost: boolean;
  unattributedSupplyCostCents: number;
}) {
  return (
    <>
      {hasUnknownCost && (
        <p className="mt-3 text-ink-3 text-xs">
          Procedimento sem saída de insumo vinculada às consultas: custo e
          margem não apurados (a margem não é igual à receita). Vincule o kit ou
          as saídas para apurar.
        </p>
      )}
      {unattributedSupplyCostCents > 0 && (
        <p className="mt-3 text-warning text-xs">
          Custo de insumos não vinculado a consulta no mês:{' '}
          <strong>{formatCurrency(unattributedSupplyCostCents)}</strong> —
          vincule as saídas de atendimento à consulta para margem completa.
        </p>
      )}
    </>
  );
}

/** Receita e margem por procedimento do mês, com o total e os avisos de custo não apurado. */
export function RevenueTable({ report }: { report: MonthlyReport }) {
  const rows = report.revenueByProcedure;
  const knownRows = rows.filter((row) => row.supplyCostKnown);
  return (
    <Card as="section" className="p-5">
      <h2 className="mb-3 font-semibold text-lg">
        Receita e margem por procedimento (concluídas)
      </h2>
      {rows.length === 0 ? (
        <EmptyState message="Nenhuma consulta concluída no mês." />
      ) : (
        <>
          <div className="overflow-x-auto">
            <Table stack className="w-full text-left text-sm">
              <TableHeader>
                <TableRow>
                  <TableHead className="py-2">Procedimento</TableHead>
                  <TableHead className="py-2 text-right">Qtde</TableHead>
                  <TableHead className="py-2 text-right">Receita</TableHead>
                  <TableHead className="py-2 text-right">Insumos</TableHead>
                  <TableHead className="py-2 text-right">Margem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <RevenueProcedureRow key={row.procedure} row={row} />
                ))}
              </TableBody>
              <RevenueTableFooter rows={rows} knownRows={knownRows} />
            </Table>
          </div>
          <RevenueCostNotices
            hasUnknownCost={knownRows.length < rows.length}
            unattributedSupplyCostCents={report.unattributedSupplyCostCents}
          />
        </>
      )}
    </Card>
  );
}
