import { describe, expect, it } from 'vitest';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import { toAssessmentDto } from '@/lib/dto';

describe('Feature: DTO da avaliação de estomia (#960)', () => {
  it('Dado avaliação com campos de estomia, Então o DTO traz só os preenchidos e as listas separadas', () => {
    const assessment = ConditionAssessment.create({
      conditionId: 'c1',
      stomaOutputMl: 1200,
      gastroRotationFree: false,
      stomaAdjuvants: 'powder,ring',
    });
    expect(toAssessmentDto(assessment).stoma).toEqual({
      stomaOutputMl: 1200,
      gastroRotationFree: false,
      stomaAdjuvants: ['powder', 'ring'],
    });
  });

  it('Dado avaliação sem campos de estomia, Então o DTO não traz o bloco', () => {
    const assessment = ConditionAssessment.create({ conditionId: 'c1' });
    expect(toAssessmentDto(assessment)).not.toHaveProperty('stoma');
  });
});
