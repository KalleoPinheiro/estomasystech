import { describe, expect, it } from 'vitest';
import type { PatientDataExport } from '@/application/patients/load-patient-data-export';
import {
  LAB_EXAM_CODES,
  LabExam,
  MAX_LAB_EXAM_NOTES_LENGTH,
  MAX_LAB_EXAM_TEXT_LENGTH,
} from '@/domain/clinical/lab-exam';
import { Patient } from '@/domain/patient/patient';
import { toLabExamDto } from '@/lib/dto';
import { toPatientExportDto } from '@/lib/dto/patient-export';
import { LAB_EXAM_CATALOG, labExamLabel } from '@/lib/lab-exam-catalog';
import { labExamSchema } from '@/lib/patient-record-schemas';

describe('Feature: Catálogo, DTO e schema Zod de exames laboratoriais (#967)', () => {
  it('cobre todos os códigos do catálogo com rótulo e referência padrão', () => {
    expect(Object.keys(LAB_EXAM_CATALOG)).toEqual([...LAB_EXAM_CODES]);
    for (const code of LAB_EXAM_CODES) {
      expect(LAB_EXAM_CATALOG[code].label.length).toBeGreaterThan(0);
      expect(typeof LAB_EXAM_CATALOG[code].defaultReference).toBe('string');
    }
    expect(LAB_EXAM_CATALOG.pcr).toEqual({
      label: 'PCR (Proteína C Reativa)',
      defaultReference: '< 5 mg/L',
    });
    expect(LAB_EXAM_CATALOG.outro).toEqual({
      label: 'Outro exame',
      defaultReference: '',
    });

    expect(labExamLabel('hemograma', null)).toBe('Hemograma');
    expect(labExamLabel('pcr', 'Ignorado')).toBe('PCR (Proteína C Reativa)');
    expect(labExamLabel('outro', '  Ácido úrico  ')).toBe('Ácido úrico');
    expect(labExamLabel('outro', null)).toBe('Outro exame');
    expect(labExamLabel('outro', '   ')).toBe('Outro exame');
  });

  it('valida payload com labExamSchema', () => {
    const parsed = labExamSchema.parse({
      examDate: '2026-03-15',
      examCode: 'pcr',
      customName: null,
      result: '  5 mg/L  ',
      referenceRange: '< 5 mg/L',
      notes: 'Dentro do esperado',
    });

    expect(parsed).toEqual({
      examDate: '2026-03-15',
      examCode: 'pcr',
      customName: null,
      result: '5 mg/L',
      referenceRange: '< 5 mg/L',
      notes: 'Dentro do esperado',
    });

    expect(
      labExamSchema.safeParse({
        examDate: '15/03/2026',
        examCode: 'pcr',
        result: '5 mg/L',
      }).success,
    ).toBe(false);
    expect(
      labExamSchema.safeParse({
        examDate: '2026-03-15',
        examCode: 'desconhecido',
        result: '5 mg/L',
      }).success,
    ).toBe(false);
    expect(
      labExamSchema.safeParse({
        examDate: '2026-03-15',
        examCode: 'pcr',
        result: '   ',
      }).success,
    ).toBe(false);
    expect(
      labExamSchema.safeParse({
        examDate: '2026-03-15',
        examCode: 'pcr',
        result: 'a'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(
      labExamSchema.safeParse({
        examDate: '2026-03-15',
        examCode: 'outro',
        customName: 'a'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
        result: '10',
      }).success,
    ).toBe(false);
    expect(
      labExamSchema.safeParse({
        examDate: '2026-03-15',
        examCode: 'pcr',
        result: '10',
        referenceRange: 'a'.repeat(MAX_LAB_EXAM_TEXT_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(
      labExamSchema.safeParse({
        examDate: '2026-03-15',
        examCode: 'pcr',
        result: '10',
        notes: 'a'.repeat(MAX_LAB_EXAM_NOTES_LENGTH + 1),
      }).success,
    ).toBe(false);
  });

  it('mapeia LabExam para LabExamDto e inclui labExams no toPatientExportDto quando presente', () => {
    const patient = Patient.create({
      fullName: 'Maria da Silva',
      phone: '11999990000',
    });
    const createdAt = new Date('2026-03-15T14:30:00.000Z');
    const exam = LabExam.create({
      id: 'exam-1',
      patientId: patient.id,
      examDate: '2026-03-15',
      examCode: 'hba1c',
      result: '6,8%',
      referenceRange: '< 5,7%',
      notes: 'Meta atingida',
      createdAt,
    });

    expect(toLabExamDto(exam)).toEqual({
      id: 'exam-1',
      patientId: patient.id,
      examDate: '2026-03-15',
      examCode: 'hba1c',
      customName: null,
      result: '6,8%',
      referenceRange: '< 5,7%',
      notes: 'Meta atingida',
      createdAt: '2026-03-15T14:30:00.000Z',
    });

    const baseExport: PatientDataExport = {
      patient,
      guardian: null,
      anamnesis: null,
      evolutions: [],
      conditions: [],
      assessments: [],
      photos: [],
      appointments: [],
      invoices: [],
      consents: [],
      packages: [],
    };

    expect(toPatientExportDto(baseExport)).not.toHaveProperty('labExams');
    expect(
      toPatientExportDto({ ...baseExport, labExams: [exam] }).labExams,
    ).toEqual([toLabExamDto(exam)]);
  });
});
