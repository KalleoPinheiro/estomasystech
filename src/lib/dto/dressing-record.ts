import type {
  DressingContent,
  DressingItem,
  DressingRecord,
} from '@/domain/clinical/dressing-record';
import type { SupplyCategory } from '@/domain/inventory/supply';

/** Curativo em etapas (#963) para a tela e a exportação do titular. */
export interface DressingRecordDto {
  id: string;
  patientId: string;
  appointmentId: string;
  conditionId: string | null;
  professionalId: string | null;
  /** `null` depois da anonimização: o registro e a data ficam. */
  content: DressingContent | null;
  items: DressingItem[];
  createdAt: string;
}

export const toDressingRecordDto = (
  record: DressingRecord,
): DressingRecordDto => ({
  id: record.id,
  patientId: record.patientId,
  appointmentId: record.appointmentId,
  conditionId: record.conditionId,
  professionalId: record.professionalId,
  content: record.content,
  items: record.items.map((item) => ({ ...item })),
  createdAt: record.createdAt.toISOString(),
});

/** Consulta que o curativo pode citar: as mais recentes primeiro. */
export interface DressingAppointmentOptionDto {
  id: string;
  startsAt: string;
  procedure: string;
}

/** Insumo ativo que pode entrar numa etapa do curativo. */
export interface DressingSupplyOptionDto {
  id: string;
  name: string;
  unit: string;
  category: SupplyCategory | null;
}

export interface PatientDressingsDto {
  records: DressingRecordDto[];
  appointments: DressingAppointmentOptionDto[];
  supplies: DressingSupplyOptionDto[];
}
