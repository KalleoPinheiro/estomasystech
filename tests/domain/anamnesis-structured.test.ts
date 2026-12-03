import { describe, expect, it } from 'vitest';
import { Anamnesis } from '@/domain/clinical/anamnesis';
import {
  ANAMNESIS_COMORBIDITIES,
  HEALING_DELAY_MEDICATIONS,
  MAX_CANCER_TREATMENT_LENGTH,
  normalizeAnamnesisStructured,
  parseAnamnesisStructured,
  serializeAnamnesisStructured,
} from '@/domain/clinical/anamnesis-structured';
import { ValidationError } from '@/domain/shared/errors';

describe('Feature: Anamnese estruturada (domínio)', () => {
  describe('normalizeAnamnesisStructured', () => {
    it('retorna null para entrada nula, indefinida ou sem seleções', () => {
      expect(normalizeAnamnesisStructured(null)).toBeNull();
      expect(normalizeAnamnesisStructured(undefined)).toBeNull();
      expect(normalizeAnamnesisStructured({})).toBeNull();
      expect(
        normalizeAnamnesisStructured({
          comorbidities: [],
          healingDelayMedications: [],
          renalDialysis: true,
          cancerTreatment: 'Quimioterapia',
        }),
      ).toBeNull();
    });

    it('deduplica e ordena comorbidades e medicamentos na ordem canônica', () => {
      const normalized = normalizeAnamnesisStructured({
        comorbidities: ['cancer', 'dm', 'cancer', 'has', 'dm'],
        healingDelayMedications: [
          'immunosuppressant',
          'corticosteroid',
          'immunosuppressant',
        ],
      });

      expect(normalized).toEqual({
        comorbidities: ['dm', 'has', 'cancer'],
        healingDelayMedications: ['corticosteroid', 'immunosuppressant'],
      });
    });

    it('aceita apenas medicamentos preenchidos sem comorbidades', () => {
      const normalized = normalizeAnamnesisStructured({
        healingDelayMedications: ['anticoagulant'],
      });

      expect(normalized).toEqual({
        comorbidities: [],
        healingDelayMedications: ['anticoagulant'],
      });
    });

    it('aceita apenas comorbidades preenchidas sem medicamentos', () => {
      const normalized = normalizeAnamnesisStructured({
        comorbidities: ['ivc'],
      });

      expect(normalized).toEqual({
        comorbidities: ['ivc'],
        healingDelayMedications: [],
      });
    });

    it('rejeita comorbidade ou medicação desconhecida com ValidationError', () => {
      expect(() =>
        normalizeAnamnesisStructured({ comorbidities: ['outra'] }),
      ).toThrow(ValidationError);

      expect(() =>
        normalizeAnamnesisStructured({
          healingDelayMedications: ['analgesico'],
        }),
      ).toThrow(ValidationError);
    });

    it('inclui renalDialysis apenas quando renal está marcada e renalDialysis === true', () => {
      expect(
        normalizeAnamnesisStructured({
          comorbidities: ['renal'],
          renalDialysis: true,
        }),
      ).toEqual({
        comorbidities: ['renal'],
        renalDialysis: true,
        healingDelayMedications: [],
      });

      expect(
        normalizeAnamnesisStructured({
          comorbidities: ['renal'],
          renalDialysis: false,
        }),
      ).toEqual({
        comorbidities: ['renal'],
        healingDelayMedications: [],
      });

      expect(
        normalizeAnamnesisStructured({
          comorbidities: ['dm'],
          renalDialysis: true,
        }),
      ).toEqual({
        comorbidities: ['dm'],
        healingDelayMedications: [],
      });
    });

    it('trima cancerTreatment, omite quando vazio ou sem cancer e valida limite de 200 caracteres', () => {
      const exact200 = 'a'.repeat(MAX_CANCER_TREATMENT_LENGTH);

      expect(
        normalizeAnamnesisStructured({
          comorbidities: ['cancer'],
          cancerTreatment: `  ${exact200}  `,
        }),
      ).toEqual({
        comorbidities: ['cancer'],
        cancerTreatment: exact200,
        healingDelayMedications: [],
      });

      expect(
        normalizeAnamnesisStructured({
          comorbidities: ['cancer'],
          cancerTreatment: '   ',
        }),
      ).toEqual({
        comorbidities: ['cancer'],
        healingDelayMedications: [],
      });

      expect(
        normalizeAnamnesisStructured({
          comorbidities: ['cancer'],
          cancerTreatment: null,
        }),
      ).toEqual({
        comorbidities: ['cancer'],
        healingDelayMedications: [],
      });

      expect(
        normalizeAnamnesisStructured({
          comorbidities: ['dm'],
          cancerTreatment: 'a'.repeat(MAX_CANCER_TREATMENT_LENGTH + 50),
        }),
      ).toEqual({
        comorbidities: ['dm'],
        healingDelayMedications: [],
      });

      expect(() =>
        normalizeAnamnesisStructured({
          comorbidities: ['cancer'],
          cancerTreatment: 'a'.repeat(MAX_CANCER_TREATMENT_LENGTH + 1),
        }),
      ).toThrow('Tratamento oncológico deve ter no máximo 200 caracteres');
    });

    it('aceita todas as comorbidades e medicamentos canônicos', () => {
      const normalized = normalizeAnamnesisStructured({
        comorbidities: [...ANAMNESIS_COMORBIDITIES].reverse(),
        healingDelayMedications: [...HEALING_DELAY_MEDICATIONS].reverse(),
        renalDialysis: true,
        cancerTreatment: 'Radioterapia',
      });

      expect(normalized).toEqual({
        comorbidities: [...ANAMNESIS_COMORBIDITIES],
        renalDialysis: true,
        cancerTreatment: 'Radioterapia',
        healingDelayMedications: [...HEALING_DELAY_MEDICATIONS],
      });
    });
  });

  describe('serializeAnamnesisStructured e parseAnamnesisStructured', () => {
    it('serializa null/undefined ou vazio como null e objeto válido como JSON normalizado', () => {
      expect(serializeAnamnesisStructured(null)).toBeNull();
      expect(serializeAnamnesisStructured(undefined)).toBeNull();
      expect(
        serializeAnamnesisStructured({
          comorbidities: [],
          healingDelayMedications: [],
        }),
      ).toBeNull();

      const json = serializeAnamnesisStructured({
        comorbidities: ['cancer', 'dm'],
        cancerTreatment: '  Quimio  ',
        healingDelayMedications: ['corticosteroid'],
      });

      expect(json).toBe(
        JSON.stringify({
          comorbidities: ['dm', 'cancer'],
          healingDelayMedications: ['corticosteroid'],
          cancerTreatment: 'Quimio',
        }),
      );
      expect(parseAnamnesisStructured(json)).toEqual({
        comorbidities: ['dm', 'cancer'],
        healingDelayMedications: ['corticosteroid'],
        cancerTreatment: 'Quimio',
      });
    });

    it('parse retorna null para null, undefined, vazio ou "null"', () => {
      expect(parseAnamnesisStructured(null)).toBeNull();
      expect(parseAnamnesisStructured(undefined)).toBeNull();
      expect(parseAnamnesisStructured('')).toBeNull();
      expect(parseAnamnesisStructured('   ')).toBeNull();
      expect(parseAnamnesisStructured('null')).toBeNull();
    });

    it('parse falha fechado para JSON inválido, tipo inesperado ou código inválido', () => {
      expect(() => parseAnamnesisStructured('{invalido')).toThrow(Error);
      expect(() => parseAnamnesisStructured('123')).toThrow(ValidationError);
      expect(() => parseAnamnesisStructured('[]')).toThrow(ValidationError);
      expect(() =>
        parseAnamnesisStructured(JSON.stringify({ comorbidities: ['x'] })),
      ).toThrow(ValidationError);
    });
  });

  describe('Entidade Anamnesis com structured', () => {
    it('create normaliza structured e define null quando ausente', () => {
      const empty = Anamnesis.create({ patientId: 'pac-1' });
      expect(empty.structured).toBeNull();

      const filled = Anamnesis.create({
        patientId: 'pac-1',
        structured: {
          comorbidities: ['renal', 'dm', 'renal'],
          renalDialysis: true,
          cancerTreatment: 'Ignorado',
          healingDelayMedications: ['corticosteroid'],
        },
      });

      expect(filled.structured).toEqual({
        comorbidities: ['dm', 'renal'],
        renalDialysis: true,
        healingDelayMedications: ['corticosteroid'],
      });
    });

    it('restore preserva structured ou usa null quando ausente', () => {
      const updatedAt = new Date('2026-04-01T10:00:00Z');
      const restoredWithNull = Anamnesis.restore({
        patientId: 'pac-1',
        comorbidities: '',
        allergies: '',
        medications: '',
        surgicalHistory: '',
        notes: '',
        updatedAt,
      });
      expect(restoredWithNull.structured).toBeNull();

      const structured = {
        comorbidities: ['has' as const],
        healingDelayMedications: ['anticoagulant' as const],
      };
      const restored = Anamnesis.restore({
        patientId: 'pac-1',
        comorbidities: '',
        allergies: '',
        medications: '',
        surgicalHistory: '',
        notes: '',
        structured,
        updatedAt,
      });
      expect(restored.structured).toEqual(structured);
    });

    it('update preserva structured quando omitido, atualiza quando informado e limpa quando null', () => {
      const initial = Anamnesis.create({
        patientId: 'pac-1',
        structured: {
          comorbidities: ['dm'],
          healingDelayMedications: ['corticosteroid'],
        },
      });

      const kept = initial.update({ notes: 'Observação' });
      expect(kept.notes).toBe('Observação');
      expect(kept.structured).toEqual({
        comorbidities: ['dm'],
        healingDelayMedications: ['corticosteroid'],
      });

      const replaced = kept.update({
        structured: {
          comorbidities: ['cancer'],
          cancerTreatment: 'Imunoterapia',
        },
      });
      expect(replaced.structured).toEqual({
        comorbidities: ['cancer'],
        cancerTreatment: 'Imunoterapia',
        healingDelayMedications: [],
      });

      const cleared = replaced.update({ structured: null });
      expect(cleared.structured).toBeNull();
    });
  });
});
