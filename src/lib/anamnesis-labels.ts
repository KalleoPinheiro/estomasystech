import type { BmiCategory } from '@/domain/clinical/anamnesis-nutrition';
import type {
  AnamnesisComorbidity,
  HealingDelayMedication,
} from '@/domain/clinical/anamnesis-structured';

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
