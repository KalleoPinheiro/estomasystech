import Link from 'next/link';
import { MetricCard } from '@/components/metric-card';
import type { SoloResultDto } from '@/lib/dto';
import { formatCurrency, monthLabelPtBr } from '@/lib/format';

/**
 * Abertura da tela para quem atende sozinha (DEV-268): o dinheiro dela no mês
 * vem primeiro; o repasse, que seria dela para ela mesma, fica recolhido.
 */
export function SoloResult({
  result,
  receivedInMonthCents,
  period,
  children,
}: {
  result: SoloResultDto;
  /** Pagamentos com data neste mês, de qualquer fatura (DEV-272). */
  receivedInMonthCents: number;
  period: string;
  /** O quadro de repasses, que continua acessível. */
  children: React.ReactNode;
}) {
  const month = monthLabelPtBr(period);
  const invoicesOf = `das faturas de ${month.toLowerCase()}`;
  return (
    <div className="flex flex-col gap-6">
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

      <details data-solo-payouts>
        <summary className="flex min-h-11 cursor-pointer items-center font-medium text-ink-2 text-sm hover:underline">
          Ver fechamento e histórico de repasses
        </summary>
        <p className="mb-3 text-ink-3 text-sm">
          O repasse é a parte de cada profissional quando há equipe. Atendendo
          sozinha, você não precisa fechar repasse para receber.
        </p>
        {children}
      </details>
    </div>
  );
}
