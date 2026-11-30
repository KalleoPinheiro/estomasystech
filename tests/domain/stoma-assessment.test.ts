import { describe, expect, it } from 'vitest';
import { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import {
  applicableStomaFields,
  GASTROSTOMY_FIELDS,
  HIGH_OUTPUT_ML,
  isHighOutput,
  normalizeStomaAssessment,
  STOMA_ASSESSMENT_FIELDS,
  validateStomaAssessment,
} from '@/domain/clinical/stoma-assessment';
import { ValidationError } from '@/domain/shared/errors';

const full = {
  stomaMucosaColor: 'bright_red',
  stomaShape: 'round',
  stomaDiameterMm: 30,
  stomaHeight: 'protruding',
  stomaHeightMm: 15,
  stomaDrainageAngle: 'central',
  stomaEffluent: 'liquid',
  stomaOutputMl: 1200,
  appliancePieces: 'two_piece',
  applianceBag: 'drainable',
  appliancePlate: 'convex',
  applianceCut: 'cut_to_fit',
  applianceChangeDays: 3,
  stomaAdjuvants: 'powder,ring',
  stomaSelfCare: 'emptying',
  applianceSource: 'public_program',
  gastroCatheter: 'balloon_tube',
  gastroFrench: 20,
  gastroBalloonMl: 5,
  gastroBumperCm: 3,
  gastroRotationFree: true,
  gastroLastChange: '2026-11-01',
};

describe('Feature: avaliação de estomia (#960)', () => {
  it('Dado avaliação completa, Quando criar, Então guarda cada campo', () => {
    const assessment = ConditionAssessment.create({
      conditionId: 'c1',
      ...full,
    });
    expect(assessment.stoma).toEqual(full);
  });

  it('Dado avaliação sem campos de estomia, Então todos ficam nulos', () => {
    const assessment = ConditionAssessment.create({ conditionId: 'c1' });
    expect(Object.values(assessment.stoma).every((v) => v === null)).toBe(true);
    expect(Object.keys(assessment.stoma)).toHaveLength(
      STOMA_ASSESSMENT_FIELDS.length,
    );
  });

  it('Dado lista vazia ou em branco, Quando normalizar, Então vira nulo', () => {
    const normalized = normalizeStomaAssessment({
      stomaAdjuvants: '  ',
      stomaSelfCare: '',
      gastroRotationFree: false,
      stomaDiameterMm: 0,
    });
    expect(normalized.stomaAdjuvants).toBeNull();
    expect(normalized.stomaSelfCare).toBeNull();
    expect(normalized.gastroRotationFree).toBe(false);
    expect(normalized.stomaDiameterMm).toBe(0);
  });

  it.each([
    ['stomaMucosaColor', 'Cor da mucosa inválido: x'],
    ['stomaShape', 'Formato inválido: x'],
    ['stomaHeight', 'Altura inválido: x'],
    ['stomaDrainageAngle', 'Ângulo de drenagem inválido: x'],
    ['stomaEffluent', 'Efluente inválido: x'],
    ['appliancePieces', 'Peças do equipamento inválido: x'],
    ['applianceBag', 'Bolsa inválido: x'],
    ['appliancePlate', 'Placa inválido: x'],
    ['applianceCut', 'Recorte da placa inválido: x'],
    ['applianceSource', 'Origem do equipamento inválido: x'],
    ['gastroCatheter', 'Tipo de cateter inválido: x'],
  ])('Dado %s fora da lista, Então recusa', (field, message) => {
    expect(() => validateStomaAssessment({ [field]: 'x' })).toThrow(message);
  });

  it.each([
    ['stomaDiameterMm', -1, 'Diâmetro deve ser um inteiro de 0 a 200'],
    ['stomaDiameterMm', 201, 'Diâmetro deve ser um inteiro de 0 a 200'],
    ['stomaHeightMm', 1.5, 'Altura deve ser um inteiro de 0 a 200'],
    [
      'stomaOutputMl',
      20_001,
      'Débito em 24 h deve ser um inteiro de 0 a 20000',
    ],
    [
      'applianceChangeDays',
      0,
      'Frequência de troca deve ser um inteiro de 1 a 30',
    ],
    [
      'applianceChangeDays',
      31,
      'Frequência de troca deve ser um inteiro de 1 a 30',
    ],
    ['gastroFrench', 5, 'Calibre do cateter deve ser um inteiro de 6 a 40'],
    ['gastroFrench', 41, 'Calibre do cateter deve ser um inteiro de 6 a 40'],
    ['gastroBalloonMl', 31, 'Volume do balão deve ser um inteiro de 0 a 30'],
    ['gastroBumperCm', -1, 'Marca do anteparo deve ser um inteiro de 0 a 30'],
  ])('Dado %s = %s, Então recusa', (field, value, message) => {
    expect(() => validateStomaAssessment({ [field]: value })).toThrow(message);
  });

  it.each([
    ['stomaDiameterMm', 0],
    ['stomaDiameterMm', 200],
    ['stomaOutputMl', 20_000],
    ['applianceChangeDays', 1],
    ['applianceChangeDays', 30],
    ['gastroFrench', 6],
    ['gastroFrench', 40],
  ])('Dado %s no limite (%s), Então aceita', (field, value) => {
    expect(() => validateStomaAssessment({ [field]: value })).not.toThrow();
  });

  it('Dado adjuvante ou tarefa desconhecida, Então lista os inválidos', () => {
    expect(() =>
      validateStomaAssessment({ stomaAdjuvants: 'powder,cola' }),
    ).toThrow('Adjuvantes inválidos: cola');
    expect(() => validateStomaAssessment({ stomaSelfCare: 'banho' })).toThrow(
      'Tarefas de autocuidado inválidos: banho',
    );
  });

  it.each(['2026-02-30', '01/11/2026', '2026-1-1'])(
    'Dado última troca %s, Então recusa',
    (value) => {
      expect(() =>
        validateStomaAssessment({ gastroLastChange: value }),
      ).toThrow('Data da última troca do cateter deve ser AAAA-MM-DD');
    },
  );

  it('Dado campos inválidos, Quando criar a avaliação, Então recusa com ValidationError', () => {
    expect(() =>
      ConditionAssessment.create({ conditionId: 'c1', stomaShape: 'quadrado' }),
    ).toThrow(ValidationError);
  });

  it('Dado débito, Então alto débito só acima de 1000 ml', () => {
    expect(HIGH_OUTPUT_ML).toBe(1000);
    expect(isHighOutput(1000)).toBe(false);
    expect(isHighOutput(1001)).toBe(true);
    expect(isHighOutput(null)).toBe(false);
    expect(isHighOutput(undefined)).toBe(false);
  });

  it('Dado ferida, Então tira todos os campos de estomia e mantém o resto', () => {
    const kept = applicableStomaFields('wound', null, {
      conditionId: 'c1',
      painScale: 3,
      ...full,
    });
    expect(kept).toEqual({ conditionId: 'c1', painScale: 3 });
  });

  it('Dado colostomia, Então tira só os campos do cateter', () => {
    const kept = applicableStomaFields('stoma', 'colostomia', full);
    for (const field of GASTROSTOMY_FIELDS) {
      expect(kept).not.toHaveProperty(field);
    }
    expect(kept.stomaOutputMl).toBe(1200);
  });

  it('Dado gastrostomia, Então mantém tudo sem alterar a entrada', () => {
    const input = { ...full };
    expect(applicableStomaFields('stoma', 'gastrostomia', input)).toEqual(full);
    expect(input).toEqual(full);
  });
});
