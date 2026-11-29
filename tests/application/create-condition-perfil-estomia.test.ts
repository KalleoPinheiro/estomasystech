import { beforeEach, describe, expect, it } from 'vitest';
import { CreateCondition } from '@/application/clinical/create-condition';
import { CreatePatient } from '@/application/patients/create-patient';
import { ValidationError } from '@/domain/shared/errors';
import { InMemoryClinicalConditionRepository } from '@/infrastructure/persistence/in-memory/in-memory-clinical-repositories';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';

describe('Feature: Nova estomia com perfil (#960)', () => {
  let patients: InMemoryPatientRepository;
  let conditions: InMemoryClinicalConditionRepository;
  let patientId: string;

  beforeEach(async () => {
    patients = new InMemoryPatientRepository();
    conditions = new InMemoryClinicalConditionRepository();
    patientId = (
      await new CreatePatient(patients).execute({
        fullName: 'João Souza',
        email: 'joao@example.com',
        phone: '11999990001',
      })
    ).id;
  });

  it('Dado estomia com cirurgia e perfil, Quando criar, Então grava o perfil', async () => {
    const created = await new CreateCondition(conditions, patients).execute({
      patientId,
      kind: 'stoma',
      title: 'Ileostomia de proteção',
      stomaType: 'ileostomia',
      startedAt: new Date('2026-10-01T12:00:00Z'),
      surgeryUrgency: 'elective',
      preopMarking: true,
      permanence: 'temporary',
      construction: 'loop',
      quadrant: 'right_lower',
    });

    const stored = await conditions.findById(created.id);
    expect(stored?.surgeryUrgency).toBe('elective');
    expect(stored?.preopMarking).toBe(true);
    expect(stored?.permanence).toBe('temporary');
    expect(stored?.construction).toBe('loop');
    expect(stored?.quadrant).toBe('right_lower');
    expect(stored?.startedAt?.toISOString()).toBe('2026-10-01T12:00:00.000Z');
  });

  it('Dado quadrante inválido, Quando criar, Então recusa e não grava', async () => {
    await expect(
      new CreateCondition(conditions, patients).execute({
        patientId,
        kind: 'stoma',
        title: 'Colostomia',
        stomaType: 'colostomia',
        quadrant: 'inexistente',
      }),
    ).rejects.toThrow(ValidationError);
    expect(await conditions.findByPatientId(patientId)).toHaveLength(0);
  });
});
