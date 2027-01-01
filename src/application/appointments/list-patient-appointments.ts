import type { PatientRepository } from '@/domain/patient/patient-repository';
import type { Appointment } from '@/domain/scheduling/appointment';
import type { AppointmentRepository } from '@/domain/scheduling/appointment-repository';
import type { AppointmentWithPatient } from './list-appointments';

/** Teto de cada lista: é para achar a consulta, não para navegar o histórico. */
export const PATIENT_UPCOMING_LIMIT = 20;
export const PATIENT_RECENT_LIMIT = 10;

export interface ListPatientAppointmentsInput {
  patientId: string;
  /** Recorte do papel: o Profissional só vê a própria agenda. */
  professionalId?: string;
  now?: Date;
}

export interface PatientAppointments {
  /** Consultas que ainda não terminaram, da mais próxima para a mais distante. */
  upcoming: AppointmentWithPatient[];
  /** Consultas já encerradas, da mais recente para a mais antiga. */
  recent: AppointmentWithPatient[];
}

/**
 * Consultas de um paciente para a busca da Agenda (AGE-RN-34), canceladas
 * inclusive. Paciente fora do escopo devolve listas vazias, sem dizer que existe.
 */
export class ListPatientAppointments {
  constructor(
    private readonly appointments: Pick<
      AppointmentRepository,
      'findByPatientId'
    >,
    private readonly patients: Pick<PatientRepository, 'findById'>,
  ) {}

  async execute(
    input: ListPatientAppointmentsInput,
  ): Promise<PatientAppointments> {
    const patient = await this.patients.findById(input.patientId);
    if (!patient) {
      return { upcoming: [], recent: [] };
    }
    const now = input.now ?? new Date();
    const all = (await this.appointments.findByPatientId(patient.id)).filter(
      ({ professionalId }) =>
        input.professionalId === undefined ||
        professionalId === input.professionalId,
    );
    const ended = ({ slot }: Appointment) => slot.end <= now;
    const withPatient = (appointment: Appointment) => ({
      appointment,
      patientName: patient.fullName,
      patientBirthDate: patient.birthDate,
    });
    const startsAt = ({ slot }: Appointment) => slot.start.getTime();

    return {
      upcoming: all
        .filter((appointment) => !ended(appointment))
        .sort((a, b) => startsAt(a) - startsAt(b))
        .slice(0, PATIENT_UPCOMING_LIMIT)
        .map(withPatient),
      recent: all
        .filter(ended)
        .sort((a, b) => startsAt(b) - startsAt(a))
        .slice(0, PATIENT_RECENT_LIMIT)
        .map(withPatient),
    };
  }
}
