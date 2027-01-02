'use client';

import { Button, Card } from '@still-void/ui/react';
import { type KeyboardEvent, useState } from 'react';
import { EmptyState } from '@/components/feedback';
import { Modal } from '@/components/modal';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type ScheduleConfig,
} from '@/domain/scheduling/schedule-config';
import { clinicDayCell, instantDayKey } from '@/lib/clinic-calendar';
import { isPendingClosure } from '@/lib/day-summary';
import type { AppointmentDto, ScheduleClosureDto } from '@/lib/dto';
import { APPOINTMENT_STATUS_LABELS, formatTime } from '@/lib/format';
import { homonymPatientIds, listPatientName } from '@/lib/patient-name';
import {
  buildMonthDays,
  dayKey,
  isInvalidDay,
  WEEKDAY_LABELS,
} from './calendar-days';
import { CANCELLED_LABEL, CancelledTag } from './cancelled-tag';
import { MobileMonth } from './mobile-month';
import {
  PENDING_CLOSURE_CLASS,
  PENDING_CLOSURE_LABEL,
  STATUS_COLORS,
} from './status-colors';

export { dayKey } from './calendar-days';

const MAX_VISIBLE_PER_DAY = 3;

function PendingClosureNote() {
  return (
    <div className="mb-2 flex items-center justify-end text-ink-3 text-xs">
      <span className="inline-flex items-center gap-1.5">
        <span
          className={`h-2.5 w-2.5 rounded-full border border-border ${PENDING_CLOSURE_CLASS}`}
        />
        {PENDING_CLOSURE_LABEL} (já passou)
      </span>
    </div>
  );
}

/** "2026-10-22" → "22/10/2026" para o título do diálogo do dia. */
const formatDayTitle = (key: string): string =>
  key.split('-').reverse().join('/');

function handleDayKeyDown(
  event: KeyboardEvent,
  invalid: boolean,
  onActivate: () => void,
) {
  if (invalid) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    onActivate();
  }
}

function dayCellState(
  day: Date,
  monthDate: Date,
  scheduleConfig: ScheduleConfig,
  closures: ScheduleClosureDto[],
) {
  const key = dayKey(day);
  const isCurrentMonth = day.getMonth() === monthDate.getMonth();
  const dayClosures = closures.filter(
    (c) => c.startsOn <= key && key <= c.endsOn,
  );
  const clinicClosure = dayClosures.find((c) => c.professionalId === null);
  const invalid = isInvalidDay(day, scheduleConfig) || Boolean(clinicClosure);
  const cellClass = `min-h-24 border-border border-r border-b p-1.5 align-top transition ${
    invalid
      ? 'cursor-not-allowed opacity-50'
      : 'cursor-pointer hover:bg-accent-soft/50'
  } ${isCurrentMonth ? '' : 'bg-bg/70 text-ink-3'}`;
  return { key, dayClosures, invalid, cellClass };
}

function appointmentChipClass(appointment: AppointmentDto, now: Date): string {
  // justify-start: o `.sv-btn` centraliza, e o texto que não cabe sobraria para os
  // dois lados, comendo o começo do horário (DEV-248).
  // Cancelada em duas linhas: o selo embaixo não toma a largura do nome.
  return `h-auto w-full justify-start rounded border-0 px-1.5 py-0.5 text-left font-normal text-xs ${
    appointment.status === 'cancelled' ? 'flex-col items-start gap-0.5 ' : ''
  }${STATUS_COLORS[appointment.status] ?? 'bg-surface-2'} ${isPendingClosure(appointment, now) ? PENDING_CLOSURE_CLASS : ''}`;
}

function chipTitle(appointment: AppointmentDto, now: Date): string {
  const base = `${formatTime(appointment.startsAt)} ${appointment.patientName ?? ''} — ${appointment.procedure}`;
  if (appointment.status === 'cancelled') return `${base} (${CANCELLED_LABEL})`;
  return isPendingClosure(appointment, now)
    ? `${base} (${PENDING_CLOSURE_LABEL})`
    : base;
}

function visibleDayAppointments(
  dayAppointments: AppointmentDto[],
  showCancelled: boolean,
) {
  const byStart = (a: AppointmentDto, b: AppointmentDto) =>
    a.startsAt.localeCompare(b.startsAt);
  const isCancelled = (appointment: AppointmentDto) =>
    appointment.status === 'cancelled';
  const sorted = [...dayAppointments].sort(byStart);
  // A cancelada só ocupa a linha que sobra: nunca empurra uma consulta ativa
  // para "+N mais" (AGE-FLT-02).
  const visible = [
    ...sorted.filter((appointment) => !isCancelled(appointment)),
    ...(showCancelled ? sorted.filter(isCancelled) : []),
  ]
    .slice(0, MAX_VISIBLE_PER_DAY)
    .sort(byStart);
  return { visible, hiddenCount: sorted.length - visible.length };
}

interface CalendarGridProps {
  monthDate: Date;
  appointments: AppointmentDto[];
  scheduleConfig?: ScheduleConfig;
  /** Feriados/recessos (dia fechado) e ausências de profissional (aviso). */
  closures?: ScheduleClosureDto[];
  professionalName?: (professionalId: string) => string;
  /** Celular: mês compacto + lista do dia (`MobileMonth`) no lugar da grade de chips. */
  compact?: boolean;
  /**
   * Antes de a página hidratar o servidor não sabe a largura da tela: desenha
   * as duas versões e o CSS (`md:`) esconde a que não serve, então nada pula
   * quando o cliente assume (#551, CLS). Vale mais que `compact`.
   */
  bothLayouts?: boolean;
  /** Filtro de status traz as canceladas: entram nas linhas que as ativas deixam (AGE-FLT-02). */
  showCancelled?: boolean;
  onDayClick: (day: Date) => void;
  /** Celular: dia marcado no mês compacto (a visão Dia abre nele, #591). */
  onSelectDay?: (day: Date) => void;
  onAppointmentClick: (appointment: AppointmentDto) => void;
}

function CalendarDesktop(props: {
  grid: CalendarGridProps;
  days: Date[];
  todayKey: string;
  now: Date;
  byDay: Map<string, AppointmentDto[]>;
  homonyms: Set<string>;
  onExpandDay: (key: string) => void;
}) {
  const { grid, days, todayKey, now, byDay, homonyms, onExpandDay } = props;
  const {
    monthDate,
    scheduleConfig = DEFAULT_SCHEDULE_CONFIG,
    closures = [],
    professionalName = () => 'Profissional',
    showCancelled = false,
    onDayClick,
    onAppointmentClick,
  } = grid;

  return (
    <>
      <PendingClosureNote />
      <div className="overflow-x-auto">
        {/* 700 px cabem em 768 e em 1024 com o menu: com mais, o sábado saía cortado. */}
        <Card className="min-w-[700px] overflow-hidden">
          <div className="grid grid-cols-7 border-border border-b bg-bg">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="px-2 py-2 text-center font-semibold text-ink-3 text-xs uppercase"
              >
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const { key, dayClosures, invalid, cellClass } = dayCellState(
                day,
                monthDate,
                scheduleConfig,
                closures,
              );
              const { visible, hiddenCount } = visibleDayAppointments(
                byDay.get(key) ?? [],
                showCancelled,
              );
              return (
                // biome-ignore lint/a11y/useSemanticElements: célula contém <Button> filhos (compromissos); trocar por <button> geraria <button> aninhado, HTML inválido.
                <div
                  key={key}
                  data-calendar-day={key}
                  role="button"
                  tabIndex={invalid ? -1 : 0}
                  onClick={() => !invalid && onDayClick(day)}
                  onKeyDown={(event) =>
                    handleDayKeyDown(event, invalid, () => onDayClick(day))
                  }
                  aria-disabled={invalid || undefined}
                  className={cellClass}
                >
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-medium text-xs ${
                      key === todayKey ? 'bg-accent-ink text-bg' : ''
                    }`}
                  >
                    {day.getDate()}
                  </span>
                  {dayClosures.map((closure) => (
                    <p
                      key={closure.id}
                      className="truncate px-1 text-ink-3 text-xs"
                      title={closure.reason}
                    >
                      {closure.professionalId === null
                        ? `Fechado: ${closure.reason}`
                        : `${professionalName(closure.professionalId)} ausente`}
                    </p>
                  ))}
                  {/* Sem altura máxima: no toque cada linha tem 44 px, e o corte escondia
                      o «+N mais» (DEV-252). `MAX_VISIBLE_PER_DAY` já limita a célula. */}
                  <div className="mt-1 flex flex-col gap-1">
                    {visible.map((appointment) => (
                      <Button
                        key={appointment.id}
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onAppointmentClick(appointment);
                        }}
                        title={chipTitle(appointment, now)}
                        variant="outline"
                        className={appointmentChipClass(appointment, now)}
                      >
                        <span className="min-w-0 max-w-full truncate">
                          {formatTime(appointment.startsAt)}{' '}
                          {listPatientName(appointment, homonyms)}
                        </span>
                        {appointment.status === 'cancelled' && <CancelledTag />}
                      </Button>
                    ))}
                    {hiddenCount > 0 && (
                      <Button
                        type="button"
                        variant="link"
                        onClick={(event) => {
                          event.stopPropagation();
                          onExpandDay(key);
                        }}
                        aria-label={`Ver todas as consultas de ${day.toLocaleDateString('pt-BR')}`}
                        className="h-auto justify-start px-1.5 py-0 font-medium text-ink-3 text-xs"
                      >
                        +{hiddenCount} mais
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </>
  );
}

function ExpandedDayModal({
  expandedDay,
  appointments,
  homonyms,
  onClose,
  onAppointmentClick,
}: {
  expandedDay: string;
  appointments: AppointmentDto[];
  homonyms: Set<string>;
  onClose: () => void;
  onAppointmentClick: (appointment: AppointmentDto) => void;
}) {
  return (
    <Modal
      title={`Consultas de ${formatDayTitle(expandedDay)}`}
      onClose={onClose}
    >
      <ul className="flex flex-col gap-1.5">
        {appointments.map((appointment) => (
          <li key={appointment.id}>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClose();
                onAppointmentClick(appointment);
              }}
              className={`h-auto w-full justify-start rounded px-2 py-1.5 text-left font-normal text-sm ${
                STATUS_COLORS[appointment.status] ?? 'bg-surface-2'
              }`}
            >
              {formatTime(appointment.startsAt)}–
              {formatTime(appointment.endsAt)}{' '}
              {listPatientName(appointment, homonyms)} — {appointment.procedure}{' '}
              ·{' '}
              {APPOINTMENT_STATUS_LABELS[appointment.status] ??
                appointment.status}
            </Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export function CalendarGrid(props: CalendarGridProps) {
  const {
    monthDate,
    appointments,
    scheduleConfig = DEFAULT_SCHEDULE_CONFIG,
    closures = [],
    professionalName = () => 'Profissional',
    compact = false,
    bothLayouts = false,
    onDayClick,
    onSelectDay,
    onAppointmentClick,
  } = props;
  const days = buildMonthDays(monthDate);
  const now = new Date();
  const todayKey = dayKey(clinicDayCell(now));
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const byDay = new Map<string, AppointmentDto[]>();
  const homonyms = homonymPatientIds(appointments);
  for (const appointment of appointments) {
    const key = instantDayKey(appointment.startsAt);
    byDay.set(key, [...(byDay.get(key) ?? []), appointment]);
  }

  const mobile = (
    <MobileMonth
      monthDate={monthDate}
      appointments={appointments}
      closures={closures}
      professionalName={professionalName}
      isBookable={(day) =>
        !isInvalidDay(day, scheduleConfig) &&
        !closures.some(
          (c) =>
            c.professionalId === null &&
            c.startsOn <= dayKey(day) &&
            dayKey(day) <= c.endsOn,
        )
      }
      onBook={onDayClick}
      onSelectDay={onSelectDay}
      onAppointmentClick={onAppointmentClick}
    />
  );
  const desktop = (
    <CalendarDesktop
      grid={props}
      days={days}
      todayKey={todayKey}
      now={now}
      byDay={byDay}
      homonyms={homonyms}
      onExpandDay={setExpandedDay}
    />
  );

  return (
    <div>
      {appointments.length === 0 && (
        <EmptyState message="Nenhuma consulta agendada neste mês." />
      )}
      {bothLayouts ? (
        <>
          <div className="md:hidden">{mobile}</div>
          <div className="hidden md:block">{desktop}</div>
        </>
      ) : compact ? (
        mobile
      ) : (
        desktop
      )}
      {expandedDay && (
        <ExpandedDayModal
          expandedDay={expandedDay}
          appointments={byDay.get(expandedDay) ?? []}
          homonyms={homonyms}
          onClose={() => setExpandedDay(null)}
          onAppointmentClick={onAppointmentClick}
        />
      )}
    </div>
  );
}
