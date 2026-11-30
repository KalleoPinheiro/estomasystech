import { describe, expect, it } from 'vitest';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import {
  normalizeStomaProfile,
  STOMA_CONSTRUCTIONS,
  STOMA_PERMANENCES,
  STOMA_QUADRANTS,
  STOMA_SURGERY_URGENCIES,
  validateStomaProfile,
} from '@/domain/clinical/stoma-profile';
import { ValidationError } from '@/domain/shared/errors';

const base = {
  patientId: 'pac-1',
  kind: 'stoma' as const,
  title: 'Colostomia',
};

describe('Feature: perfil da estomia (#960)', () => {
  it('Dado os vocabulários, Então têm os códigos do modelo da clínica', () => {
    expect(STOMA_SURGERY_URGENCIES).toEqual(['elective', 'urgent']);
    expect(STOMA_PERMANENCES).toEqual(['temporary', 'permanent']);
    expect(STOMA_CONSTRUCTIONS).toEqual(['loop', 'end', 'double_barrel']);
    expect(STOMA_QUADRANTS).toEqual([
      'right_upper',
      'left_upper',
      'right_lower',
      'left_lower',
      'midline',
    ]);
  });

  it('Dado estomia com perfil completo, Quando criar, Então guarda cada campo', () => {
    const condition = ClinicalCondition.create({
      ...base,
      stomaType: 'gastrostomia',
      surgeryUrgency: 'urgent',
      preopMarking: false,
      permanence: 'permanent',
      construction: 'end',
      quadrant: 'left_upper',
    });
    expect(condition.stomaType).toBe('gastrostomia');
    expect(condition.surgeryUrgency).toBe('urgent');
    expect(condition.preopMarking).toBe(false);
    expect(condition.permanence).toBe('permanent');
    expect(condition.construction).toBe('end');
    expect(condition.quadrant).toBe('left_upper');
  });

  it('Dado transversostomia, Quando criar, Então aceita o tipo novo', () => {
    const condition = ClinicalCondition.create({
      ...base,
      stomaType: 'transversostomia',
    });
    expect(condition.stomaType).toBe('transversostomia');
  });

  it('Dado estomia sem perfil, Então todos os campos ficam nulos', () => {
    const condition = ClinicalCondition.create({
      ...base,
      stomaType: 'ileostomia',
    });
    expect(condition.surgeryUrgency).toBeNull();
    expect(condition.preopMarking).toBeNull();
    expect(condition.permanence).toBeNull();
    expect(condition.construction).toBeNull();
    expect(condition.quadrant).toBeNull();
  });

  it('Dado ferida com perfil de estomia, Então o perfil é descartado', () => {
    const condition = ClinicalCondition.create({
      ...base,
      kind: 'wound',
      surgeryUrgency: 'elective',
      preopMarking: true,
      permanence: 'temporary',
      construction: 'loop',
      quadrant: 'right_lower',
    });
    expect(condition.surgeryUrgency).toBeNull();
    expect(condition.preopMarking).toBeNull();
    expect(condition.permanence).toBeNull();
    expect(condition.construction).toBeNull();
    expect(condition.quadrant).toBeNull();
  });

  it('Dado estomia sem tipo, Então a mensagem lista os cinco tipos', () => {
    expect(() => ClinicalCondition.create(base)).toThrow(
      'Estomia exige o tipo (colostomia, ileostomia, urostomia, transversostomia ou gastrostomia)',
    );
  });

  it.each([
    ['surgeryUrgency', 'Caráter da cirurgia inválido: x'],
    ['permanence', 'Tempo de permanência inválido: x'],
    ['construction', 'Tipo de construção inválido: x'],
    ['quadrant', 'Quadrante inválido: x'],
  ])(
    'Dado %s fora da lista, Então recusa com a mensagem do campo',
    (field, message) => {
      expect(() => validateStomaProfile({ [field]: 'x' })).toThrow(
        ValidationError,
      );
      expect(() => validateStomaProfile({ [field]: 'x' })).toThrow(message);
    },
  );

  it('Dado perfil vazio ou nulo, Então a validação passa', () => {
    expect(() => validateStomaProfile({})).not.toThrow();
    expect(() =>
      validateStomaProfile({
        surgeryUrgency: null,
        permanence: null,
        construction: null,
        quadrant: null,
      }),
    ).not.toThrow();
  });

  it('Dado estomia com parte do perfil, Quando normalizar, Então o resto vira nulo', () => {
    expect(normalizeStomaProfile('stoma', { permanence: 'temporary' })).toEqual(
      {
        surgeryUrgency: null,
        preopMarking: null,
        permanence: 'temporary',
        construction: null,
        quadrant: null,
      },
    );
  });

  it('Dado estado restaurado, Então devolve o perfil gravado', () => {
    const condition = ClinicalCondition.restore({
      ...base,
      id: 'c1',
      status: 'active',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      stomaType: 'colostomia',
      preopMarking: true,
      quadrant: 'midline',
    });
    expect(condition.preopMarking).toBe(true);
    expect(condition.quadrant).toBe('midline');
    expect(condition.permanence).toBeNull();
  });
});
