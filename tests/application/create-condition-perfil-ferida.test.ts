import { beforeEach, describe, expect, it } from 'vitest';
import { CreateCondition } from '@/application/clinical/create-condition';
import { CreatePatient } from '@/application/patients/create-patient';
import { ValidationError } from '@/domain/shared/errors';
import { InMemoryClinicalConditionRepository } from '@/infrastructure/persistence/in-memory/in-memory-clinical-repositories';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';

describe('Feature: Nova ferida com perfil (#959)', () => {
  let patients: InMemoryPatientRepository;
  let conditions: InMemoryClinicalConditionRepository;
  let patientId: string;

  beforeEach(async () => {
    patients = new InMemoryPatientRepository();
    conditions = new InMemoryClinicalConditionRepository();
    patientId = (
      await new CreatePatient(patients).execute({
        fullName: 'Maria da Silva',
        email: 'maria@example.com',
        phone: '11999990000',
      })
    ).id;
  });

  it('Dado ferida com etiologia, cronicidade e recidiva, Quando criar, Então grava o perfil', async () => {
    const created = await new CreateCondition(conditions, patients).execute({
      patientId,
      kind: 'wound',
      title: 'Pé diabético D',
      etiology: 'diabetic_foot',
      chronicity: 'chronic',
      recurrent: true,
    });

    const stored = await conditions.findById(created.id);
    expect(stored?.etiology).toBe('diabetic_foot');
    expect(stored?.chronicity).toBe('chronic');
    expect(stored?.recurrent).toBe(true);
  });

  it('Dado etiologia inválida, Quando criar, Então recusa e não grava', async () => {
    await expect(
      new CreateCondition(conditions, patients).execute({
        patientId,
        kind: 'wound',
        title: 'Ferida',
        etiology: 'inexistente',
      }),
    ).rejects.toThrow(ValidationError);
    expect(await conditions.findByPatientId(patientId)).toHaveLength(0);
  });
});
