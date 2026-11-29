import 'server-only';
import { startOfZonedDayAfter } from '@/domain/shared/time-zone';
import { getRepositories } from '@/infrastructure/container';
import { recordAudit } from '@/lib/audit';
import { assertPatientAccessibleToProfessional } from '@/lib/auth/professional-patient-scope';
import type { Session } from '@/lib/auth/session';
import { sessionScope } from '@/lib/auth/tenant-scope';
import { type PatientDressingsDto, toDressingRecordDto } from '@/lib/dto';

/** Consulta cancelada ou falta não recebe curativo; a concluída sim. */
const DRESSING_STATUSES: ReadonlySet<string> = new Set([
  'scheduled',
  'confirmed',
  'completed',
]);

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
    auditEvents,
    professionalPatientLinks,
  } = await getRepositories(sessionScope(session));
  await assertPatientAccessibleToProfessional(
    session,
    id,
    professionalPatientLinks,
  );
  const [records, patientAppointments, allSupplies] = await Promise.all([
    dressingRecords.findByPatientId(id),
    appointments.findByPatientId(id),
    supplies.findAll(),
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
  };
}
