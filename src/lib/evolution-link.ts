import { startOfZonedDayAfter } from '@/domain/shared/time-zone';
import type { AppointmentDto } from '@/lib/dto';

/** Rota da API que decide quem registra evolução (mesma matriz da aba da ficha). */
export const EVOLUTIONS_API = '/api/patients/_/evolutions';

/** Consulta cancelada ou falta não recebe registro clínico; a concluída sim. */
const CLINICAL_RECORD_STATUSES: ReadonlySet<string> = new Set([
  'scheduled',
  'confirmed',
  'completed',
]);

/**
 * A consulta aceita registro clínico (curativo #1025, evolução #1031 e DEV-267):
 * de hoje, a qualquer hora, ou passada, no fuso da clínica, sem cancelamento nem
 * falta. A lista da ficha e o atalho da consulta usam esta mesma regra.
 */
export function takesClinicalRecord(
  appointment: { status: string; startsAt: string | Date },
  now: Date,
): boolean {
  return (
    CLINICAL_RECORD_STATUSES.has(appointment.status) &&
    new Date(appointment.startsAt) < startOfZonedDayAfter(now)
  );
}

/** Ficha do paciente com a nova evolução aberta e a consulta escolhida (DEV-267). */
export function newEvolutionHref(
  appointment: Pick<AppointmentDto, 'id' | 'patientId'>,
): string {
  return `/pacientes/${appointment.patientId}?aba=evolucoes&consulta=${appointment.id}`;
}
