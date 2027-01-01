'use client';

import {
  Alert,
  AlertDescription,
  Button,
  Input,
  NativeSelect,
} from '@still-void/ui/react';
import { useState } from 'react';
import { ErrorAlert } from '@/components/feedback';
import { Modal } from '@/components/modal';
import { RecordEvolutionLink } from '@/components/record-evolution-link';
import { StatusBadge } from '@/components/status-badge';
import { TimeField } from '@/components/time-field';
import { WhatsAppReminderButton } from '@/components/whatsapp-reminder-button';
import {
  type CancellationPolicy,
  DEFAULT_CANCELLATION_POLICY,
} from '@/domain/scheduling/schedule-config';
import { clinicInstant, instantDayKey } from '@/lib/clinic-calendar';
import { isPendingClosure } from '@/lib/day-summary';
import type { AppointmentDto } from '@/lib/dto';
import { EVOLUTIONS_API } from '@/lib/evolution-link';
import {
  APPOINTMENT_STATUS_LABELS,
  formatCurrency,
  formatDate,
  formatTime,
} from '@/lib/format';
import { useStaffAccess } from '@/lib/staff-access';
import { isTime24h } from '@/lib/time-input';
import { useApiQuery } from '@/lib/use-api-query';
import { CancelPanel, type CancelRequest, NoShowPanel } from './cancel-panel';
import { PastTimeNotice } from './past-time-notice';

type AppointmentAction = 'confirm' | 'cancel' | 'no_show' | 'complete';

export interface ActionExtras {
  requestedBy?: CancelRequest['requestedBy'];
  reason?: string | null;
  chargeLateFee?: boolean;
}

interface AppointmentDetailProps {
  appointment: AppointmentDto;
  /** Nome pela lista que a Agenda já carrega; `null` quando não foi achado nela. */
  professionalName?: string | null;
  /** Política da clínica — antecedência e taxa do cancelamento tardio. */
  cancellationPolicy?: CancellationPolicy;
  onAction: (
    action: AppointmentAction,
    followUpInDays?: number | null,
    extras?: ActionExtras,
  ) => Promise<void>;
  onReschedule: (startsAt: Date, endsAt: Date) => Promise<void>;
}

const FOLLOW_UP_OPTIONS = [
  { value: 0, label: 'Sem retorno' },
  { value: 7, label: 'Retorno em 7 dias' },
  { value: 15, label: 'Retorno em 15 dias' },
  { value: 30, label: 'Retorno em 30 dias' },
  { value: 60, label: 'Retorno em 60 dias' },
  { value: 90, label: 'Retorno em 90 dias' },
];

const ACTION_BUTTONS: Array<{
  action: AppointmentAction;
  label: string;
  className: string;
}> = [
  {
    action: 'confirm',
    label: 'Confirmar',
    className: 'bg-accent-ink hover:bg-accent-strong',
  },
  {
    action: 'complete',
    label: 'Concluir + faturar',
    className: 'bg-success hover:bg-success',
  },
  {
    action: 'no_show',
    label: 'Registrar falta',
    className: 'bg-warning hover:bg-warning',
  },
  {
    action: 'cancel',
    label: 'Cancelar',
    className: 'bg-danger hover:bg-danger',
  },
];

/** Consulta de valor zero (pro bono) conclui sem fatura: o botão não promete uma. */
function actionLabel(
  button: (typeof ACTION_BUTTONS)[number],
  isProBono: boolean,
): string {
  return button.action === 'complete' && isProBono ? 'Concluir' : button.label;
}

const VISIBLE_ACTIONS: Record<string, AppointmentAction[]> = {
  scheduled: ['confirm', 'complete', 'no_show', 'cancel'],
  confirmed: ['complete', 'no_show', 'cancel'],
};

function toActionErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Erro ao atualizar consulta';
}

function CancelledSummary({ appointment }: { appointment: AppointmentDto }) {
  if (appointment.status !== 'cancelled' || !appointment.cancelledAt) {
    return null;
  }
  return (
    <p>
      <span className="text-ink-3">
        {appointment.cancelledLate ? 'Cancelamento tardio ' : 'Cancelada '}
      </span>
      {appointment.cancelledBy === 'patient'
        ? 'pelo paciente no portal'
        : 'pela clínica'}{' '}
      em {formatDate(appointment.cancelledAt)},{' '}
      {formatTime(appointment.cancelledAt)}
      {appointment.cancelReason && ` — ${appointment.cancelReason}`}
    </p>
  );
}

function AppointmentSummary({
  appointment,
  professionalName,
}: Pick<AppointmentDetailProps, 'appointment' | 'professionalName'>) {
  const professional = appointment.professionalId
    ? professionalName
    : 'sem atribuição';
  return (
    <>
      <div className="flex items-center justify-between">
        <p className="font-semibold text-base">{appointment.patientName}</p>
        <StatusBadge
          status={appointment.status}
          label={
            APPOINTMENT_STATUS_LABELS[appointment.status] ?? appointment.status
          }
        />
      </div>
      <p>
        <span className="text-ink-3">Data: </span>
        {formatDate(appointment.startsAt)}, {formatTime(appointment.startsAt)}–
        {formatTime(appointment.endsAt)}
      </p>
      {professional && (
        <p>
          <span className="text-ink-3">Profissional: </span>
          {professional}
        </p>
      )}
      <p>
        <span className="text-ink-3">Procedimento: </span>
        {appointment.procedure}
      </p>
      <p>
        <span className="text-ink-3">Valor: </span>
        {formatCurrency(appointment.priceCents)}
      </p>
      {appointment.notes && (
        <p>
          <span className="text-ink-3">Observações: </span>
          {appointment.notes}
        </p>
      )}
      <CancelledSummary appointment={appointment} />
    </>
  );
}

function AppointmentStatusExtras({
  appointment,
  canSendWhatsApp,
  whatsappSentAt,
}: {
  appointment: AppointmentDto;
  canSendWhatsApp: boolean;
  whatsappSentAt: string | null;
}) {
  return (
    <>
      {isPendingClosure(appointment, new Date()) && (
        <Alert variant="warning" data-pending-closure>
          <AlertDescription>
            Esta consulta já passou e segue sem desfecho. Conclua, registre a
            falta ou cancele.
          </AlertDescription>
        </Alert>
      )}

      {canSendWhatsApp && (
        <WhatsAppReminderButton
          kind="confirmation"
          referenceId={appointment.id}
          sentAt={whatsappSentAt}
          className="h-auto min-h-11 self-start p-0"
        />
      )}

      {appointment.status === 'completed' && (
        <a
          href={`/documentos/atestado/${appointment.id}`}
          className="font-medium text-accent-ink text-xs hover:underline"
        >
          Declaração de comparecimento
        </a>
      )}
    </>
  );
}

function FollowUpSelect({
  value,
  onChange,
}: {
  value: number;
  onChange: (days: number) => void;
}) {
  return (
    <label className="mt-1 font-medium text-ink-2 text-xs">
      Ao concluir, programar retorno:
      <NativeSelect
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {FOLLOW_UP_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

function AppointmentActionButtons({
  visibleActions,
  busy,
  hasFee,
  isProBono,
  followUpInDays,
  onToggleAbsencePanel,
  onToggleRescheduling,
  onExecuteAction,
}: {
  visibleActions: AppointmentAction[];
  busy: boolean;
  hasFee: boolean;
  isProBono: boolean;
  followUpInDays: number;
  onToggleAbsencePanel: (panel: 'cancel' | 'no_show') => void;
  onToggleRescheduling: () => void;
  onExecuteAction: (action: AppointmentAction, followUp: number | null) => void;
}) {
  if (visibleActions.length === 0) {
    return null;
  }

  const handleActionClick = (action: AppointmentAction) => {
    if (action === 'cancel' || (action === 'no_show' && hasFee)) {
      onToggleAbsencePanel(action);
      return;
    }
    const followUp =
      action === 'complete' && followUpInDays > 0 ? followUpInDays : null;
    onExecuteAction(action, followUp);
  };

  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {ACTION_BUTTONS.filter((button) =>
        visibleActions.includes(button.action),
      ).map((button) => (
        <Button
          key={button.action}
          type="button"
          disabled={busy}
          onClick={() => handleActionClick(button.action)}
          variant="ghost"
          className={button.className}
        >
          {actionLabel(button, isProBono)}
        </Button>
      ))}
      <Button
        type="button"
        disabled={busy}
        onClick={onToggleRescheduling}
        variant="outline"
        className="text-ink hover:bg-bg"
      >
        Remarcar
      </Button>
    </div>
  );
}

function AbsenceActionPanel({
  absencePanel,
  startsAt,
  policy,
  busy,
  onCancelConfirm,
  onNoShowConfirm,
}: {
  absencePanel: 'cancel' | 'no_show' | null;
  startsAt: string;
  policy: CancellationPolicy;
  busy: boolean;
  onCancelConfirm: (request: CancelRequest) => void;
  onNoShowConfirm: (chargeLateFee: boolean) => void;
}) {
  if (absencePanel === 'cancel') {
    return (
      <CancelPanel
        startsAt={startsAt}
        policy={policy}
        busy={busy}
        onConfirm={onCancelConfirm}
      />
    );
  }
  if (absencePanel === 'no_show') {
    return (
      <NoShowPanel policy={policy} busy={busy} onConfirm={onNoShowConfirm} />
    );
  }
  return null;
}

function ReschedulePanel({
  newDate,
  newTime,
  busy,
  onDateChange,
  onTimeChange,
  onConfirm,
}: {
  newDate: string;
  newTime: string;
  busy: boolean;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  onConfirm: () => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-border bg-bg p-3">
      <label className="font-medium text-xs">
        Nova data
        <Input
          type="date"
          value={newDate}
          onChange={(e) => onDateChange(e.target.value)}
          className="mt-1"
        />
      </label>
      {/* biome-ignore lint/a11y/noLabelWithoutControl: o `<input>` está dentro do TimeField. */}
      <label className="font-medium text-xs">
        Novo horário
        <TimeField value={newTime} onChange={onTimeChange} className="mt-1" />
      </label>
      <Button
        type="button"
        disabled={busy}
        onClick={onConfirm}
        variant="accent"
      >
        Confirmar remarcação
      </Button>
      <PastTimeNotice date={newDate} time={newTime} />
    </div>
  );
}

export function AppointmentDetail({
  appointment,
  professionalName,
  cancellationPolicy = DEFAULT_CANCELLATION_POLICY,
  onAction,
  onReschedule,
}: AppointmentDetailProps) {
  const can = useStaffAccess();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  // Cancelar sempre abre o painel; falta só quando há taxa a decidir.
  const [absencePanel, setAbsencePanel] = useState<'cancel' | 'no_show' | null>(
    null,
  );
  const hasFee = cancellationPolicy.lateFeeCents > 0;
  const [followUpInDays, setFollowUpInDays] = useState(0);
  const [newDate, setNewDate] = useState(instantDayKey(appointment.startsAt));
  const [newTime, setNewTime] = useState(formatTime(appointment.startsAt));

  const durationMs =
    new Date(appointment.endsAt).getTime() -
    new Date(appointment.startsAt).getTime();
  const visibleActions = VISIBLE_ACTIONS[appointment.status] ?? [];
  // Lembrete manual por WhatsApp só faz sentido antes da confirmação.
  const canSendWhatsApp = appointment.status === 'scheduled';
  const { data: whatsappSent } = useApiQuery<Record<string, string>>(
    canSendWhatsApp
      ? `/api/reminders/whatsapp-link?kind=confirmation&referenceIds=${appointment.id}`
      : null,
  );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(toActionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = () =>
    run(async () => {
      // Aqui não há envio de formulário que valide o campo antes.
      if (!newDate || !isTime24h(newTime)) {
        throw new Error('Informe a nova data e a hora no formato HH:mm');
      }
      const startsAt = clinicInstant(newDate, newTime);
      const endsAt = new Date(startsAt.getTime() + durationMs);
      await onReschedule(startsAt, endsAt);
    });

  return (
    <div className="flex flex-col gap-3 text-sm">
      {error && <ErrorAlert message={error} />}
      <AppointmentSummary
        appointment={appointment}
        professionalName={professionalName}
      />
      <RecordEvolutionLink
        appointment={appointment}
        canRecord={can(EVOLUTIONS_API)}
      />
      <AppointmentStatusExtras
        appointment={appointment}
        canSendWhatsApp={canSendWhatsApp}
        whatsappSentAt={whatsappSent?.[appointment.id] ?? null}
      />

      {visibleActions.includes('complete') && (
        <FollowUpSelect value={followUpInDays} onChange={setFollowUpInDays} />
      )}

      <AppointmentActionButtons
        visibleActions={visibleActions}
        busy={busy}
        hasFee={hasFee}
        isProBono={appointment.priceCents === 0}
        followUpInDays={followUpInDays}
        onToggleAbsencePanel={(panel) =>
          setAbsencePanel((prev) => (prev === panel ? null : panel))
        }
        onToggleRescheduling={() => setRescheduling((prev) => !prev)}
        onExecuteAction={(action, followUp) =>
          void run(() => onAction(action, followUp))
        }
      />

      <AbsenceActionPanel
        absencePanel={absencePanel}
        startsAt={appointment.startsAt}
        policy={cancellationPolicy}
        busy={busy}
        onCancelConfirm={(request) =>
          void run(() => onAction('cancel', null, request))
        }
        onNoShowConfirm={(chargeLateFee) =>
          void run(() => onAction('no_show', null, { chargeLateFee }))
        }
      />

      {rescheduling && (
        <ReschedulePanel
          newDate={newDate}
          newTime={newTime}
          busy={busy}
          onDateChange={setNewDate}
          onTimeChange={setNewTime}
          onConfirm={() => void handleReschedule()}
        />
      )}
    </div>
  );
}

/**
 * O modal inteiro desce no mesmo pedaço do detalhe (#904): o título só aparece com o conteúdo já pronto, e o link
 * do Google Agenda não mostra "Detalhes da consulta" sobre um esqueleto que ainda carrega.
 */
export function AppointmentDetailModal({
  onClose,
  ...props
}: AppointmentDetailProps & { onClose: () => void }) {
  return (
    <Modal title="Detalhes da consulta" onClose={onClose}>
      <AppointmentDetail {...props} />
    </Modal>
  );
}
