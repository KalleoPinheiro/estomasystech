import type { Anamnesis } from '@/domain/clinical/anamnesis';
import type { AnamnesisStructured } from '@/domain/clinical/anamnesis-structured';

export interface AnamnesisDto {
  patientId: string;
  comorbidities: string;
  allergies: string;
  medications: string;
  surgicalHistory: string;
  notes: string;
  structured?: AnamnesisStructured | null;
  updatedAt: string;
}

export const toAnamnesisDto = (anamnesis: Anamnesis): AnamnesisDto => ({
  patientId: anamnesis.patientId,
  comorbidities: anamnesis.comorbidities,
  allergies: anamnesis.allergies,
  medications: anamnesis.medications,
  surgicalHistory: anamnesis.surgicalHistory,
  notes: anamnesis.notes,
  ...(anamnesis.structured ? { structured: anamnesis.structured } : {}),
  updatedAt: anamnesis.updatedAt.toISOString(),
});
