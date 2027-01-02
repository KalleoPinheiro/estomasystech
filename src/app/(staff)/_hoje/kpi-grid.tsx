import { Card } from '@still-void/ui/react';
import Link from 'next/link';
import { RefreshErrorAlert } from '@/components/refresh-error-alert';
import type { Session } from '@/lib/auth/session';
import { formatCurrency } from '@/lib/format';
import { loadBlock } from '@/lib/server/data/load-block';
import { buildMonthSummary } from '@/lib/server/data/month-summary';

export async function KpiGrid({ session }: { session: Session }) {
  const { data: summary, error } = await loadBlock(() =>
    buildMonthSummary(session),
  );
  if (error || !summary) {
    return <RefreshErrorAlert message={error ?? ''} />;
  }

  const cards = [
    {
      label: 'Recebido no mês',
      value: formatCurrency(summary.billing.paidCents),
      href: '/faturamento',
      tone: 'text-success',
    },
    {
      label: 'A receber',
      value: formatCurrency(summary.billing.pendingCents),
      href: '/faturamento',
      tone: 'text-warning',
    },
    {
      label: 'Consultas no mês',
      value: String(summary.appointmentsInMonth),
      href: '/agenda',
      tone: 'text-accent-ink',
    },
    {
      label: 'Faturas pendentes',
      value: String(summary.billing.pendingCount),
      href: '/faturamento',
      tone: 'text-warning',
    },
  ];

  return (
    <div
      data-kpi-grid
      className="mb-4 grid grid-cols-2 gap-3 sm:mb-8 sm:gap-4 lg:grid-cols-4"
    >
      {cards.map((card) => (
        // `w-full`: no celular o link da página é `inline-flex` (alvo de toque, em
        // `globals.css`) e o card encolhia até o texto, sem ocupar a coluna.
        <Link key={card.label} href={card.href} className="w-full">
          <Card className="h-full w-full p-3 transition-colors hover:border-accent sm:p-5">
            <p className="text-ink-3 text-xs sm:text-sm">{card.label}</p>
            <p
              className={`font-bold text-xl sm:mt-1 tabular-nums sm:text-2xl ${card.tone}`}
            >
              {card.value}
            </p>
          </Card>
        </Link>
      ))}
    </div>
  );
}
