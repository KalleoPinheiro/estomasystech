import Link from 'next/link';
import { RecordEvolutionLink } from '@/components/record-evolution-link';
import { StatusBadge } from '@/components/status-badge';
import { SummaryCard } from '@/components/summary-card';
import { startOfZonedDayAfter } from '@/domain/shared/time-zone';
import type { Session } from '@/lib/auth/session';
import { dayCounts, nextAppointment } from '@/lib/day-summary';
import type { AppointmentDto } from '@/lib/dto';
import { EVOLUTIONS_API } from '@/lib/evolution-link';
import { APPOINTMENT_STATUS_LABELS, formatTime } from '@/lib/format';
import { homonymPatientIds, listPatientName } from '@/lib/patient-name';
import { listAppointmentsFor } from '@/lib/server/data/appointments';
import { loadBlock } from '@/lib/server/data/load-block';
import { canRoleAccess } from '@/lib/staff-pages';

/** Próximo atendimento e números do dia, no topo da agenda de hoje (#428). */
function DayHighlights({ today }: { today: AppointmentDto[] }) {
  const next = nextAppointment(today, new Date());
  const counts = dayCounts(today);

  // Rótulo e contagem na mesma linha: no celular, cada linha a menos aqui tira a
  // 1ª consulta de baixo da barra inferior (DEV-275).
  return (
    <div data-day-highlights className="mb-1 border-border border-b pb-2">
      <div className="flex flex-wrap justify-between gap-x-3 text-ink-3 text-xs">
        {next && <p>Próximo atendimento</p>}
        <p data-day-counts>
          {`${counts.completed} de ${counts.total} concluídas`}
        </p>
      </div>
      {next && (
        <div data-next-appointment>
          <p className="font-semibold">
            <Link
              href={`/pacientes/${next.patientId}`}
              className="hover:underline"
            >
              {/* `span`: o link é `inline-flex` no celular, e o corte não age nele. */}
              <span className="wrap-anywhere max-sm:line-clamp-2">
                {`${next.patientName} · ${formatTime(next.startsAt)}`}
              </span>
            </Link>
          </p>
          <p className="wrap-anywhere text-ink-2 text-sm max-sm:line-clamp-1">{`Procedimento: ${next.procedure}`}</p>
        </div>
      )}
    </div>
  );
}

/**
 * Consultas de hoje no escopo do papel: o Profissional vê só a própria agenda
 * (R4), a recepção e o Admin, a da clínica (a agenda do dia vem do servidor,
 * sem passar por `/api`).
 */
export async function TodayAppointmentsCard({ session }: { session: Session }) {
  const now = new Date();
  const { data: today, error } = await loadBlock(() =>
    listAppointmentsFor(session, {
      from: startOfZonedDayAfter(now, 0),
      to: startOfZonedDayAfter(now),
    }),
  );
  const homonyms = homonymPatientIds(today ?? []);
  const canRecord = canRoleAccess(EVOLUTIONS_API, session.role);

  return (
    <SummaryCard
      title="Consultas de hoje"
      href={{ label: 'Ver agenda completa', url: '/agenda' }}
      error={error}
      isEmpty={!today || today.length === 0}
      emptyMessage="Nenhuma consulta agendada para hoje."
      emptyIcon="check-circle"
    >
      <DayHighlights today={today ?? []} />
      <ul className="divide-y divide-border">
        {(today ?? []).map((appointment) => (
          // Celular: horário e selo na 1ª linha e o nome na 2ª, com a largura toda (DEV-250).
          <li
            key={appointment.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 sm:flex-nowrap"
          >
            <span className="w-24 shrink-0 font-mono text-ink-2 text-sm">
              {formatTime(appointment.startsAt)}–
              {formatTime(appointment.endsAt)}
            </span>
            <div className="order-last min-w-0 basis-full sm:order-none sm:flex-1">
              <p className="wrap-anywhere line-clamp-2 font-medium">
                {listPatientName(appointment, homonyms)}
              </p>
              <p className="truncate text-ink-3 text-sm">
                {appointment.procedure}
              </p>
              <RecordEvolutionLink
                appointment={appointment}
                canRecord={canRecord}
                label={`Registrar evolução de ${listPatientName(appointment, homonyms)}`}
              />
            </div>
            <StatusBadge
              status={appointment.status}
              label={
                APPOINTMENT_STATUS_LABELS[appointment.status] ??
                appointment.status
              }
            />
          </li>
        ))}
      </ul>
    </SummaryCard>
  );
}
