import 'server-only';
import { ListPatientAppointments } from '@/application/appointments/list-patient-appointments';
import { SuggestNextSlot } from '@/application/appointments/suggest-next-slot';
import { getRepositories } from '@/infrastructure/container';
import { professionalScopeFor } from '@/lib/auth/appointment-query';
import type { Session } from '@/lib/auth/session';
import { sessionScope, writeScope } from '@/lib/auth/tenant-scope';
import {
  type NextSlotDto,
  type PatientAppointmentsDto,
  toAppointmentDto,
} from '@/lib/dto';

/**
 * Horário sugerido para a nova consulta (AGE-RN-33). Mesmo escopo da grade
 * (`loadScheduleConfig`); o Profissional recebe sempre o próprio horário.
 */
export async function suggestNextSlotFor(
  session: Session,
  input: {
    day: string;
    durationMinutes: number;
    professionalId?: string;
    advance: boolean;
  },
): Promise<NextSlotDto> {
  const professional = professionalScopeFor(session, input.professionalId);
  const { scheduleConfig, scheduleAvailability } = await getRepositories(
    writeScope(session),
  );
  const slot = await new SuggestNextSlot(
    scheduleConfig,
    scheduleAvailability,
  ).execute({
    day: input.day,
    durationMinutes: input.durationMinutes,
    professionalId: professional.none
      ? null
      : (professional.professionalId ?? null),
    advance: input.advance,
  });
  return { startsAt: slot?.start.toISOString() ?? null };
}

/**
 * Consultas de um paciente para a busca da Agenda (AGE-RN-34), no mesmo escopo
 * de empresa e de papel de `listAppointmentsFor`.
 */
export async function listPatientAppointmentsFor(
  session: Session,
  patientId: string,
): Promise<PatientAppointmentsDto> {
  const professional = professionalScopeFor(session, undefined);
  if (professional.none) {
    return { upcoming: [], recent: [] };
  }
  const { appointments, patients } = await getRepositories(
    sessionScope(session),
  );
  const found = await new ListPatientAppointments(
    appointments,
    patients,
  ).execute({ patientId, professionalId: professional.professionalId });
  const toDto = ({
    appointment,
    patientName,
    patientBirthDate,
  }: (typeof found.recent)[number]) =>
    toAppointmentDto(appointment, patientName, patientBirthDate);
  return {
    upcoming: found.upcoming.map(toDto),
    recent: found.recent.map(toDto),
  };
}
