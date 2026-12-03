import type { LabExamRepository } from '@/domain/clinical/clinical-repositories';
import { LabExam, type LabExamProps } from '@/domain/clinical/lab-exam';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import { NotFoundError } from '@/domain/shared/errors';

async function requirePatient(
  patients: PatientRepository,
  patientId: string,
): Promise<void> {
  const patient = await patients.findById(patientId);
  if (!patient) {
    throw new NotFoundError('Paciente', patientId);
  }
}

export type AddLabExamInput = Omit<LabExamProps, 'id' | 'createdAt'>;

/** Registra um exame laboratorial para o paciente (#967). */
export class AddLabExam {
  constructor(
    private readonly labExams: LabExamRepository,
    private readonly patients: PatientRepository,
  ) {}

  async execute(input: AddLabExamInput): Promise<LabExam> {
    await requirePatient(this.patients, input.patientId);
    const exam = LabExam.create(input);
    await this.labExams.save(exam);
    return exam;
  }
}

/** Lista os exames laboratoriais do paciente (#967). */
export class ListLabExams {
  constructor(
    private readonly labExams: LabExamRepository,
    private readonly patients: PatientRepository,
  ) {}

  async execute(input: { patientId: string }): Promise<LabExam[]> {
    await requirePatient(this.patients, input.patientId);
    return this.labExams.findByPatientId(input.patientId);
  }
}

/** Remove um exame laboratorial pertencente ao paciente (#967). */
export class DeleteLabExam {
  constructor(
    private readonly labExams: LabExamRepository,
    private readonly patients: PatientRepository,
  ) {}

  async execute(input: { patientId: string; examId: string }): Promise<void> {
    await requirePatient(this.patients, input.patientId);
    const deleted = await this.labExams.deleteById(
      input.examId,
      input.patientId,
    );
    if (!deleted) {
      throw new NotFoundError('Exame laboratorial', input.examId);
    }
  }
}
