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

describe('Feature: Classificação da ferida na avaliação (#959)', () => {
  let patients: InMemoryPatientRepository;
  let conditions: InMemoryClinicalConditionRepository;
  let assessments: InMemoryConditionAssessmentRepository;
  let patientId: string;

  const createWound = (etiology: string | null) =>
    new CreateCondition(conditions, patients).execute({
      patientId,
      kind: 'wound',
      title: 'Sacral',
      etiology,
    });

  beforeEach(async () => {
    patients = new InMemoryPatientRepository();
    conditions = new InMemoryClinicalConditionRepository();
    assessments = new InMemoryConditionAssessmentRepository();
    patientId = (
      await new CreatePatient(patients).execute({
        fullName: 'Maria da Silva',
        email: 'maria@example.com',
        phone: '11999990000',
      })
    ).id;
  });

  it('Dado LP com estágio 3, túnel e dor no curativo, Quando avaliar, Então grava tudo', async () => {
    const wound = await createWound('pressure_injury');

    await new AddConditionAssessment(assessments, conditions).execute({
      conditionId: wound.id,
      woundClassification: 'stage_3',
      tunnelDepthMm: 20,
      tunnelClock: 6,
      periwoundSkin: 'maceration',
      painAtDressing: 7,
      biofilmSigns: 'slough_reforms',
    });

    const [stored] = await assessments.findByConditionId(wound.id);
    expect(stored.woundClassification).toBe('stage_3');
    expect(stored.tunnelDepthMm).toBe(20);
    expect(stored.tunnelClock).toBe(6);
    expect(stored.periwoundSkin).toEqual(['maceration']);
    expect(stored.painAtDressing).toBe(7);
    expect(stored.biofilmSigns).toEqual(['slough_reforms']);
  });

  it('Dado queimadura com estágio de LP, Quando avaliar, Então recusa e não grava', async () => {
    const wound = await createWound('burn');

    await expect(
      new AddConditionAssessment(assessments, conditions).execute({
        conditionId: wound.id,
        woundClassification: 'stage_3',
      }),
    ).rejects.toThrow(ValidationError);
    expect(await assessments.findByConditionId(wound.id)).toHaveLength(0);
  });

  it('Dado ferida sem etiologia, Quando avaliar sem classificação, Então grava', async () => {
    const wound = await createWound(null);

    await new AddConditionAssessment(assessments, conditions).execute({
      conditionId: wound.id,
      painAtDressing: 2,
    });

    expect(await assessments.findByConditionId(wound.id)).toHaveLength(1);
  });

  it('Dado ferida sem etiologia, Quando avaliar com classificação, Então recusa', async () => {
    const wound = await createWound(null);

    await expect(
      new AddConditionAssessment(assessments, conditions).execute({
        conditionId: wound.id,
        woundClassification: 'stage_1',
      }),
    ).rejects.toThrow(
      'Classificação stage_1 não se aplica à etiologia da ferida',
    );
  });
});
