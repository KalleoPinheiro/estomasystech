import type { EvolutionNoteRepository } from '@/domain/clinical/clinical-repositories';
import { EvolutionNote } from '@/domain/clinical/evolution-note';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import type { AppointmentRepository } from '@/domain/scheduling/appointment-repository';
import { NotFoundError } from '@/domain/shared/errors';

export interface AddEvolutionNoteInput {
  patientId: string;
  appointmentId?: string | null;
  professionalId?: string | null;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
}

/**
 * Registra a evolução SOAP. A consulta é opcional; quando informada, precisa
 * ser do paciente, como no curativo. Fora disso (ou sem o repositório de
 * consultas para conferir) responde "não encontrada", sem dizer se existe.
 */
export class AddEvolutionNote {
  constructor(
    private readonly evolutions: EvolutionNoteRepository,
    private readonly patients: PatientRepository,
    private readonly appointments?: Pick<AppointmentRepository, 'findById'>,
  ) {}

  async execute(input: AddEvolutionNoteInput): Promise<EvolutionNote> {
    const patient = await this.patients.findById(input.patientId);
    if (!patient) {
      throw new NotFoundError('Paciente', input.patientId);
    }
    if (input.appointmentId != null) {
      await this.assertAppointmentOfPatient(
        input.appointmentId,
        input.patientId,
      );
    }
    const note = EvolutionNote.create(input);
    await this.evolutions.save(note);
    return note;
  }

  private async assertAppointmentOfPatient(
    appointmentId: string,
    patientId: string,
  ): Promise<void> {
    const appointment = await this.appointments?.findById(appointmentId);
    if (appointment?.patientId !== patientId) {
      throw new NotFoundError('Consulta', appointmentId);
    }
  }
}
