import { beforeEach, describe, expect, it } from 'vitest';
import { AddConditionAssessment } from '@/application/clinical/add-condition-assessment';
import { CreateCondition } from '@/application/clinical/create-condition';
import { ResolveCondition } from '@/application/clinical/resolve-condition';
import { CreatePatient } from '@/application/patients/create-patient';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';
import {
  InMemoryClinicalConditionRepository,
  InMemoryConditionAssessmentRepository,
} from '@/infrastructure/persistence/in-memory/in-memory-clinical-repositories';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';

describe('Feature: escalas Braden e RESVECH 2.0 na avaliação (#962)', () => {
  let patients: InMemoryPatientRepository;
  let conditions: InMemoryClinicalConditionRepository;
  let assessments: InMemoryConditionAssessmentRepository;
  let patientId: string;

  const braden = {
    bradenSensory: 2,
    bradenMoisture: 2,
    bradenActivity: 1,
    bradenMobility: 2,
    bradenNutrition: 2,
    bradenFriction: 1,
  };
  const resvech = {
    resvechDimension: 2,
    resvechDepth: 1,
    resvechEdges: 1,
    resvechTissue: 2,
    resvechExudate: 1,
    resvechInfectionSigns: 'odor,periwound_edema',
  };

  const createCondition = (kind: 'wound' | 'stoma') =>
    new CreateCondition(conditions, patients).execute({
      patientId,
      kind,
      title: kind === 'wound' ? 'LPP sacral' : 'Colostomia',
      ...(kind === 'stoma' ? { stomaType: 'colostomia' as const } : {}),
    });

  beforeEach(async () => {
    patients = new InMemoryPatientRepository();
    conditions = new InMemoryClinicalConditionRepository();
    assessments = new InMemoryConditionAssessmentRepository();
    patientId = (
      await new CreatePatient(patients).execute({
        fullName: 'Ana Lima',
        email: 'ana@example.com',
        phone: '11999990003',
      })
    ).id;
  });

  it('Dado ferida, Quando avaliar com as duas escalas, Então grava e calcula os escores', async () => {
    const wound = await createCondition('wound');

    await new AddConditionAssessment(assessments, conditions).execute({
      conditionId: wound.id,
      ...braden,
      ...resvech,
    });

    const [stored] = await assessments.findByConditionId(wound.id);
    expect(stored?.scales).toEqual({ ...braden, ...resvech });
    expect(stored?.bradenScore).toBe(10);
    expect(stored?.resvechScore).toBe(9);
  });

  it('Dado estomia, Quando avaliar, Então mantém a Braden e descarta a RESVECH', async () => {
    const stoma = await createCondition('stoma');

    await new AddConditionAssessment(assessments, conditions).execute({
      conditionId: stoma.id,
      ...braden,
      ...resvech,
    });

    const [stored] = await assessments.findByConditionId(stoma.id);
    expect(stored?.bradenScore).toBe(10);
    expect(stored?.resvechScore).toBeNull();
    expect(stored?.scales).toMatchObject({
      resvechDimension: null,
      resvechInfectionSigns: null,
    });
  });

  it('Dado item fora da escala, Quando avaliar, Então recusa e não grava', async () => {
    const wound = await createCondition('wound');

    await expect(
      new AddConditionAssessment(assessments, conditions).execute({
        conditionId: wound.id,
        resvechDimension: 7,
      }),
    ).rejects.toThrow(ValidationError);
    expect(await assessments.findByConditionId(wound.id)).toHaveLength(0);
  });

  it('Dado estomia com RESVECH inválida, Quando avaliar, Então descarta sem recusar', async () => {
    const stoma = await createCondition('stoma');

    await new AddConditionAssessment(assessments, conditions).execute({
      conditionId: stoma.id,
      resvechDimension: 99,
    });

    const [stored] = await assessments.findByConditionId(stoma.id);
    expect(stored?.scales.resvechDimension).toBeNull();
  });

  it('Dado condição inexistente, Quando avaliar, Então recusa nomeando a condição clínica', async () => {
    const error = await new AddConditionAssessment(assessments, conditions)
      .execute({ conditionId: 'nao-existe', ...braden })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NotFoundError);
    expect(error).toMatchObject({
      entity: 'Condição clínica',
      entityId: 'nao-existe',
    });
  });

  it('Dado condição resolvida, Quando avaliar, Então recusa com o motivo', async () => {
    const wound = await createCondition('wound');
    await new ResolveCondition(conditions).execute({ id: wound.id });

    await expect(
      new AddConditionAssessment(assessments, conditions).execute({
        conditionId: wound.id,
        ...braden,
      }),
    ).rejects.toThrow(
      new ValidationError('Não é possível avaliar condição já resolvida'),
    );
  });
});
