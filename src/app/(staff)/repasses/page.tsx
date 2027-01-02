import { Icon } from '@still-void/ui/react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { RefreshErrorAlert } from '@/components/refresh-error-alert';
import { zonedMonthKey } from '@/domain/shared/time-zone';
import { PAYOUT_PERIOD_REGEX, previousPeriod } from '@/lib/dto';
import { monthLabelPtBr, shiftMonth } from '@/lib/format';
import { loadBlock } from '@/lib/server/data/load-block';
import {
  getClinicPayoutsFor,
  getOwnPayoutsFor,
} from '@/lib/server/data/payouts';
import { getSoloMode } from '@/lib/server/data/practice';
import {
  getReceivedInMonthFor,
  getSoloResultFor,
} from '@/lib/server/data/solo-result';
import { requireStaffPage, requireStaffPageFor } from '@/lib/server/session';
import { SOLO_PAYOUTS_LABEL } from '@/lib/staff-menu';
import { staffMetadata } from '@/lib/staff-metadata';
import { PayoutsBoard } from './payouts-board';
import { SoloResult } from './solo-result';

const NAV_LINK =
  'inline-flex size-11 items-center justify-center rounded-md border border-border-strong text-ink-2 hover:bg-surface-2';

/** Aba do navegador com o nome que ela vê no menu (DEV-273); nos demais vale o do `layout.tsx`. */
export async function generateMetadata(): Promise<Metadata> {
  const session = await requireStaffPage({ next: '/repasses' });
  return (await getSoloMode(session)) ? staffMetadata(SOLO_PAYOUTS_LABEL) : {};
}

/**
 * Repasses no servidor (#547, ADR-069): o extrato do mês chega no HTML, pelo
 * papel (o Admin vê a clínica; o Profissional só o próprio extrato) e sem
 * chamar `/api`. O mês é `?month=AAAA-MM` num `Link` e, sem ele, o mês atual: é
 * onde está a sessão que acabou de ser paga (DEV-268). O mês anterior, o próximo
 * a fechar, fica a um clique. Fechar e cancelar repasse são Server Actions
 * (`payout-actions.ts`) com auditoria na mesma transação.
 */
export default async function PayoutsPage(props?: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const session = await requireStaffPageFor('/repasses');
  const now = new Date();
  const currentMonth = zonedMonthKey(now);
  const requested = (await props?.searchParams)?.month;
  const month =
    requested && PAYOUT_PERIOD_REGEX.test(requested) ? requested : currentMonth;
  const own = session.role === 'profissional';
  const { data, error } = await loadBlock(() =>
    own
      ? getOwnPayoutsFor(session, month)
      : getClinicPayoutsFor(session, month),
  );
  const solo = await loadBlock(async () => {
    const result = data && (await getSoloResultFor(session, data));
    return result
      ? {
          result,
          receivedInMonthCents: await getReceivedInMonthFor(session, month),
        }
      : null;
  });
  const board = data && (
    <PayoutsBoard
      data={data}
      period={month}
      periodEnded={month < currentMonth}
      lastEndedPeriod={previousPeriod(now)}
    />
  );

  const clinicTitle = solo.data ? SOLO_PAYOUTS_LABEL : 'Repasses';
  const title = data?.scope === 'own' ? 'Meus repasses' : clinicTitle;

  return (
    <div>
      <PageHeader
        title={title}
        actions={
          <div className="flex items-center gap-3">
            <Link
              href={`/repasses?month=${shiftMonth(month, -1)}`}
              aria-label="Mês anterior"
              className={NAV_LINK}
            >
              <Icon name="chevron-left" />
            </Link>
            <span className="min-w-40 text-center font-semibold text-lg">
              {monthLabelPtBr(month)}
            </span>
            <Link
              href={`/repasses?month=${shiftMonth(month, 1)}`}
              aria-label="Próximo mês"
              className={NAV_LINK}
            >
              <Icon name="chevron-right" />
            </Link>
          </div>
        }
      />

      {error && <RefreshErrorAlert message={error} />}

      {solo.error && <RefreshErrorAlert message={solo.error} />}

      {data && solo.data ? (
        <SoloResult {...solo.data} rows={data.rows} period={month}>
          {board}
        </SoloResult>
      ) : (
        board
      )}
    </div>
  );
}
