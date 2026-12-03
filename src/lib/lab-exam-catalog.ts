import type { LabExamCode } from '@/domain/clinical/lab-exam';

export interface LabExamCatalogEntry {
  label: string;
  defaultReference: string;
}

export const LAB_EXAM_CATALOG: Record<LabExamCode, LabExamCatalogEntry> = {
  hemograma: {
    label: 'Hemograma',
    defaultReference: 'Hb ≥ 12 g/dL; Leucócitos 4.000–10.000/mm³',
  },
  pcr: {
    label: 'PCR (Proteína C Reativa)',
    defaultReference: '< 5 mg/L',
  },
  vhs: {
    label: 'VHS',
    defaultReference: '< 20 mm/h',
  },
  hba1c: {
    label: 'HbA1c (Hemoglobina glicada)',
    defaultReference: '< 5,7% (meta DM < 7%)',
  },
  albumina: {
    label: 'Albumina sérica',
    defaultReference: '3,5 a 5,0 g/dL',
  },
  ferritina: {
    label: 'Ferritina',
    defaultReference: '30 a 300 ng/mL',
  },
  zinco: {
    label: 'Zinco sérico',
    defaultReference: '70 a 120 µg/dL',
  },
  vitamina_d: {
    label: 'Vitamina D (25-OH)',
    defaultReference: '≥ 30 ng/mL',
  },
  vitamina_b12: {
    label: 'Vitamina B12',
    defaultReference: '200 a 900 pg/mL',
  },
  glicemia: {
    label: 'Glicemia de jejum',
    defaultReference: '70 a 99 mg/dL',
  },
  creatinina: {
    label: 'Creatinina sérica',
    defaultReference: '0,6 a 1,2 mg/dL',
  },
  outro: {
    label: 'Outro exame',
    defaultReference: '',
  },
};

export function labExamLabel(
  examCode: LabExamCode,
  customName: string | null,
): string {
  if (examCode === 'outro') {
    return customName?.trim() || LAB_EXAM_CATALOG.outro.label;
  }
  return LAB_EXAM_CATALOG[examCode].label;
}
