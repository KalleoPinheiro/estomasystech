import { beforeEach, describe, expect, it } from 'vitest';
import { AddConditionAssessment } from '@/application/clinical/add-condition-assessment';
import { CreateCondition } from '@/application/clinical/create-condition';
import { CreatePatient } from '@/application/patients/create-patient';
import { ValidationError } from '@/domain/shared/errors';
import {
  InMemoryClinicalConditionRepository,
  InMemoryConditionAssessmentRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-clinical-repositories';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';

describe('Feature: Avaliação de estomia completa (#960)', () => {
  let patients: InMemoryPatientRepository;
  let conditions: InMemoryClinicalConditionRepository;
  let assessments: InMemoryConditionAssessmentRepository;
  let patientId: string;

  const createStoma = (stomaType: 'ileostomia' | 'gastrostomia') =>
    new CreateCondition(conditions, patients).execute({
      patientId,
      kind: 'stoma',
      title: 'Estomia',
      stomaType,
    });

  const gastroFields = {
    gastroCatheter: 'low_profile',
    gastroFrench: 18,
    gastroBalloonMl: 5,
    gastroBumperCm: 2,
    gastroRotationFree: false,
    gastroLastChange: '2026-10-15',
  };

  beforeEach(async () => {
    patients = new InMemoryPatientRepository();
    conditions = new InMemoryClinicalConditionRepository();
    assessments = new InMemoryConditionAssessmentRepository();
    patientId = (
      await new CreatePatient(patients).execute({
        fullName: 'Ana Lima',
        email: 'ana@example.com',
        phone: '11999990002',
      })
    ).id;
  });

  it('Dado ileostomia com alto débito e equipamento, Quando avaliar, Então grava e descarta o cateter', async () => {
    const stoma = await createStoma('ileostomia');

    const created = await new AddConditionAssessment(
      assessments,
      conditions,
    ).execute({
      conditionId: stoma.id,
      stomaMucosaColor: 'bright_red',
      stomaHeight: 'flush',
      stomaOutputMl: 1500,
      appliancePlate: 'convex',
      stomaAdjuvants: 'paste,belt',
      stomaSelfCare: 'emptying,cleaning',
      applianceSource: 'health_plan',
      ...gastroFields,
    });

    const [stored] = await assessments.findByConditionId(stoma.id);
    expect(stored?.id).toBe(created.id);
    expect(stored?.stoma).toMatchObject({
      stomaMucosaColor: 'bright_red',
      stomaHeight: 'flush',
      stomaOutputMl: 1500,
      appliancePlate: 'convex',
      stomaAdjuvants: 'paste,belt',
      stomaSelfCare: 'emptying,cleaning',
      applianceSource: 'health_plan',
      gastroCatheter: null,
      gastroFrench: null,
      gastroLastChange: null,
    });
  });

  it('Dado gastrostomia, Quando avaliar o cateter, Então grava os campos do cateter', async () => {
    const stoma = await createStoma('gastrostomia');

    await new AddConditionAssessment(assessments, conditions).execute({
      conditionId: stoma.id,
      ...gastroFields,
    });

    const [stored] = await assessments.findByConditionId(stoma.id);
    expect(stored?.stoma).toMatchObject(gastroFields);
  });

  it('Dado ferida com campos de estomia, Quando avaliar, Então grava sem eles', async () => {
    const wound = await new CreateCondition(conditions, patients).execute({
      patientId,
      kind: 'wound',
      title: 'Sacral',
    });

    await new AddConditionAssessment(assessments, conditions).execute({
      conditionId: wound.id,
      painScale: 4,
      stomaOutputMl: 1500,
    });

    const [stored] = await assessments.findByConditionId(wound.id);
    expect(stored?.painScale).toBe(4);
    expect(stored?.stoma.stomaOutputMl).toBeNull();
  });

  it('Dado calibre fora da faixa na gastrostomia, Quando avaliar, Então recusa e não grava', async () => {
    const stoma = await createStoma('gastrostomia');

    await expect(
      new AddConditionAssessment(assessments, conditions).execute({
        conditionId: stoma.id,
        gastroFrench: 2,
      }),
    ).rejects.toThrow(ValidationError);
    expect(await assessments.findByConditionId(stoma.id)).toHaveLength(0);
  });
});
