import { describe, expect, it } from 'vitest';
import { Anamnesis } from '@/domain/clinical/anamnesis';
import { toAnamnesisDto } from '@/lib/dto/anamnesis';
import { anamnesisSchema } from '@/lib/patient-record-schemas';

describe('Feature: DTO e schema de anamnese estruturada', () => {
  it('Dado anamnese com structured, Quando toAnamnesisDto, Então inclui structured', () => {
    const anamnesis = Anamnesis.create({
      patientId: 'pac-1',
      structured: {
        comorbidities: ['dm', 'renal'],
        renalDialysis: true,
        healingDelayMedications: ['corticosteroid'],
      },
    });

    expect(anamnesis.structured).toEqual({
      comorbidities: ['dm', 'renal'],
      renalDialysis: true,
      healingDelayMedications: ['corticosteroid'],
    });

    const dto = toAnamnesisDto(anamnesis);

    expect(dto.structured).toEqual({
      comorbidities: ['dm', 'renal'],
      renalDialysis: true,
      healingDelayMedications: ['corticosteroid'],
    });
  });

  it('Dado anamnese sem structured ou com structured null, Quando toAnamnesisDto, Então omite structured', () => {
    const withoutStructured = Anamnesis.create({ patientId: 'pac-1' });
    const withNullStructured = Anamnesis.create({
      patientId: 'pac-1',
      structured: null,
    });

    const dto1 = toAnamnesisDto(withoutStructured);
    const dto2 = toAnamnesisDto(withNullStructured);

    expect(Object.hasOwn(dto1, 'structured')).toBe(false);
    expect(Object.hasOwn(dto2, 'structured')).toBe(false);
  });

  it('Dado payload com structured válido, Quando anamnesisSchema.parse, Então valida structured', () => {
    const parsed = anamnesisSchema.parse({
      comorbidities: '',
      structured: {
        comorbidities: ['dm'],
        healingDelayMedications: [],
      },
    });

    expect(parsed.structured).toEqual({
      comorbidities: ['dm'],
      healingDelayMedications: [],
    });
  });

  it('Dado payload com structured null ou câncer com tratamento, Quando anamnesisSchema.parse, Então aceita', () => {
    const parsedWithNull = anamnesisSchema.parse({
      structured: null,
    });
    const parsedWithCancer = anamnesisSchema.parse({
      structured: {
        comorbidities: ['cancer', 'renal'],
        renalDialysis: false,
        cancerTreatment: 'Quimioterapia',
        healingDelayMedications: ['immunosuppressant'],
      },
    });

    expect(parsedWithNull.structured).toBeNull();
    expect(parsedWithCancer.structured).toEqual({
      comorbidities: ['cancer', 'renal'],
      renalDialysis: false,
      cancerTreatment: 'Quimioterapia',
      healingDelayMedications: ['immunosuppressant'],
    });
  });

  it('Dado código inválido ou tratamento acima de 200 caracteres, Quando anamnesisSchema.parse, Então rejeita', () => {
    expect(() =>
      anamnesisSchema.parse({
        structured: { comorbidities: ['invalido'] },
      }),
    ).toThrow();

    expect(() =>
      anamnesisSchema.parse({
        structured: { cancerTreatment: 'a'.repeat(201) },
      }),
    ).toThrow();
  });
});
