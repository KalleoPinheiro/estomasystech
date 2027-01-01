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
  period,
  children,
}: {
  result: SoloResultDto;
  period: string;
  /** O quadro de repasses, que continua acessível. */
  children: React.ReactNode;
}) {
  const month = monthLabelPtBr(period);
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="resultado-do-mes" data-solo-result>
        <h2 id="resultado-do-mes" className="mb-3 font-semibold text-lg">
          Seu resultado em {month}
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:max-w-2xl">
          <MetricCard
            label="Você recebeu"
            value={formatCurrency(result.receivedCents)}
            accent="text-success"
            delta="Pagamentos das faturas emitidas neste mês"
          />
          <MetricCard
            label="Falta receber"
            value={formatCurrency(result.receivableCents)}
            accent="text-warning"
            delta="Faturas emitidas neste mês e ainda não pagas"
          />
        </div>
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
