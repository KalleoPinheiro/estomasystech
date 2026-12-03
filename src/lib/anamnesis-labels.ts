import type { BmiCategory } from '@/domain/clinical/anamnesis-nutrition';
import type {
  AnamnesisComorbidity,
  HealingDelayMedication,
} from '@/domain/clinical/anamnesis-structured';
import type {
  AbiRange,
  CapillaryRefill,
  ComparedTemperature,
  EdemaGrade,
  PulseArtery,
  PulseStatus,
  SensitivityResult,
} from '@/domain/clinical/anamnesis-vascular';

export const ANAMNESIS_COMORBIDITY_LABELS: Record<
  AnamnesisComorbidity,
  string
> = {
  dm: 'Diabetes mellitus (DM)',
  has: 'Hipertensão arterial sistêmica (HAS)',
  dap: 'Doença arterial periférica (DAP)',
  ivc: 'Insuficiência venosa crônica (IVC)',
  neuropathy: 'Neuropatia',
  renal: 'Doença renal',
  hepatic: 'Doença hepática',
  immunosuppression: 'Imunossupressão',
  cancer: 'Câncer',
};

export const HEALING_DELAY_MEDICATION_LABELS: Record<
  HealingDelayMedication,
  string
> = {
  corticosteroid: 'Corticoide',
  anticoagulant: 'Anticoagulante',
  immunosuppressant: 'Imunossupressor',
};

export const BMI_CATEGORY_LABELS: Record<BmiCategory, string> = {
  underweight: 'Abaixo do peso',
  normal: 'Peso adequado',
  overweight: 'Sobrepeso',
  obesity: 'Obesidade',
};

export const PULSE_ARTERY_LABELS: Record<PulseArtery, string> = {
  femoral: 'Femoral',
  popliteal: 'Poplíteo',
  posterior_tibial: 'Tibial posterior',
  dorsalis_pedis: 'Pedioso',
};

export const PULSE_STATUS_LABELS: Record<PulseStatus, string> = {
  present: 'Presente',
  reduced: 'Reduzido',
  absent: 'Impalpável',
};

export const COMPARED_TEMPERATURE_LABELS: Record<ComparedTemperature, string> =
  {
    symmetric: 'Simétrica',
    cooler: 'Mais fria',
    warmer: 'Mais quente',
  };

export const CAPILLARY_REFILL_LABELS: Record<CapillaryRefill, string> = {
  normal_le_2s: 'Normal (≤ 2 s)',
  delayed_gt_2s: 'Lento (> 2 s)',
};

export const EDEMA_GRADE_LABELS: Record<EdemaGrade, string> = {
  absent: 'Ausente',
  '1+': '1+',
  '2+': '2+',
  '3+': '3+',
  '4+': '4+',
};

export const SENSITIVITY_RESULT_LABELS: Record<SensitivityResult, string> = {
  preserved: 'Preservada',
  reduced: 'Reduzida',
  absent: 'Ausente',
};

export const ABI_RANGE_LABELS: Record<AbiRange, string> = {
  calcified: '> 1,3 — Artérias não compressíveis (avaliar especialista)',
  normal: '0,9 a 1,3 — Normal (compressão alta liberada)',
  mild_pad: '0,8 a 0,89 — Doença arterial leve (compressão com cautela)',
  moderate_pad:
    '0,5 a 0,79 — Doença arterial moderada (evitar compressão alta)',
  severe_pad: '0,4 a 0,49 — Doença arterial grave (compressão contraindicada)',
  critical_ischemia: '< 0,4 — Isquemia crítica (encaminhar avaliação vascular)',
};
