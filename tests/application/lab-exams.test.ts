import { describe, expect, it, vi } from 'vitest';
import {
  AddLabExam,
  DeleteLabExam,
  ListLabExams,
} from '@/application/clinical/lab-exams';
import {
  loadPatientDataExport,
  type PatientDataExportRepos,
} from '@/application/patients/load-patient-data-export';
import type { LabExamRepository } from '@/domain/clinical/clinical-repositories';
import { LabExam } from '@/domain/clinical/lab-exam';
import { Patient } from '@/domain/patient/patient';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import { NotFoundError } from '@/domain/shared/errors';

function makePatient(): Patient {
  return Patient.create({
    fullName: 'Maria da Silva',
    phone: '11999990000',
  });
}

function makeFakePatientRepo(patient: Patient | null): PatientRepository {
  return {
    findById: vi.fn(async () => patient),
  } as unknown as PatientRepository;
}

function makeFakeLabExamRepo(
  overrides: Partial<LabExamRepository> = {},
): LabExamRepository {
  return {
    save: vi.fn(async () => undefined),
    findByPatientId: vi.fn(async () => []),
    deleteById: vi.fn(async () => true),
    ...overrides,
  };
}

function makeExportRepos(labExamsRepo?: LabExamRepository) {
  const found = (tag: string) => vi.fn(async () => [tag]);
  return {
    anamneses: { findByPatientId: vi.fn(async () => null) },
    evolutions: { findByPatientId: found('evolucao') },
    dressingRecords: { findByPatientId: found('curativo') },
    ...(labExamsRepo ? { labExams: labExamsRepo } : {}),
    conditions: { findByPatientId: vi.fn(async () => []) },
    assessments: { findByConditionIds: vi.fn(async () => []) },
    conditionPhotos: { findByConditionIds: vi.fn(async () => []) },
    appointments: { findByPatientId: vi.fn(async () => []) },
    invoices: { findAll: vi.fn(async () => []) },
    consentRecords: { findByPatientId: vi.fn(async () => []) },
    sessionPackages: { findByPatientId: vi.fn(async () => []) },
    guardians: { findById: vi.fn(async () => null) },
  };
}

describe('Feature: Casos de uso de exames laboratoriais (#967)', () => {
  it('AddLabExam salva exame quando o paciente existe', async () => {
    const patient = makePatient();
    const patients = makeFakePatientRepo(patient);
    const labExams = makeFakeLabExamRepo();
    const useCase = new AddLabExam(labExams, patients);

    const exam = await useCase.execute({
      patientId: patient.id,
      examDate: '2026-03-15',
      examCode: 'albumina',
      result: '3,8 g/dL',
      referenceRange: '3,5 a 5,0 g/dL',
      notes: 'Estável',
    });

    expect(patients.findById).toHaveBeenCalledWith(patient.id);
    expect(labExams.save).toHaveBeenCalledWith(exam);
    expect(exam).toBeInstanceOf(LabExam);
    expect(exam.examCode).toBe('albumina');
    expect(exam.result).toBe('3,8 g/dL');
  });

  it('AddLabExam falha com NotFoundError quando o paciente não existe', async () => {
    const patients = makeFakePatientRepo(null);
    const labExams = makeFakeLabExamRepo();
    const useCase = new AddLabExam(labExams, patients);

    await expect(
      useCase.execute({
        patientId: 'pac-404',
        examDate: '2026-03-15',
        examCode: 'pcr',
        result: '5 mg/L',
      }),
    ).rejects.toThrow(NotFoundError);
    expect(labExams.save).not.toHaveBeenCalled();
  });

  it('ListLabExams lista os exames do paciente quando ele existe e falha com NotFoundError quando não existe', async () => {
    const patient = makePatient();
    const stored = LabExam.create({
      patientId: patient.id,
      examDate: '2026-03-15',
      examCode: 'pcr',
      result: '5 mg/L',
    });
    const labExams = makeFakeLabExamRepo({
      findByPatientId: vi.fn(async () => [stored]),
    });

    const listExisting = new ListLabExams(
      labExams,
      makeFakePatientRepo(patient),
    );
    const exams = await listExisting.execute({ patientId: patient.id });

    expect(exams).toEqual([stored]);
    expect(labExams.findByPatientId).toHaveBeenCalledWith(patient.id);

    const missingLabExams = makeFakeLabExamRepo();
    const listMissing = new ListLabExams(
      missingLabExams,
      makeFakePatientRepo(null),
    );
    await expect(listMissing.execute({ patientId: 'pac-404' })).rejects.toThrow(
      NotFoundError,
    );
    expect(missingLabExams.findByPatientId).not.toHaveBeenCalled();
  });

  it('DeleteLabExam remove o exame e falha com NotFoundError se paciente ou exame não existirem', async () => {
    const patient = makePatient();
    const labExams = makeFakeLabExamRepo({
      deleteById: vi.fn(async () => true),
    });
    const deleteOk = new DeleteLabExam(labExams, makeFakePatientRepo(patient));

    await deleteOk.execute({ patientId: patient.id, examId: 'exam-1' });
    expect(labExams.deleteById).toHaveBeenCalledWith('exam-1', patient.id);

    const noPatient = new DeleteLabExam(
      makeFakeLabExamRepo(),
      makeFakePatientRepo(null),
    );
    await expect(
      noPatient.execute({ patientId: 'pac-404', examId: 'exam-1' }),
    ).rejects.toThrow(NotFoundError);

    const noExamRepo = makeFakeLabExamRepo({
      deleteById: vi.fn(async () => false),
    });
    const noExam = new DeleteLabExam(noExamRepo, makeFakePatientRepo(patient));
    const attempt = noExam.execute({
      patientId: patient.id,
      examId: 'exam-404',
    });

    await expect(attempt).rejects.toBeInstanceOf(NotFoundError);
    await expect(attempt).rejects.toMatchObject({
      entity: 'Exame laboratorial',
      entityId: 'exam-404',
    });
  });

  it('loadPatientDataExport inclui labExams apenas quando o repositório é informado', async () => {
    const patient = makePatient();
    const exam = LabExam.create({
      patientId: patient.id,
      examDate: '2026-03-15',
      examCode: 'vitamina_d',
      result: '34 ng/mL',
    });
    const labExamsRepo = makeFakeLabExamRepo({
      findByPatientId: vi.fn(async () => [exam]),
    });

    const withLabExams = await loadPatientDataExport(
      makeExportRepos(labExamsRepo) as unknown as PatientDataExportRepos,
      patient,
    );
    expect(withLabExams.labExams).toEqual([exam]);
    expect(labExamsRepo.findByPatientId).toHaveBeenCalledWith(patient.id);

    const withoutLabExams = await loadPatientDataExport(
      makeExportRepos() as unknown as PatientDataExportRepos,
      patient,
    );
    expect(withoutLabExams).not.toHaveProperty('labExams');
  });
});
