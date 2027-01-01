'use client';

import { Button, Card } from '@still-void/ui/react';
import { useState } from 'react';
import { ErrorAlert, LoadingIndicator } from '@/components/feedback';
import { Modal } from '@/components/modal';
import { PatientPicker } from '@/components/patient-picker';
import { StatusBadge } from '@/components/status-badge';
import type { AppointmentDto, PatientAppointmentsDto } from '@/lib/dto';
import {
  APPOINTMENT_STATUS_LABELS,
  formatDate,
  formatTime,
} from '@/lib/format';
import { useApiQuery } from '@/lib/use-api-query';

interface PatientSearchModalProps {
  professionalName: (id: string) => string;
  onAppointmentClick: (appointment: AppointmentDto) => void;
  onClose: () => void;
}

function AppointmentList({
  title,
  empty,
  appointments,
  professionalName,
  onAppointmentClick,
}: Pick<PatientSearchModalProps, 'professionalName' | 'onAppointmentClick'> & {
  title: string;
  empty: string;
  appointments: AppointmentDto[];
}) {
  return (
    <section aria-label={title}>
      <h3 className="mb-1 font-semibold text-sm">{title}</h3>
      {appointments.length === 0 ? (
        <p className="text-ink-3 text-sm">{empty}</p>
      ) : (
        <Card className="divide-y divide-border">
          {appointments.map((appointment) => (
            <Button
              key={appointment.id}
              type="button"
              variant="ghost"
              onClick={() => onAppointmentClick(appointment)}
              className="h-auto w-full justify-between gap-3 rounded-none px-3 py-2.5 text-left font-normal"
            >
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold tabular-nums">
                  {formatDate(appointment.startsAt)},{' '}
                  {formatTime(appointment.startsAt)}
                </span>
                <span className="truncate text-ink-3 text-sm">
                  {appointment.procedure}
                  {appointment.professionalId &&
                    ` · ${professionalName(appointment.professionalId)}`}
                </span>
              </span>
              <StatusBadge
                status={appointment.status}
                label={
                  APPOINTMENT_STATUS_LABELS[appointment.status] ??
                  appointment.status
                }
              />
            </Button>
          ))}
        </Card>
      )}
    </section>
  );
}

/**
 * Busca por paciente na Agenda (AGE-RN-34): acha a consulta sem saber o dia.
 * Traz todas as situações, canceladas inclusive, qualquer que seja o filtro da
 * tela. O nome buscado vai no corpo do pedido; na URL, só o id do paciente.
 */
export function PatientSearchModal({
  professionalName,
  onAppointmentClick,
  onClose,
}: PatientSearchModalProps) {
  const [patientId, setPatientId] = useState('');
  const { data, error, refresh } = useApiQuery<PatientAppointmentsDto>(
    patientId
      ? `/api/appointments/by-patient?patientId=${encodeURIComponent(patientId)}`
      : null,
  );
  const listProps = { professionalName, onAppointmentClick };
  return (
    <Modal title="Buscar paciente na agenda" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <PatientPicker
          value={patientId}
          onChange={setPatientId}
          includeInactive
          termInBody
        />
        {error && <ErrorAlert message={error} onRetry={refresh} />}
        {patientId && !data && !error && <LoadingIndicator />}
        {data && (
          <>
            <AppointmentList
              title="Próximas consultas"
              empty="Nenhuma consulta marcada."
              appointments={data.upcoming}
              {...listProps}
            />
            <AppointmentList
              title="Consultas recentes"
              empty="Nenhuma consulta anterior."
              appointments={data.recent}
              {...listProps}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
