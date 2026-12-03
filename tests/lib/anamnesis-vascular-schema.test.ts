import { describe, expect, it } from 'vitest';
import { Anamnesis } from '@/domain/clinical/anamnesis';
import {
  ABI_RANGES,
  CAPILLARY_REFILL_OPTIONS,
  COMPARED_TEMPERATURES,
  EDEMA_GRADES,
  MAX_ABI,
  MIN_ABI,
  PULSE_ARTERIES,
  PULSE_STATUSES,
  SENSITIVITY_RESULTS,
} from '@/domain/clinical/anamnesis-vascular';
import {
  ABI_RANGE_LABELS,
  CAPILLARY_REFILL_LABELS,
  COMPARED_TEMPERATURE_LABELS,
  EDEMA_GRADE_LABELS,
  PULSE_ARTERY_LABELS,
  PULSE_STATUS_LABELS,
  SENSITIVITY_RESULT_LABELS,
} from '@/lib/anamnesis-labels';
import { toAnamnesisDto } from '@/lib/dto/anamnesis';
import {
  anamnesisSchema,
  anamnesisVascularSchema,
} from '@/lib/patient-record-schemas';

describe('Feature: Schema, rótulos e DTO da avaliação vascular na anamnese', () => {
  it('cobre todos os 7 mapas de rótulos em português com chaves canônicas completas', () => {
    expect(Object.keys(PULSE_ARTERY_LABELS).sort()).toEqual(
      [...PULSE_ARTERIES].sort(),
    );
    expect(PULSE_ARTERY_LABELS).toEqual({
      femoral: 'Femoral',
      popliteal: 'Poplíteo',
      posterior_tibial: 'Tibial posterior',
      dorsalis_pedis: 'Pedioso',
    });

    expect(Object.keys(PULSE_STATUS_LABELS).sort()).toEqual(
      [...PULSE_STATUSES].sort(),
    );
    expect(PULSE_STATUS_LABELS).toEqual({
      present: 'Presente',
      reduced: 'Reduzido',
      absent: 'Impalpável',
    });

    expect(Object.keys(COMPARED_TEMPERATURE_LABELS).sort()).toEqual(
      [...COMPARED_TEMPERATURES].sort(),
    );
    expect(COMPARED_TEMPERATURE_LABELS).toEqual({
      symmetric: 'Simétrica',
      cooler: 'Mais fria',
      warmer: 'Mais quente',
    });

    expect(Object.keys(CAPILLARY_REFILL_LABELS).sort()).toEqual(
      [...CAPILLARY_REFILL_OPTIONS].sort(),
    );
    expect(CAPILLARY_REFILL_LABELS).toEqual({
      normal_le_2s: 'Normal (≤ 2 s)',
      delayed_gt_2s: 'Lento (> 2 s)',
    });

    expect(Object.keys(EDEMA_GRADE_LABELS).sort()).toEqual(
      [...EDEMA_GRADES].sort(),
    );
    expect(EDEMA_GRADE_LABELS).toEqual({
      absent: 'Ausente',
      '1+': '1+',
      '2+': '2+',
      '3+': '3+',
      '4+': '4+',
    });

    expect(Object.keys(SENSITIVITY_RESULT_LABELS).sort()).toEqual(
      [...SENSITIVITY_RESULTS].sort(),
    );
    expect(SENSITIVITY_RESULT_LABELS).toEqual({
      preserved: 'Preservada',
      reduced: 'Reduzida',
      absent: 'Ausente',
    });

    expect(Object.keys(ABI_RANGE_LABELS).sort()).toEqual(
      [...ABI_RANGES].sort(),
    );
    expect(ABI_RANGE_LABELS).toEqual({
      calcified: '> 1,3 — Artérias não compressíveis (avaliar especialista)',
      normal: '0,9 a 1,3 — Normal (compressão alta liberada)',
      mild_pad: '0,8 a 0,89 — Doença arterial leve (compressão com cautela)',
      moderate_pad:
        '0,5 a 0,79 — Doença arterial moderada (evitar compressão alta)',
      severe_pad:
        '0,4 a 0,49 — Doença arterial grave (compressão contraindicada)',
      critical_ischemia:
        '< 0,4 — Isquemia crítica (encaminhar avaliação vascular)',
    });
  });

  it('valida valores válidos, limites de ITB e campos nullish em anamnesisVascularSchema', () => {
    const full = {
      pulses: {
        femoral: 'present',
        popliteal: 'reduced',
        posterior_tibial: 'absent',
        dorsalis_pedis: 'absent',
      },
      comparedTemperature: 'cooler',
      capillaryRefill: 'delayed_gt_2s',
      abi: MIN_ABI,
      edema: '3+',
      sensitivity: {
        monofilament10g: 'reduced',
        tuningFork128Hz: 'absent',
        thermal: 'preserved',
      },
    } as const;

    expect(anamnesisVascularSchema.parse(full)).toEqual(full);
    expect(anamnesisVascularSchema.parse({ abi: MAX_ABI })).toEqual({
      abi: MAX_ABI,
    });
    expect(anamnesisVascularSchema.parse({})).toEqual({});
    expect(
      anamnesisVascularSchema.parse({
        pulses: { femoral: null, popliteal: undefined },
        comparedTemperature: null,
        capillaryRefill: undefined,
        abi: null,
        edema: null,
        sensitivity: { monofilament10g: null, thermal: undefined },
      }),
    ).toEqual({
      pulses: { femoral: null },
      comparedTemperature: null,
      abi: null,
      edema: null,
      sensitivity: { monofilament10g: null },
    });
    expect(
      anamnesisVascularSchema.parse({ pulses: null, sensitivity: null }),
    ).toEqual({ pulses: null, sensitivity: null });
  });

  it('rejeita enums inválidos e ITB fora da faixa [0,1, 2,0] em anamnesisVascularSchema e anamnesisSchema', () => {
    expect(() =>
      anamnesisVascularSchema.parse({ pulses: { femoral: 'invalid' } }),
    ).toThrow();
    expect(() =>
      anamnesisVascularSchema.parse({ comparedTemperature: 'cold' }),
    ).toThrow();
    expect(() =>
      anamnesisVascularSchema.parse({ capillaryRefill: 'slow' }),
    ).toThrow();
    expect(() => anamnesisVascularSchema.parse({ edema: '5+' })).toThrow();
    expect(() =>
      anamnesisVascularSchema.parse({
        sensitivity: { monofilament10g: 'normal' },
      }),
    ).toThrow();
    expect(() =>
      anamnesisVascularSchema.parse({
        sensitivity: { tuningFork128Hz: 'normal' },
      }),
    ).toThrow();
    expect(() =>
      anamnesisVascularSchema.parse({ sensitivity: { thermal: 'normal' } }),
    ).toThrow();
    expect(() =>
      anamnesisVascularSchema.parse({ abi: MIN_ABI - 0.01 }),
    ).toThrow();
    expect(() =>
      anamnesisVascularSchema.parse({ abi: MAX_ABI + 0.01 }),
    ).toThrow();

    expect(() =>
      anamnesisSchema.parse({
        structured: { vascular: { abi: 2.5 } },
      }),
    ).toThrow();
  });

  it('aceita vascular em anamnesisSchema.parse, incluindo nullish', () => {
    const parsed = anamnesisSchema.parse({
      structured: {
        vascular: {
          pulses: { dorsalis_pedis: 'reduced' },
          abi: 0.85,
        },
      },
    });
    expect(parsed.structured).toEqual({
      vascular: {
        pulses: { dorsalis_pedis: 'reduced' },
        abi: 0.85,
      },
    });

    const parsedNullVascular = anamnesisSchema.parse({
      structured: { vascular: null },
    });
    expect(parsedNullVascular.structured).toEqual({ vascular: null });
  });

  it('mapeia toAnamnesisDto com vascular isolada, combinada e omite structured quando null', () => {
    const vascularOnly = Anamnesis.create({
      patientId: 'pac-1',
      structured: {
        vascular: {
          pulses: { femoral: 'present' },
          comparedTemperature: 'symmetric',
          abi: 1.05,
        },
      },
    });
    expect(toAnamnesisDto(vascularOnly).structured).toEqual({
      comorbidities: [],
      healingDelayMedications: [],
      vascular: {
        pulses: { femoral: 'present' },
        comparedTemperature: 'symmetric',
        abi: 1.05,
      },
    });

    const combined = Anamnesis.create({
      patientId: 'pac-1',
      structured: {
        comorbidities: ['dap'],
        healingDelayMedications: ['corticosteroid'],
        nutrition: { weightKg: 68 },
        vascular: {
          capillaryRefill: 'delayed_gt_2s',
          abi: 0.65,
          edema: '2+',
          sensitivity: { monofilament10g: 'reduced' },
        },
      },
    });
    expect(toAnamnesisDto(combined).structured).toEqual({
      comorbidities: ['dap'],
      healingDelayMedications: ['corticosteroid'],
      nutrition: { weightKg: 68 },
      vascular: {
        capillaryRefill: 'delayed_gt_2s',
        abi: 0.65,
        edema: '2+',
        sensitivity: { monofilament10g: 'reduced' },
      },
    });

    const cleared = Anamnesis.create({
      patientId: 'pac-1',
      structured: {
        comorbidities: [],
        healingDelayMedications: [],
        vascular: {},
      },
    });
    expect(Object.hasOwn(toAnamnesisDto(cleared), 'structured')).toBe(false);
    expect(
      Object.hasOwn(
        toAnamnesisDto(
          Anamnesis.create({ patientId: 'pac-1', structured: null }),
        ),
        'structured',
      ),
    ).toBe(false);
  });
});
