import { describe, expect, it, vi } from 'vitest';
import {
  loadPatientDataExport,
  type PatientDataExportRepos,
} from '@/application/patients/load-patient-data-export';
import { Patient } from '@/domain/patient/patient';

/** Cada repositório devolve um marcador próprio: dá para ver de onde veio cada campo. */
const fakeRepos = () => {
  const found = (tag: string) => vi.fn(async () => [tag]);
  return {
    anamneses: { findByPatientId: vi.fn(async () => 'anamnese') },
    evolutions: { findByPatientId: found('evolucao') },
    dressingRecords: { findByPatientId: found('curativo') },
    conditions: { findByPatientId: vi.fn(async () => [{ id: 'cond-1' }]) },
    assessments: { findByConditionIds: found('avaliacao') },
    conditionPhotos: { findByConditionIds: found('foto') },
    appointments: { findByPatientId: found('consulta') },
    invoices: { findAll: found('fatura') },
    consentRecords: { findByPatientId: found('termo') },
    sessionPackages: { findByPatientId: found('pacote') },
    guardians: { findById: vi.fn(async () => 'responsavel') },
  };
};

describe('Feature: exportação dos dados do titular (LGPD art. 18, #293)', () => {
  it('Dado titular com responsável, Quando exporta, Então cada parte vem do seu repositório, buscada pelo titular', async () => {
    const patient = Patient.create({
      fullName: 'Maria da Silva',
      phone: '11999990000',
      guardianId: 'resp-1',
    });
    const repos = fakeRepos();

    const data = await loadPatientDataExport(
      repos as unknown as PatientDataExportRepos,
      patient,
    );

    expect(data).toEqual({
      patient,
      guardian: 'responsavel',
      anamnesis: 'anamnese',
      evolutions: ['evolucao'],
      dressingRecords: ['curativo'],
      conditions: [{ id: 'cond-1' }],
      assessments: ['avaliacao'],
      photos: ['foto'],
      appointments: ['consulta'],
      invoices: ['fatura'],
      consents: ['termo'],
      packages: ['pacote'],
    });
    for (const repo of [
      repos.anamneses,
      repos.evolutions,
      repos.dressingRecords,
      repos.conditions,
      repos.appointments,
      repos.consentRecords,
      repos.sessionPackages,
    ]) {
      expect(repo.findByPatientId).toHaveBeenCalledWith(patient.id);
    }
    expect(repos.invoices.findAll).toHaveBeenCalledWith({
      patientId: patient.id,
    });
    expect(repos.assessments.findByConditionIds).toHaveBeenCalledWith([
      'cond-1',
    ]);
    expect(repos.conditionPhotos.findByConditionIds).toHaveBeenCalledWith([
      'cond-1',
    ]);
    expect(repos.guardians.findById).toHaveBeenCalledWith('resp-1');
  });

  it('Dado titular sem responsável, Quando exporta, Então o responsável é nulo e nem é buscado', async () => {
    const patient = Patient.create({
      fullName: 'João Souza',
      phone: '11988880000',
    });
    const repos = fakeRepos();

    const data = await loadPatientDataExport(
      repos as unknown as PatientDataExportRepos,
      patient,
    );

    expect(data.guardian).toBeNull();
    expect(repos.guardians.findById).not.toHaveBeenCalled();
  });
});
