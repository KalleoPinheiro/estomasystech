import { describe, expect, it } from 'vitest';
import { CarePlanDiagnosis } from '@/domain/clinical/care-plan-diagnosis';
import { ValidationError } from '@/domain/shared/errors';
import { parseClinicDiagnosisCsv } from '@/domain/taxonomy/clinic-diagnosis-csv';
import { ClinicNursingDiagnosis } from '@/domain/taxonomy/clinic-nursing-diagnosis';
import {
  FAMILY_CARE_MAX,
  normalizeFamilyCare,
} from '@/domain/taxonomy/family-care';

describe('Feature: cuidados para paciente e família (PRO-RN-55)', () => {
  it('Dado texto com espaços nas pontas, Quando normalizar, Então apara e mantém as quebras de linha', () => {
    expect(normalizeFamilyCare('  Lave as mãos.\nSeque bem.  ')).toBe(
      'Lave as mãos.\nSeque bem.',
    );
  });

  it('Dado nada, nulo ou só espaços, Quando normalizar, Então fica sem texto', () => {
    expect(normalizeFamilyCare(undefined)).toBeNull();
    expect(normalizeFamilyCare(null)).toBeNull();
    expect(normalizeFamilyCare('   ')).toBeNull();
  });

  it('Dado texto no limite, Quando normalizar, Então aceita; um caractere a mais recusa', () => {
    const limit = 'x'.repeat(FAMILY_CARE_MAX);
    expect(normalizeFamilyCare(limit)).toBe(limit);
    expect(() => normalizeFamilyCare(`${limit}x`)).toThrow(ValidationError);
    expect(() => normalizeFamilyCare(`${limit}x`)).toThrow(
      `Cuidados para paciente e família devem ter no máximo ${FAMILY_CARE_MAX} caracteres`,
    );
  });

  it('Dado item do catálogo, Quando trocar os cuidados, Então devolve um item novo e o original não muda', () => {
    const original = ClinicNursingDiagnosis.create({
      clinicId: 'clinic-a',
      label: 'Dor aguda',
    });
    expect(original.familyCare).toBeNull();

    const updated = original.withFamilyCare(' Repouse após a troca ');

    expect(updated.familyCare).toBe('Repouse após a troca');
    expect(updated.id).toBe(original.id);
    expect(original.familyCare).toBeNull();
    expect(updated.withFamilyCare('').familyCare).toBeNull();
  });

  it('Dado item restaurado sem o campo, Quando ler os cuidados, Então fica sem texto', () => {
    const restored = ClinicNursingDiagnosis.restore({
      id: 'd1',
      clinicId: 'clinic-a',
      code: null,
      label: 'Dor aguda',
      domain: null,
      class: null,
      edition: null,
      definition: null,
      active: true,
      createdAt: new Date('2026-11-30T12:00:00Z'),
    });
    expect(restored.familyCare).toBeNull();
  });

  it('Dado diagnóstico do plano com cuidados, Quando criar, Então guarda o texto aparado', () => {
    const diagnosis = CarePlanDiagnosis.create({
      carePlanId: 'plan-1',
      diagnosisCode: '00046',
      type: 'real',
      relatedFactors: 'Umidade',
      definingCharacteristics: 'Ruptura da epiderme',
      familyCare: '  Troque a fralda logo que molhar  ',
    });
    expect(diagnosis.familyCare).toBe('Troque a fralda logo que molhar');
  });

  it('Dado diagnóstico restaurado sem o campo, Quando ler os cuidados, Então fica sem texto', () => {
    const restored = CarePlanDiagnosis.restore({
      id: 'dx1',
      carePlanId: 'plan-1',
      diagnosisCode: '00046',
      type: 'real',
      relatedFactors: 'Umidade',
      definingCharacteristics: 'Ruptura da epiderme',
      createdAt: new Date('2026-11-30T12:00:00Z'),
    });
    expect(restored.familyCare).toBeNull();
  });

  it('Dado CSV com as variações do nome da coluna, Quando ler, Então todas viram cuidados', () => {
    for (const header of ['Cuidados', 'cuidados_familia', 'Cuidados família']) {
      const [row] = parseClinicDiagnosisCsv(
        `titulo;${header}\nDor aguda;Use gelo por 15 minutos\n`,
      );
      expect(row?.familyCare).toBe('Use gelo por 15 minutos');
    }
  });

  it('Dado CSV sem a coluna cuidados, Quando ler, Então a linha não traz o campo', () => {
    const [row] = parseClinicDiagnosisCsv('titulo\nDor aguda\n');
    expect(row).not.toHaveProperty('familyCare');
  });
});
