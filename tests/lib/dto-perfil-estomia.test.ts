import { describe, expect, it } from 'vitest';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import { toConditionDto } from '@/lib/dto';

describe('Feature: DTO com o perfil da estomia (#960)', () => {
  it('Dado estomia com perfil, Então o DTO traz os cinco campos', () => {
    const condition = ClinicalCondition.create({
      patientId: 'pac-1',
      kind: 'stoma',
      title: 'Colostomia',
      stomaType: 'colostomia',
      quadrant: 'left_lower',
    });
    expect(toConditionDto(condition)).toMatchObject({
      surgeryUrgency: null,
      preopMarking: null,
      permanence: null,
      construction: null,
      quadrant: 'left_lower',
    });
  });

  it('Dado demarcação marcada como não, Então o DTO traz o perfil', () => {
    const condition = ClinicalCondition.create({
      patientId: 'pac-1',
      kind: 'stoma',
      title: 'Colostomia',
      stomaType: 'colostomia',
      preopMarking: false,
    });
    expect(toConditionDto(condition).preopMarking).toBe(false);
  });

  it('Dado estomia sem perfil, Então o DTO não traz os campos', () => {
    const condition = ClinicalCondition.create({
      patientId: 'pac-1',
      kind: 'stoma',
      title: 'Colostomia',
      stomaType: 'colostomia',
    });
    expect(toConditionDto(condition)).not.toHaveProperty('quadrant');
  });

  it('Dado ferida, Então o DTO não traz o perfil da estomia', () => {
    const condition = ClinicalCondition.create({
      patientId: 'pac-1',
      kind: 'wound',
      title: 'Úlcera',
      quadrant: 'left_lower',
    });
    expect(toConditionDto(condition)).not.toHaveProperty('quadrant');
  });
});
