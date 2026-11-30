import { describe, expect, it } from 'vitest';
import { CarePlanDiagnosis } from '@/domain/clinical/care-plan-diagnosis';
import { ClinicNursingDiagnosis } from '@/domain/taxonomy/clinic-nursing-diagnosis';
import { toCarePlanDiagnosisDto } from '@/lib/dto/care-plan';
import { toClinicNursingDiagnosisDto } from '@/lib/dto/taxonomy';

const CARE = 'Lavar as mãos antes de trocar a bolsa';

const planDiagnosis = (familyCare?: string | null) =>
  CarePlanDiagnosis.create({
    carePlanId: 'plan-1',
    diagnosisCode: null,
    diagnosisLabel: 'Autocuidado com a estomia',
    type: 'promocao-saude',
    definingCharacteristics: 'Quer aprender a trocar a bolsa',
    familyCare,
  });

const catalogEntry = (familyCare?: string | null) =>
  ClinicNursingDiagnosis.create({
    clinicId: 'clinic-1',
    label: 'Autocuidado com a estomia',
    familyCare,
  });

describe('Feature: cuidados para a família nos DTOs (PRO-RN-55)', () => {
  it('Dado diagnóstico do plano com cuidados, Quando mapear, Então o DTO leva o texto; sem cuidados, o campo não aparece', () => {
    expect(toCarePlanDiagnosisDto(planDiagnosis(CARE)).familyCare).toBe(CARE);
    expect(toCarePlanDiagnosisDto(planDiagnosis(null))).not.toHaveProperty(
      'familyCare',
    );
  });

  it('Dado item do catálogo com cuidados, Quando mapear, Então o DTO leva o texto; sem cuidados, o campo não aparece', () => {
    expect(toClinicNursingDiagnosisDto(catalogEntry(CARE)).familyCare).toBe(
      CARE,
    );
    expect(toClinicNursingDiagnosisDto(catalogEntry())).not.toHaveProperty(
      'familyCare',
    );
  });
});
