import { describe, expect, it } from 'vitest';
import {
  normalizeAnamnesisStructured,
  parseAnamnesisStructured,
  serializeAnamnesisStructured,
} from '@/domain/clinical/anamnesis-structured';
import {
  ABI_RANGES,
  CAPILLARY_REFILL_OPTIONS,
  COMPARED_TEMPERATURES,
  classifyAbi,
  EDEMA_GRADES,
  isAbiCompressionAlert,
  MAX_ABI,
  MIN_ABI,
  normalizeAnamnesisVascular,
  PULSE_ARTERIES,
  PULSE_STATUSES,
  SENSITIVITY_RESULTS,
} from '@/domain/clinical/anamnesis-vascular';
import { ValidationError } from '@/domain/shared/errors';

describe('Feature: Avaliação vascular e neuropática na anamnese estruturada (domínio)', () => {
  it('expõe constantes canônicas de avaliação vascular e ITB', () => {
    expect(PULSE_ARTERIES).toEqual([
      'femoral',
      'popliteal',
      'posterior_tibial',
      'dorsalis_pedis',
    ]);
    expect(PULSE_STATUSES).toEqual(['present', 'reduced', 'absent']);
    expect(COMPARED_TEMPERATURES).toEqual(['symmetric', 'cooler', 'warmer']);
    expect(CAPILLARY_REFILL_OPTIONS).toEqual(['normal_le_2s', 'delayed_gt_2s']);
    expect(EDEMA_GRADES).toEqual(['absent', '1+', '2+', '3+', '4+']);
    expect(SENSITIVITY_RESULTS).toEqual(['preserved', 'reduced', 'absent']);
    expect(MIN_ABI).toBe(0.1);
    expect(MAX_ABI).toBe(2.0);
    expect(ABI_RANGES).toEqual([
      'critical_ischemia',
      'severe_pad',
      'moderate_pad',
      'mild_pad',
      'normal',
      'calcified',
    ]);
  });

  describe('classifyAbi', () => {
    it('classifica todas as faixas e fronteiras canônicas de ITB', () => {
      expect(classifyAbi(0.1)).toBe('critical_ischemia');
      expect(classifyAbi(0.39)).toBe('critical_ischemia');
      expect(classifyAbi(0.4)).toBe('severe_pad');
      expect(classifyAbi(0.49)).toBe('severe_pad');
      expect(classifyAbi(0.5)).toBe('moderate_pad');
      expect(classifyAbi(0.79)).toBe('moderate_pad');
      expect(classifyAbi(0.8)).toBe('mild_pad');
      expect(classifyAbi(0.89)).toBe('mild_pad');
      expect(classifyAbi(0.9)).toBe('normal');
      expect(classifyAbi(1.3)).toBe('normal');
      expect(classifyAbi(1.31)).toBe('calcified');
      expect(classifyAbi(2.0)).toBe('calcified');
    });
  });

  describe('isAbiCompressionAlert', () => {
    it('retorna false para valores ausentes, não finitos ou dentro da faixa segura (>= 0,8 e <= 1,3)', () => {
      expect(isAbiCompressionAlert(null)).toBe(false);
      expect(isAbiCompressionAlert(undefined)).toBe(false);
      expect(isAbiCompressionAlert(Number.NaN)).toBe(false);
      expect(isAbiCompressionAlert(Number.POSITIVE_INFINITY)).toBe(false);
      expect(isAbiCompressionAlert(Number.NEGATIVE_INFINITY)).toBe(false);
      expect(isAbiCompressionAlert(0.8)).toBe(false);
      expect(isAbiCompressionAlert(0.9)).toBe(false);
      expect(isAbiCompressionAlert(1.3)).toBe(false);
    });

    it('retorna true para ITB < 0,8 ou > 1,3', () => {
      expect(isAbiCompressionAlert(0.79)).toBe(true);
      expect(isAbiCompressionAlert(0.4)).toBe(true);
      expect(isAbiCompressionAlert(1.31)).toBe(true);
    });
  });

  describe('normalizeAnamnesisVascular', () => {
    it('retorna undefined para entrada nula, indefinida, vazia ou com sub-objetos vazios/nulos', () => {
      expect(normalizeAnamnesisVascular(null)).toBeUndefined();
      expect(normalizeAnamnesisVascular(undefined)).toBeUndefined();
      expect(normalizeAnamnesisVascular({})).toBeUndefined();
      expect(
        normalizeAnamnesisVascular({
          pulses: null,
          comparedTemperature: null,
          capillaryRefill: null,
          abi: null,
          edema: null,
          sensitivity: null,
        }),
      ).toBeUndefined();
      expect(
        normalizeAnamnesisVascular({
          pulses: {
            femoral: null,
            popliteal: undefined,
            posterior_tibial: null,
            dorsalis_pedis: null,
          },
          sensitivity: {
            monofilament10g: null,
            tuningFork128Hz: undefined,
            thermal: null,
          },
        }),
      ).toBeUndefined();
    });

    it('mantém campos parciais válidos e remove propriedades nulas/indefinidas e sub-objetos vazios', () => {
      expect(
        normalizeAnamnesisVascular({
          pulses: {
            femoral: 'present',
            popliteal: null,
            dorsalis_pedis: 'absent',
          },
          comparedTemperature: 'cooler',
          capillaryRefill: null,
          abi: 0.75,
          edema: undefined,
          sensitivity: {
            monofilament10g: null,
            tuningFork128Hz: undefined,
          },
        }),
      ).toEqual({
        pulses: {
          femoral: 'present',
          dorsalis_pedis: 'absent',
        },
        comparedTemperature: 'cooler',
        abi: 0.75,
      });

      expect(
        normalizeAnamnesisVascular({
          pulses: {},
          capillaryRefill: 'delayed_gt_2s',
          abi: 0.1,
          edema: '2+',
          sensitivity: {
            monofilament10g: 'reduced',
            tuningFork128Hz: 'preserved',
            thermal: 'absent',
          },
        }),
      ).toEqual({
        capillaryRefill: 'delayed_gt_2s',
        abi: 0.1,
        edema: '2+',
        sensitivity: {
          monofilament10g: 'reduced',
          tuningFork128Hz: 'preserved',
          thermal: 'absent',
        },
      });

      expect(
        normalizeAnamnesisVascular({
          abi: 2.0,
          comparedTemperature: 'symmetric',
        }),
      ).toEqual({
        abi: 2.0,
        comparedTemperature: 'symmetric',
      });
    });

    it('rejeita códigos de enum desconhecidos com ValidationError', () => {
      expect(() =>
        normalizeAnamnesisVascular({
          pulses: { femoral: 'bounding' },
        }),
      ).toThrow(ValidationError);
      expect(() =>
        normalizeAnamnesisVascular({
          comparedTemperature: 'freezing',
        }),
      ).toThrow(ValidationError);
      expect(() =>
        normalizeAnamnesisVascular({
          capillaryRefill: 'instant',
        }),
      ).toThrow(ValidationError);
      expect(() =>
        normalizeAnamnesisVascular({
          edema: '5+',
        }),
      ).toThrow(ValidationError);
      expect(() =>
        normalizeAnamnesisVascular({
          sensitivity: { monofilament10g: 'hyper' },
        }),
      ).toThrow(ValidationError);
      expect(() =>
        normalizeAnamnesisVascular({
          sensitivity: { tuningFork128Hz: 'unknown' },
        }),
      ).toThrow(ValidationError);
      expect(() =>
        normalizeAnamnesisVascular({
          sensitivity: { thermal: 'invalid' },
        }),
      ).toThrow(ValidationError);
    });

    it('rejeita ITB fora da faixa [0,1, 2,0] ou não finito com ValidationError', () => {
      for (const badAbi of [
        0.09,
        2.01,
        -0.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ]) {
        expect(() => normalizeAnamnesisVascular({ abi: badAbi })).toThrow(
          ValidationError,
        );
        expect(() => normalizeAnamnesisVascular({ abi: badAbi })).toThrow(
          'ITB deve estar entre 0,1 e 2,0',
        );
      }
    });
  });

  describe('Integração com AnamnesisStructured', () => {
    it('preserva vascular quando comorbidades, medicações e nutrição estão vazias', () => {
      const normalized = normalizeAnamnesisStructured({
        comorbidities: [],
        healingDelayMedications: [],
        vascular: {
          pulses: {
            femoral: 'present',
            popliteal: 'reduced',
            posterior_tibial: 'absent',
            dorsalis_pedis: 'absent',
          },
          comparedTemperature: 'cooler',
          capillaryRefill: 'delayed_gt_2s',
          abi: 0.65,
          edema: '1+',
          sensitivity: {
            monofilament10g: 'reduced',
            tuningFork128Hz: 'absent',
            thermal: 'preserved',
          },
        },
      });

      expect(normalized).toEqual({
        comorbidities: [],
        healingDelayMedications: [],
        vascular: {
          pulses: {
            femoral: 'present',
            popliteal: 'reduced',
            posterior_tibial: 'absent',
            dorsalis_pedis: 'absent',
          },
          comparedTemperature: 'cooler',
          capillaryRefill: 'delayed_gt_2s',
          abi: 0.65,
          edema: '1+',
          sensitivity: {
            monofilament10g: 'reduced',
            tuningFork128Hz: 'absent',
            thermal: 'preserved',
          },
        },
      });

      const json = serializeAnamnesisStructured(normalized);
      expect(json).not.toBeNull();
      expect(parseAnamnesisStructured(json)).toEqual(normalized);
    });

    it('retorna null ao limpar vascular quando demais campos estão vazios e omite vascular quando nula com listas preenchidas', () => {
      expect(
        normalizeAnamnesisStructured({
          comorbidities: [],
          healingDelayMedications: [],
          nutrition: null,
          vascular: { pulses: {}, sensitivity: { thermal: null }, abi: null },
        }),
      ).toBeNull();

      expect(
        serializeAnamnesisStructured({
          comorbidities: [],
          healingDelayMedications: [],
          vascular: {},
        }),
      ).toBeNull();

      const withComorbidityOnly = normalizeAnamnesisStructured({
        comorbidities: ['dap'],
        vascular: null,
      });
      expect(withComorbidityOnly).toEqual({
        comorbidities: ['dap'],
        healingDelayMedications: [],
      });
      expect(Object.hasOwn(withComorbidityOnly ?? {}, 'vascular')).toBe(false);
    });

    it('rejeita vascular inválida ao fazer parse de JSON', () => {
      expect(() =>
        parseAnamnesisStructured(
          JSON.stringify({
            comorbidities: [],
            healingDelayMedications: [],
            vascular: { abi: 2.5 },
          }),
        ),
      ).toThrow(ValidationError);

      expect(() =>
        parseAnamnesisStructured(
          JSON.stringify({
            comorbidities: [],
            healingDelayMedications: [],
            vascular: { edema: 'invalid' },
          }),
        ),
      ).toThrow(ValidationError);
    });
  });
});
