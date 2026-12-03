import type { LabExam, LabExamCode } from '@/domain/clinical/lab-exam';

/** Exame laboratorial seriado (#967) para a ficha e a exportação do titular. */
export interface LabExamDto {
  id: string;
  patientId: string;
  examDate: string;
  examCode: LabExamCode;
  customName: string | null;
  result: string;
  referenceRange: string | null;
  notes: string | null;
  createdAt: string;
}

export const toLabExamDto = (exam: LabExam): LabExamDto => ({
  id: exam.id,
  patientId: exam.patientId,
  examDate: exam.examDate,
  examCode: exam.examCode,
  customName: exam.customName,
  result: exam.result,
  referenceRange: exam.referenceRange,
  notes: exam.notes,
  createdAt: exam.createdAt.toISOString(),
});
