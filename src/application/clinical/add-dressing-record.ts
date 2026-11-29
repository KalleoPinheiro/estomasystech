import type {
  ClinicalConditionRepository,
  DressingRecordRepository,
} from '@/domain/clinical/clinical-repositories';
import {
  type DressingContent,
  type DressingItem,
  DressingRecord,
} from '@/domain/clinical/dressing-record';
import type { SupplyRepository } from '@/domain/inventory/inventory-repositories';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import type { AppointmentRepository } from '@/domain/scheduling/appointment-repository';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';
import { startOfZonedDayAfter } from '@/domain/shared/time-zone';

export const FUTURE_APPOINTMENT_MESSAGE =
  'O curativo é registrado numa consulta de hoje ou já realizada';

export interface AddDressingRecordInput {
  patientId: string;
  appointmentId: string;
  conditionId?: string | null;
  professionalId?: string | null;
  content: DressingContent;
  items: readonly DressingItem[];
}

export interface AddDressingRecordRepos {
  dressingRecords: DressingRecordRepository;
  patients: PatientRepository;
  appointments: AppointmentRepository;
  conditions: ClinicalConditionRepository;
  supplies: SupplyRepository;
}

/**
 * Registra o curativo em etapas de uma consulta (#963, T4). A consulta e a
 * ferida precisam ser do paciente e cada insumo precisa existir na empresa;
 * qualquer um fora disso responde "não encontrado", sem dizer se existe em
 * outro lugar. A baixa no estoque fica com `DispenseDressingItems` (T5).
 */
export class AddDressingRecord {
  constructor(
    private readonly repos: AddDressingRecordRepos,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async execute(input: AddDressingRecordInput): Promise<DressingRecord> {
    await this.assertPatientOwns(input);
    await this.assertSuppliesExist(input.items);
    const record = DressingRecord.create(input);
    await this.repos.dressingRecords.save(record);
    return record;
  }

  private async assertPatientOwns(input: AddDressingRecordInput) {
    const patient = await this.repos.patients.findById(input.patientId);
    if (!patient) throw new NotFoundError('Paciente', input.patientId);
    const appointment = await this.repos.appointments.findById(
      input.appointmentId,
    );
    if (appointment?.patientId !== input.patientId) {
      throw new NotFoundError('Consulta', input.appointmentId);
    }
    // Consulta futura não recebe curativo nem baixa estoque (#1025).
    if (appointment.slot.start >= startOfZonedDayAfter(this.now())) {
      throw new ValidationError(FUTURE_APPOINTMENT_MESSAGE);
    }
    if (!input.conditionId) return;
    const condition = await this.repos.conditions.findById(input.conditionId);
    if (condition?.patientId !== input.patientId) {
      throw new NotFoundError('Condição', input.conditionId);
    }
  }

  private async assertSuppliesExist(items: readonly DressingItem[]) {
    const ids = [...new Set(items.map((item) => item.supplyId.trim()))];
    for (const id of ids) {
      if (!(await this.repos.supplies.findById(id))) {
        throw new NotFoundError('Insumo', id);
      }
    }
  }
}
