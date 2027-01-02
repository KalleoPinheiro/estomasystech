import { CardSkeleton } from '@still-void/ui/react';
import { Suspense } from 'react';
import { PageHeader } from '@/components/page-header';
import { GUARDIAN_MANAGER_ROLES } from '@/lib/auth/guardian-access';
import { formatDate } from '@/lib/format';
import { requireStaffPage } from '@/lib/server/session';
import { canRoleAccess } from '@/lib/staff-pages';
import { FollowUpsCard } from './_hoje/follow-ups-card';
import { KpiGrid } from './_hoje/kpi-grid';
import { LowStockCard } from './_hoje/low-stock-card';
import { MajorityCard } from './_hoje/majority-card';
import { NewAppointmentButton } from './_hoje/new-appointment-button';
import { PendingClosureCard } from './_hoje/pending-closure';
import { PracticeCards } from './_hoje/practice-cards';
import { TodayAppointmentsCard } from './_hoje/today-appointments';
import { TriageCard } from './_hoje/triage-card';

/**
 * Tela Hoje no servidor (#548, ADR-069): cada bloco lê o próprio dado, em
 * paralelo, mas todos ficam atrás de UM `<Suspense>`: a tela chega inteira num
 * flush, sem card que apareça depois e empurre os outros (CLS). Triagem,
 * maioridade e consultas sem desfecho (que só aparecem com pendência) ficam
 * abaixo do grid. Cada bloco só
 * existe para quem pode usá-lo (#199): Atendente e Profissional não têm resumo
 * financeiro nem estoque. A carga não chama `/api`; as ações rápidas
 * (concluir/cancelar retorno, triagem, maioridade) são Server Actions.
 */
export default async function DashboardPage(props?: {
  searchParams?: Promise<{ retornos?: string }>;
}) {
  const session = await requireStaffPage({ next: '/' });
  const showFinance = canRoleAccess('/api/summary', session.role);
  const showStock = canRoleAccess('/api/supplies', session.role);
  const showTriage = canRoleAccess('/api/photos/triage', session.role);
  // Aviso de maioridade (#372): só quem gerencia responsáveis decide.
  const showMajority = GUARDIAN_MANAGER_ROLES.includes(session.role);
  const showAllFollowUps = (await props?.searchParams)?.retornos === 'todos';
  // Atalho da nova consulta (#973): só para quem pode usar a agenda (mesma matriz da API).
  const canSchedule = canRoleAccess('/api/appointments', session.role);

  return (
    <div>
      <PageHeader
        title="Hoje"
        description={formatDate(new Date().toISOString())}
        inlineActions
        actions={canSchedule ? <NewAppointmentButton /> : undefined}
      />

      {/* Uma só fronteira: KPIs, grid e pendências chegam no mesmo flush. Com
          fronteiras separadas, o card que chegava por último (retornos, 405 px
          contra 118 do esqueleto) empurrava os que já estavam na tela (CLS). */}
      <Suspense fallback={<HojeSkeleton showFinance={showFinance} />}>
        {session.role === 'company_admin' && (
          <PracticeCards session={session} />
        )}
        {showFinance && <KpiGrid session={session} />}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <TodayAppointmentsCard session={session} />

          <div className="flex flex-col gap-6">
            <FollowUpsCard session={session} showAll={showAllFollowUps} />
            {showStock && <LowStockCard session={session} />}
          </div>
        </div>

        <div className="mt-6">
          {showTriage && <TriageCard session={session} />}
          {showMajority && <MajorityCard session={session} />}
          <PendingClosureCard session={session} />
        </div>
      </Suspense>
    </div>
  );
}

function HojeSkeleton({ showFinance }: { showFinance: boolean }) {
  return (
    <div aria-busy="true">
      {showFinance && <KpiSkeleton />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </div>
  );
}

function KpiSkeleton() {
  return (
    <div
      aria-busy="true"
      className="mb-5 grid grid-cols-2 gap-3 sm:mb-8 sm:gap-4 lg:grid-cols-4"
    >
      {['a', 'b', 'c', 'd'].map((key) => (
        <CardSkeleton key={key} />
      ))}
    </div>
  );
}
