import { Card } from '@still-void/ui/react';
import Link from 'next/link';
import { MetricCard } from '@/components/metric-card';
import type { PayoutStatementDto, SoloResultDto } from '@/lib/dto';
import { formatCurrency, monthLabelPtBr, shiftMonth } from '@/lib/format';

const PAYOUTS_ID = 'fechamento-de-repasses';
const NOTICE_LINK =
  'mt-1 inline-flex min-h-11 items-center font-medium text-accent-ink text-sm hover:underline';

/** Mês já fechado para a colega não aceita outro fechamento. */
const canStillClose = (row: PayoutStatementDto) => !row.closedPayout;

/** Colega desativada com sessão já liberada: o valor é dela e ainda não foi pago. */
function OwedToColleagues({
  rows,
  period,
}: {
  rows: readonly PayoutStatementDto[];
  period: string;
}) {
  const nextMonth = shiftMonth(period, 1);
  return (
    <Card as="section" aria-labelledby="repasse-a-pagar" className="p-5">
      <h2 id="repasse-a-pagar" className="font-semibold text-lg">
        Repasse a pagar
      </h2>
      <ul className="mt-2 flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row.professionalId} className="break-words">
            {row.professionalName} (cadastro desativado):{' '}
            <strong>{formatCurrency(row.payableCents)}</strong>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-ink-3 text-sm">
        Os valores do seu resultado não descontam este repasse.
      </p>
      {rows.some((row) => row.closedPayout) && (
        <div className="mt-2 text-ink-3 text-sm">
          <p>
            Valor liberado depois do fechamento de {monthLabelPtBr(period)}{' '}
            entra no fechamento seguinte.
          </p>
          <Link href={`/repasses?month=${nextMonth}`} className={NOTICE_LINK}>
            Ir para {monthLabelPtBr(nextMonth)}
          </Link>
        </div>
      )}
      {rows.some(canStillClose) && (
        <Link href={`#${PAYOUTS_ID}`} className={NOTICE_LINK}>
          Ir para o fechamento
        </Link>
      )}
    </Card>
  );
}

/**
 * Abertura da tela para quem atende sozinha (DEV-268): o dinheiro dela no mês
 * vem primeiro; o repasse, que seria dela para ela mesma, fica recolhido.
 * Repasse em aberto de colega desativada é avisado no topo e abre o quadro
 * (DEV-273).
 */
export function SoloResult({
  result,
  receivedInMonthCents,
  rows,
  period,
  children,
}: {
  result: SoloResultDto;
  /** Pagamentos com data neste mês, de qualquer fatura (DEV-272). */
  receivedInMonthCents: number;
  /** O quadro do mês, para achar o que ainda é devido a quem saiu da equipe. */
  rows: readonly PayoutStatementDto[];
  period: string;
  /** O quadro de repasses, que continua acessível. */
  children: React.ReactNode;
}) {
  const month = monthLabelPtBr(period);
  const invoicesOf = `das faturas de ${month.toLowerCase()}`;
  const owed = rows.filter((row) => !row.active && row.payableCents > 0);
  const closable = owed.some(canStillClose);
  return (
    <div className="flex flex-col gap-6">
      {owed.length > 0 && <OwedToColleagues rows={owed} period={period} />}
      <section aria-labelledby="resultado-do-mes" data-solo-result>
        <h2 id="resultado-do-mes" className="mb-3 font-semibold text-lg">
          Seu resultado em {month}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:max-w-2xl">
          <MetricCard
            label={`Recebido ${invoicesOf}`}
            value={formatCurrency(result.receivedCents)}
            accent="text-success"
          />
          <MetricCard
            label={`Falta receber ${invoicesOf}`}
            value={formatCurrency(result.receivableCents)}
            accent="text-warning"
          />
        </div>
        <p className="mt-3 text-ink-3 text-sm">
          Conta pelo mês em que a fatura foi emitida, não pelo dia do pagamento.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:max-w-2xl">
          <MetricCard
            label={`Recebido em ${month.toLowerCase()}, pelo dia do pagamento`}
            value={formatCurrency(receivedInMonthCents)}
            accent="text-success"
          />
        </div>
        <p className="mt-3 text-ink-3 text-sm">
          Soma os pagamentos com data neste mês, mesmo de faturas de outros
          meses.
        </p>
        <Link
          href="/faturamento"
          className="mt-3 inline-flex min-h-11 items-center font-medium text-accent-ink text-sm hover:underline"
        >
          Ver as faturas
        </Link>
      </section>

      <details id={PAYOUTS_ID} data-solo-payouts open={closable}>
        <summary className="flex min-h-11 cursor-pointer items-center font-medium text-ink-2 text-sm hover:underline">
          Ver fechamento e histórico de repasses
        </summary>
        <p className="mb-3 text-ink-3 text-sm">
          O repasse é a parte de cada profissional quando há equipe.{' '}
          {closable
            ? 'O valor de quem saiu da equipe fica em aberto até você registrar o pagamento aqui.'
            : 'Atendendo sozinha, você não precisa fechar repasse para receber.'}
        </p>
        {children}
      </details>
    </div>
  );
}
