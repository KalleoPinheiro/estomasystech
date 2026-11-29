import 'server-only';
import { findDressingReturn } from '@/application/clinical/schedule-dressing-return';
import type { DressingRecord } from '@/domain/clinical/dressing-record';
import type { FollowUp } from '@/domain/followup/follow-up';
import { startOfZonedDayAfter, zonedDateKey } from '@/domain/shared/time-zone';
import { getRepositories } from '@/infrastructure/container';
import { recordAudit } from '@/lib/audit';
import { assertPatientAccessibleToProfessional } from '@/lib/auth/professional-patient-scope';
import type { Session } from '@/lib/auth/session';
import { sessionScope } from '@/lib/auth/tenant-scope';
import {
  type DressingReturnState,
  type PatientDressingsDto,
  toDressingRecordDto,
} from '@/lib/dto';

/** Consulta cancelada ou falta não recebe curativo; a concluída sim. */
const DRESSING_STATUSES: ReadonlySet<string> = new Set([
  'scheduled',
  'confirmed',
  'completed',
]);

/**
 * Retorno já programado aparece ao recarregar; troca que já passou sem
 * retorno fica atrasada, sem oferecer o botão (#1030).
 */
function returnStatesOf(
  records: readonly DressingRecord[],
  pending: readonly FollowUp[],
  today: string,
): Record<string, DressingReturnState> {
  const states: Record<string, DressingReturnState> = {};
  for (const record of records) {
    const nextChangeOn = record.content?.nextChangeOn;
    if (!nextChangeOn) continue;
    if (
      findDressingReturn(pending, {
        appointmentId: record.appointmentId,
        nextChangeOn,
      })
    ) {
      states[record.id] = 'scheduled';
    } else if (nextChangeOn < today) {
      states[record.id] = 'overdue';
    }
  }
  return states;
}

/** Bastam as últimas consultas: o curativo é registrado na consulta do dia. */
export const DRESSING_APPOINTMENT_OPTIONS_MAX = 30;

/**
 * Aba de curativos da ficha (#963, T4b), no molde das outras leituras do
 * prontuário: escopo de empresa pela sessão, R4 do Profissional (sem vínculo
 * = 404) e a leitura auditada. Traz junto as consultas do paciente e os
 * insumos ativos, que o formulário oferece.
 */
export async function listPatientDressings(
  session: Session,
  id: string,
  now: Date = new Date(),
): Promise<PatientDressingsDto> {
  // Curativo só em consulta de hoje ou passada (#1025): a futura não aparece.
  const endOfToday = startOfZonedDayAfter(now);
  const {
    dressingRecords,
    appointments,
    supplies,
    followUps,
    auditEvents,
    professionalPatientLinks,
  } = await getRepositories(sessionScope(session));
  await assertPatientAccessibleToProfessional(
    session,
    id,
    professionalPatientLinks,
  );
  const [records, patientAppointments, allSupplies, pending] =
    await Promise.all([
      dressingRecords.findByPatientId(id),
      appointments.findByPatientId(id),
      supplies.findAll(),
      followUps.findAll({ patientId: id, status: 'pending' }),
    ]);
  recordAudit(auditEvents, session, {
    action: 'read',
    resourceType: 'curativo',
    resourceId: id,
    patientId: id,
  });
  return {
    records: records.map(toDressingRecordDto),
    appointments: patientAppointments
      .filter(
        (appointment) =>
          DRESSING_STATUSES.has(appointment.status) &&
          appointment.slot.start < endOfToday,
      )
      .sort((a, b) => b.slot.start.getTime() - a.slot.start.getTime())
      .slice(0, DRESSING_APPOINTMENT_OPTIONS_MAX)
      .map((appointment) => ({
        id: appointment.id,
        startsAt: appointment.slot.start.toISOString(),
        procedure: appointment.procedure,
      })),
    supplies: allSupplies
      .filter((supply) => supply.isActive)
      .map((supply) => ({
        id: supply.id,
        name: supply.name,
        unit: supply.unit,
        category: supply.category,
      })),
    returnStates: returnStatesOf(records, pending, zonedDateKey(now)),
  };
}
