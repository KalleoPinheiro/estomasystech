'use client';

import {
  Alert,
  AlertDescription,
  Button,
  NativeSelect,
} from '@still-void/ui/react';
import { useMediaQuery, useToast } from '@still-void/ui/react/client';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useHydrated } from '@/components/app-shell/use-hydrated';
import { LoadingIndicator } from '@/components/feedback';
import { Modal } from '@/components/modal';
import { PageHeader } from '@/components/page-header';
import type { AppointmentStatus } from '@/domain/scheduling/appointment';
import {
  parseStatusFilter,
  toggleStatus,
} from '@/domain/scheduling/appointment-status-filter';
import type { ScheduleConfig } from '@/domain/scheduling/schedule-config';
import { unwrapAction } from '@/lib/action-result';
import { apiFetch } from '@/lib/client';
import { clinicDayCell, clinicInstant } from '@/lib/clinic-calendar';
import type {
  AppointmentDto,
  ProfessionalOptionDto,
  ScheduleClosureDto,
  WaitlistEntryDto,
} from '@/lib/dto';
import { formatDate } from '@/lib/format';
import {
  cancelAppointment,
  completeAppointment,
  confirmAppointment,
  markAppointmentNoShow,
  rescheduleAppointment,
  scheduleAppointment,
  scheduleRecurring,
} from './agenda-actions';
import { useAgendaPeriod } from './agenda-period';
import type { AgendaEntry, AgendaQuery } from './agenda-range';
import type { ActionExtras } from './appointment-detail';
import type { AppointmentFormValues } from './appointment-form';
import { CalendarGrid } from './calendar-grid';
import type { CompletionReceipt } from './completion-summary';
import { PeriodNav } from './period-nav';
import { StatusFilter } from './status-filter';
import { WaitlistPanel } from './waitlist-panel';
import { WeekView } from './week-view';

/**
 * Formulário e detalhe só aparecem dentro de um modal aberto por clique (#904):
 * o JS deles desce quando o modal abre, não na carga da agenda.
 */
const AppointmentForm = dynamic(
  () => import('./appointment-form').then((m) => m.AppointmentForm),
  { loading: () => <LoadingIndicator /> },
);
const AppointmentDetailModal = dynamic(
  () => import('./appointment-detail').then((m) => m.AppointmentDetailModal),
  {
    loading: () => (
      <Modal title="Abrindo a consulta" onClose={() => undefined}>
        <LoadingIndicator />
      </Modal>
    ),
  },
);
const CompletionSummaryModal = dynamic(() =>
  import('./completion-summary').then((m) => m.CompletionSummaryModal),
);

const PatientSearchModal = dynamic(
  () => import('./patient-search').then((m) => m.PatientSearchModal),
  {
    loading: () => (
      <Modal title="Buscar paciente na agenda" onClose={() => undefined}>
        <LoadingIndicator />
      </Modal>
    ),
  },
);

function ProfessionalFilter({
  professionals,
  value,
  onChange,
}: {
  professionals: ProfessionalOptionDto[];
  value: string;
  onChange: (value: string) => void;
}) {
  if (professionals.length === 0) {
    return null;
  }
  return (
    <NativeSelect
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Filtrar por profissional"
      data-professional-filter
      // Celular: largura total abaixo da navegação de mês; desktop: largura
      // limitada (AGENDA-04). Por CSS, para o servidor já desenhar certo.
      // Letra menor só com mouse: no toque valem os 16px da lib (#428).
      className="w-full md:h-8 md:max-w-56 md:py-1 md:pointer-fine:text-xs"
    >
      <option value="">Todos os profissionais</option>
      {professionals.map((professional) => (
        <option key={professional.id} value={professional.id}>
          {professional.fullName}
        </option>
      ))}
    </NativeSelect>
  );
}

function AgendaNotices({
  seriesNotice,
  onDismissSeriesNotice,
}: {
  seriesNotice: { text: string; variant: 'success' | 'warning' } | null;
  onDismissSeriesNotice: () => void;
}) {
  return (
    <>
      {seriesNotice && (
        <Alert
          variant={seriesNotice.variant}
          className="mb-4"
          action={
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={onDismissSeriesNotice}
            >
              Dispensar
            </Button>
          }
        >
          <AlertDescription>{seriesNotice.text}</AlertDescription>
        </Alert>
      )}
    </>
  );
}

/**
 * Falha da leitura das consultas ou da contagem (#578): fica no lugar da grade,
 * que só desenha o dado da URL corrente, e refaz a leitura no servidor.
 */
function LoadFailedAlert({
  detail,
  onRetry,
}: {
  detail: string | null;
  onRetry: () => void;
}) {
  return (
    <Alert
      variant="danger"
      className="mb-4"
      action={
        <Button type="button" variant="outline" onClick={onRetry}>
          Tentar de novo
        </Button>
      }
    >
      <AlertDescription>
        <span className="block">Não foi possível carregar as consultas.</span>
        {detail && <span className="block text-sm">{detail}</span>}
      </AlertDescription>
    </Alert>
  );
}

/** Primeiro dia aceito pela entrada, nunca antes de hoje. */
function waitlistStartDay(fromDate: string): Date {
  const [year, month, day] = fromDate.split('-').map(Number);
  const from = new Date(year, month - 1, day);
  const today = clinicDayCell();
  return from < today ? today : from;
}

/** Consulta do link do Google Agenda (#217): abre os detalhes dela se estiver no período. */
function linkedAppointment(
  appointments: AppointmentDto[] | null,
  entry: AgendaEntry,
): AppointmentDto | null {
  const id = entry.consultation?.id;
  return (id && appointments?.find((a) => a.id === id)) || null;
}

export interface AgendaScreenProps {
  /** Recorte da URL: visão, dia, status e profissional. */
  query: AgendaQuery;
  /** Recall de 1 clique e link do Google Agenda (parâmetros da URL). */
  entry: AgendaEntry;
  /** Consultas do período; `null` quando a leitura falhou. */
  appointments: AppointmentDto[] | null;
  appointmentsError: string | null;
  /** Contagem por status do período; `null` quando a leitura falhou. */
  statusCounts: Record<AppointmentStatus, number> | null;
  countsError: string | null;
  professionals: ProfessionalOptionDto[];
  professionalsError: string | null;
  scheduleConfig: ScheduleConfig;
  closures: ScheduleClosureDto[];
  waitlist: WaitlistEntryDto[] | null;
  waitlistError: string | null;
}

interface ActionOutcome {
  feeInvoiceId?: string | null;
  waitlistMatches?: number;
  /** Só ao concluir: o que a consulta gerou de cobrança. */
  receipt?: CompletionReceipt;
}

/** A ação do detalhe da consulta (confirmar, cancelar, falta, concluir) vira a Server Action certa. */
async function runAppointmentAction(
  id: string,
  action: 'confirm' | 'cancel' | 'no_show' | 'complete',
  {
    followUpInDays,
    extras,
  }: { followUpInDays?: number | null; extras?: ActionExtras },
): Promise<ActionOutcome> {
  switch (action) {
    case 'confirm':
      await unwrapAction(confirmAppointment({ id }));
      return {};
    case 'complete': {
      const { billing, canOpenBilling } = await unwrapAction(
        completeAppointment({ id, followUpInDays: followUpInDays ?? null }),
      );
      return billing ? { receipt: { billing, canOpenBilling } } : {};
    }
    case 'cancel':
      return unwrapAction(cancelAppointment({ id, ...extras }));
    default:
      return unwrapAction(markAppointmentNoShow({ id, ...extras }));
  }
}

function initialCreatingFor(entry: AgendaEntry): Date | null {
  return entry.recall || entry.create ? clinicDayCell() : null;
}

function findProfessionalName(
  professionals: ProfessionalOptionDto[],
  id: string,
): string {
  return professionals.find((p) => p.id === id)?.fullName ?? 'Profissional';
}

interface AppointmentPayload {
  patientId: string;
  startsAt: string;
  endsAt: string;
  procedure: string;
  priceCents: number;
  notes: string | null;
  professionalId: string | null;
  procedureId: string | null;
}

function buildAppointmentPayload(
  values: AppointmentFormValues,
): AppointmentPayload {
  const startsAt = clinicInstant(values.date, values.startTime);
  const endsAt = new Date(startsAt.getTime() + values.durationMinutes * 60_000);
  return {
    patientId: values.patientId,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    procedure: values.procedure,
    priceCents: Math.round(Number(values.price) * 100),
    notes: values.notes || null,
    professionalId: values.professionalId || null,
    procedureId: values.procedureId || null,
  };
}

function buildSeriesNotice(result: {
  created: unknown[];
  skipped: { startsAt: string }[];
}): { text: string; variant: 'success' | 'warning' } {
  if (result.skipped.length > 0) {
    const skippedDates = result.skipped
      .map((s) => formatDate(s.startsAt))
      .join(', ');
    return {
      text: `Série criada: ${result.created.length} sessão(ões); ${result.skipped.length} pulada(s) — ${skippedDates}`,
      variant: 'warning',
    };
  }
  return {
    text: `Série criada: ${result.created.length} sessões.`,
    variant: 'success',
  };
}

type ToastFn = ReturnType<typeof useToast>['toast'];

// Depois de cancelar/registrar falta: taxa lançada e quem espera por vaga.
function announceAbsence(
  toast: ToastFn,
  result: { feeInvoiceId?: string | null; waitlistMatches?: number },
) {
  if (result.feeInvoiceId) {
    toast({
      description: 'Taxa lançada como fatura pendente em Faturamento.',
      variant: 'success',
    });
  }
  if (result.waitlistMatches) {
    const plural = result.waitlistMatches === 1 ? '' : 'm';
    toast({
      description: `Horário liberado: ${result.waitlistMatches} na lista de espera aceita${plural} esse dia.`,
      variant: 'info',
    });
  }
}

// Consulta marcada a partir da fila: a entrada sai da lista de espera.
async function resolveWaitlistAfterSchedule(
  waiting: WaitlistEntryDto,
  toast: ToastFn,
): Promise<void> {
  try {
    await apiFetch(`/api/waitlist/${waiting.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ resolution: 'scheduled' }),
    });
  } catch {
    toast({
      description:
        'Consulta criada, mas não foi possível tirar o paciente da lista de espera.',
      variant: 'danger',
    });
  }
}

async function submitAppointmentCreation(
  values: AppointmentFormValues,
  params: {
    followUpId: string | null;
    fromWaitlist: WaitlistEntryDto | null;
    toast: ToastFn;
    onSeriesCreated: (notice: {
      text: string;
      variant: 'success' | 'warning';
    }) => void;
    onSingleCreated: () => void;
    onWaitlistResolved: () => void;
  },
): Promise<void> {
  const payload = buildAppointmentPayload(values);
  if (values.occurrences > 1) {
    const result = await unwrapAction(
      scheduleRecurring({ ...payload, occurrences: values.occurrences }),
    );
    params.onSeriesCreated(buildSeriesNotice(result));
    return;
  }
  // Sem try/catch aqui de propósito: AppointmentForm já envolve este
  // onSubmit no próprio catch (mostra ErrorAlert inline e mantém o modal
  // aberto) — interceptar o erro aqui engoliria essa mensagem antes dela
  // chegar lá (ex.: "Horário indisponível", "fora da grade").
  await unwrapAction(
    scheduleAppointment({
      ...payload,
      followUpId: params.followUpId,
    }),
  );
  params.toast({
    description: 'Consulta criada',
    variant: 'success',
  });
  if (params.fromWaitlist) {
    await resolveWaitlistAfterSchedule(params.fromWaitlist, params.toast);
    params.onWaitlistResolved();
  }
  params.onSingleCreated();
}

function EmptyStatusNotice({ onReset }: { onReset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center text-ink-3 text-sm">
      <p>Nenhum status marcado.</p>
      <Button type="button" variant="outline" onClick={onReset}>
        Mostrar padrão
      </Button>
    </div>
  );
}

interface AgendaCalendarBodyProps {
  period: ReturnType<typeof useAgendaPeriod>;
  statuses: readonly AppointmentStatus[];
  appointments: AppointmentDto[] | null;
  appointmentsError: string | null;
  scheduleConfig: ScheduleConfig;
  closures: ScheduleClosureDto[];
  professionalName: (id: string) => string;
  compact: boolean;
  hydrated: boolean;
  onDayClick: (day: Date) => void;
  onAppointmentClick: (appointment: AppointmentDto) => void;
}

function AgendaWeekOrDayView({
  period,
  appointments,
  scheduleConfig,
  closures,
  professionalName,
  showCancelled,
  onDayClick,
  onAppointmentClick,
}: {
  period: ReturnType<typeof useAgendaPeriod>;
  appointments: AppointmentDto[] | null;
  scheduleConfig: ScheduleConfig;
  closures: ScheduleClosureDto[];
  professionalName: (id: string) => string;
  showCancelled: boolean;
  onDayClick: (day: Date) => void;
  onAppointmentClick: (appointment: AppointmentDto) => void;
}) {
  const isDay = period.view === 'day';
  const weekAppointments = period.pending ? [] : (appointments ?? []);
  return (
    <WeekView
      weekStart={isDay ? period.dayDate : period.weekStart}
      dayCount={isDay ? 1 : 7}
      appointments={weekAppointments}
      loading={period.pending}
      scheduleConfig={scheduleConfig}
      closures={closures}
      professionalName={professionalName}
      showCancelled={showCancelled}
      onDayClick={onDayClick}
      onAppointmentClick={onAppointmentClick}
    />
  );
}

function AgendaCalendarContent({
  period,
  statuses,
  appointments,
  appointmentsError,
  scheduleConfig,
  closures,
  professionalName,
  compact,
  hydrated,
  onDayClick,
  onAppointmentClick,
}: AgendaCalendarBodyProps) {
  if (statuses.length === 0) {
    return (
      <EmptyStatusNotice
        onReset={() =>
          period.navigate(
            { statuses: parseStatusFilter(null) },
            { replace: true },
          )
        }
      />
    );
  }
  if (appointmentsError) {
    return null;
  }
  const showCancelled = statuses.includes('cancelled');
  if (period.view !== 'month') {
    return (
      <AgendaWeekOrDayView
        period={period}
        appointments={appointments}
        scheduleConfig={scheduleConfig}
        closures={closures}
        professionalName={professionalName}
        showCancelled={showCancelled}
        onDayClick={onDayClick}
        onAppointmentClick={onAppointmentClick}
      />
    );
  }
  return (
    <CalendarGrid
      monthDate={period.monthDate}
      appointments={appointments ?? []}
      scheduleConfig={scheduleConfig}
      closures={closures}
      professionalName={professionalName}
      compact={compact}
      bothLayouts={!hydrated}
      onSelectDay={period.chooseDay}
      showCancelled={showCancelled}
      onDayClick={onDayClick}
      onAppointmentClick={onAppointmentClick}
    />
  );
}

function AgendaCalendarBody(props: AgendaCalendarBodyProps) {
  const pendingMonth = props.period.pending && props.period.view === 'month';
  return (
    // Navegando: o recorte novo ainda não chegou, então a tela segue no lugar,
    // marcada como ocupada; semana e dia esvaziam as colunas para não mostrar
    // consultas de outro período sob o rótulo novo (#588).
    <div
      aria-busy={pendingMonth || undefined}
      className={pendingMonth ? 'opacity-60' : undefined}
    >
      <AgendaCalendarContent {...props} />
    </div>
  );
}

function AgendaLoadAlert({
  appointmentsError,
  countsError,
  hasStatuses,
  onRetry,
}: {
  appointmentsError: string | null;
  countsError: string | null;
  hasStatuses: boolean;
  onRetry: () => void;
}) {
  if (!hasStatuses || (!appointmentsError && !countsError)) {
    return null;
  }
  return (
    <LoadFailedAlert
      detail={appointmentsError ?? countsError}
      onRetry={onRetry}
    />
  );
}

function AppointmentCreateModal({
  creatingFor,
  professionals,
  professionalsError,
  scheduleConfig,
  fromWaitlist,
  recall,
  onClose,
  onSubmit,
}: {
  creatingFor: Date;
  professionals: ProfessionalOptionDto[];
  professionalsError: string | null;
  scheduleConfig: ScheduleConfig;
  fromWaitlist: WaitlistEntryDto | null;
  recall: AgendaEntry['recall'];
  onClose: () => void;
  onSubmit: (values: AppointmentFormValues) => Promise<void>;
}) {
  const defaultPatientId = fromWaitlist?.patientId ?? recall?.patientId;
  const defaultProcedure =
    fromWaitlist?.procedureName ?? recall?.procedure ?? undefined;
  return (
    <Modal title="Nova consulta" onClose={onClose}>
      <AppointmentForm
        professionals={professionals.filter((p) => p.active)}
        professionalsError={professionalsError}
        scheduleConfig={scheduleConfig}
        defaultDate={creatingFor}
        defaultPatientId={defaultPatientId}
        defaultProcedure={defaultProcedure}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}

/**
 * Tela da agenda no cliente (#551): recebe do servidor tudo o que a carga
 * precisa (consultas, contagem, grade, feriados, profissionais, fila) e cuida
 * só do que é interação: navegar o período, abrir os formulários e gravar. Cada
 * mudança de período ou de filtro vira navegação (a URL é a fonte da verdade) e
 * cada gravação é uma Server Action (`agenda-actions.ts`) que já atualiza a tela.
 */
export function AgendaScreen({
  query,
  entry,
  appointments,
  appointmentsError,
  statusCounts,
  countsError,
  professionals,
  professionalsError,
  scheduleConfig,
  closures,
  waitlist,
  waitlistError,
}: AgendaScreenProps) {
  // Abaixo de `md` a grade de 7 colunas com chips não cabe: vira mês compacto.
  // Antes da hidratação o servidor não sabe a largura: desenha as duas
  // versões do mês e o CSS esconde a que não serve (sem salto, #551).
  const hydrated = useHydrated();
  const compact = useMediaQuery('(max-width: 767px)') && hydrated;
  const { toast } = useToast();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const refresh = () => startTransition(() => router.refresh());
  const period = useAgendaPeriod(query);
  const { statuses } = query;
  // Girar/encolher a janela com a semana aberta: o celular não tem 7 colunas.
  useEffect(() => {
    if (compact && period.view === 'week') {
      period.setView('day', { replace: true });
    }
  }, [compact, period]);
  const [creatingFor, setCreatingFor] = useState<Date | null>(() =>
    initialCreatingFor(entry),
  );
  const [selected, setSelected] = useState<AppointmentDto | null>(() =>
    linkedAppointment(appointments, entry),
  );
  const [searching, setSearching] = useState(false);
  // Cobrança da consulta que acabou de ser concluída.
  const [receipt, setReceipt] = useState<CompletionReceipt | null>(null);
  // Entrada da lista de espera sendo agendada pelo formulário de consulta.
  const [fromWaitlist, setFromWaitlist] = useState<WaitlistEntryDto | null>(
    null,
  );
  const professionalName = (id: string) =>
    findProfessionalName(professionals, id);

  const [seriesNotice, setSeriesNotice] = useState<{
    text: string;
    variant: 'success' | 'warning';
  } | null>(null);

  const handleCreate = (values: AppointmentFormValues) =>
    submitAppointmentCreation(values, {
      followUpId: entry.recall?.followUpId ?? null,
      fromWaitlist,
      toast,
      onSeriesCreated: (notice) => {
        setSeriesNotice(notice);
        setCreatingFor(null);
      },
      onSingleCreated: () => {
        setSeriesNotice(null);
        setCreatingFor(null);
      },
      onWaitlistResolved: () => {
        setFromWaitlist(null);
        // A fila é lida no servidor: a ação de agendar já atualizou a tela, mas só
        // antes de a entrada sair da lista.
        refresh();
      },
    });

  const handleAction = async (
    action: 'confirm' | 'cancel' | 'no_show' | 'complete',
    followUpInDays?: number | null,
    extras?: ActionExtras,
  ) => {
    if (!selected) return;
    const result = await runAppointmentAction(selected.id, action, {
      followUpInDays,
      extras,
    });
    setSelected(null);
    setReceipt(result.receipt ?? null);
    announceAbsence(toast, result);
  };

  const handleReschedule = async (startsAt: Date, endsAt: Date) => {
    if (!selected) return;
    await unwrapAction(
      rescheduleAppointment({
        id: selected.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      }),
    );
    setSelected(null);
  };

  return (
    <div>
      <PageHeader
        title="Agenda"
        actions={
          // Antes da hidratação o clique se perderia (#484): os botões ficam
          // desabilitados até responder.
          <>
            <Button
              type="button"
              onClick={() => setSearching(true)}
              disabled={!hydrated}
              variant="outline"
            >
              Buscar paciente
            </Button>
            <Button
              type="button"
              onClick={() => setCreatingFor(clinicDayCell())}
              disabled={!hydrated}
              variant="accent"
            >
              + Nova consulta
            </Button>
          </>
        }
      />

      <AgendaNotices
        seriesNotice={seriesNotice}
        onDismissSeriesNotice={() => setSeriesNotice(null)}
      />

      <div className="mb-3 flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <PeriodNav period={period} compact={compact} />
        <ProfessionalFilter
          professionals={professionals}
          value={query.professionalId}
          onChange={(professionalId) =>
            period.navigate({ professionalId }, { replace: true })
          }
        />
      </div>

      <StatusFilter
        selected={statuses}
        counts={statusCounts}
        unavailable={countsError !== null}
        onToggle={(status) =>
          period.navigate(
            (latest) => ({ statuses: toggleStatus(latest.statuses, status) }),
            { replace: true },
          )
        }
      />

      <AgendaLoadAlert
        appointmentsError={appointmentsError}
        countsError={countsError}
        hasStatuses={statuses.length > 0}
        onRetry={refresh}
      />

      <AgendaCalendarBody
        period={period}
        statuses={statuses}
        appointments={appointments}
        appointmentsError={appointmentsError}
        scheduleConfig={scheduleConfig}
        closures={closures}
        professionalName={professionalName}
        compact={compact}
        hydrated={hydrated}
        onDayClick={(day) => setCreatingFor(day)}
        onAppointmentClick={setSelected}
      />

      <WaitlistPanel
        professionals={professionals}
        entries={waitlist}
        error={waitlistError}
        onSchedule={(waiting) => {
          setFromWaitlist(waiting);
          setCreatingFor(waitlistStartDay(waiting.fromDate));
        }}
      />

      {creatingFor && (
        <AppointmentCreateModal
          creatingFor={creatingFor}
          professionals={professionals}
          professionalsError={professionalsError}
          scheduleConfig={scheduleConfig}
          fromWaitlist={fromWaitlist}
          recall={entry.recall}
          onClose={() => {
            setCreatingFor(null);
            setFromWaitlist(null);
          }}
          onSubmit={handleCreate}
        />
      )}

      {searching && (
        <PatientSearchModal
          professionalName={professionalName}
          onAppointmentClick={(appointment) => {
            setSearching(false);
            setSelected(appointment);
          }}
          onClose={() => setSearching(false)}
        />
      )}

      {selected && (
        <AppointmentDetailModal
          appointment={selected}
          professionalName={
            professionals.find((p) => p.id === selected.professionalId)
              ?.fullName
          }
          cancellationPolicy={scheduleConfig.cancellationPolicy}
          onAction={handleAction}
          onReschedule={handleReschedule}
          onClose={() => setSelected(null)}
        />
      )}

      {receipt && (
        <CompletionSummaryModal
          receipt={receipt}
          onClose={() => setReceipt(null)}
        />
      )}
    </div>
  );
}
