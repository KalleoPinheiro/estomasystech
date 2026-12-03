import { describe, expect, it } from 'vitest';
import {
  ANAMNESIS_COMORBIDITIES,
  HEALING_DELAY_MEDICATIONS,
} from '@/domain/clinical/anamnesis-structured';
import {
  ANAMNESIS_COMORBIDITY_LABELS,
  HEALING_DELAY_MEDICATION_LABELS,
} from '@/lib/anamnesis-labels';

describe('Feature: Rótulos de anamnese estruturada', () => {
  it('cobre todas as comorbidades canônicas com rótulos em português', () => {
    expect(Object.keys(ANAMNESIS_COMORBIDITY_LABELS).sort()).toEqual(
      [...ANAMNESIS_COMORBIDITIES].sort(),
    );
    expect(ANAMNESIS_COMORBIDITY_LABELS).toEqual({
      dm: 'Diabetes mellitus (DM)',
      has: 'Hipertensão arterial sistêmica (HAS)',
      dap: 'Doença arterial periférica (DAP)',
      ivc: 'Insuficiência venosa crônica (IVC)',
      neuropathy: 'Neuropatia',
      renal: 'Doença renal',
      hepatic: 'Doença hepática',
      immunosuppression: 'Imunossupressão',
      cancer: 'Câncer',
    });
  });

  it('cobre todos os medicamentos que atrasam a cicatrização com rótulos em português', () => {
    expect(Object.keys(HEALING_DELAY_MEDICATION_LABELS).sort()).toEqual(
      [...HEALING_DELAY_MEDICATIONS].sort(),
    );
    expect(HEALING_DELAY_MEDICATION_LABELS).toEqual({
      corticosteroid: 'Corticoide',
      anticoagulant: 'Anticoagulante',
      immunosuppressant: 'Imunossupressor',
    });
  });
});
