import { z } from 'zod';
import {
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MAX_WEIGHT_LOSS_PERCENT,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
  MIN_WEIGHT_LOSS_PERCENT,
} from '@/domain/clinical/anamnesis-nutrition';
import {
  ANAMNESIS_COMORBIDITIES,
  HEALING_DELAY_MEDICATIONS,
} from '@/domain/clinical/anamnesis-structured';
import {
  CAPILLARY_REFILL_OPTIONS,
  COMPARED_TEMPERATURES,
  EDEMA_GRADES,
  MAX_ABI,
  MIN_ABI,
  PULSE_STATUSES,
  SENSITIVITY_RESULTS,
} from '@/domain/clinical/anamnesis-vascular';
import { CARE_PLAN_DIAGNOSIS_TYPES } from '@/domain/clinical/care-plan-diagnosis';
import {
  CARE_PLAN_GOAL_KINDS,
  CARE_PLAN_GOAL_LEVELS,
} from '@/domain/clinical/care-plan-goal';
import { INTERVENTION_PRIORITIES } from '@/domain/clinical/care-plan-intervention';
import {
  CONDITION_KINDS,
  STOMA_TYPES,
} from '@/domain/clinical/clinical-condition';
import { EXUDATE_LEVELS } from '@/domain/clinical/condition-assessment';
import {
  DRESSING_ITEM_ROLES,
  DRESSING_ITEMS_MAX,
  DRESSING_TEXT_MAX,
  PAIN_MAX,
  PAIN_MIN,
} from '@/domain/clinical/dressing-record';
import {
  LAB_EXAM_CODES,
  MAX_LAB_EXAM_NOTES_LENGTH,
  MAX_LAB_EXAM_TEXT_LENGTH,
} from '@/domain/clinical/lab-exam';
import {
  STOMA_CONSTRUCTIONS,
  STOMA_PERMANENCES,
  STOMA_QUADRANTS,
  STOMA_SURGERY_URGENCIES,
} from '@/domain/clinical/stoma-profile';
import {
  WOUND_CHRONICITIES,
  WOUND_ETIOLOGIES,
} from '@/domain/clinical/wound-profile';
import {
  EXUDATE_TYPES,
  INFECTION_LEVELS,
  WOUND_EDGES,
} from '@/domain/clinical/wound-time';

/**
 * Entradas das gravações da ficha do paciente (#552, ADR-080): um só `zod` por
 * gravação, usado pela rota `/api` e pela Server Action — a entrada do cliente
 * nunca é confiável e as duas portas validam igual.
 */

export const updatePatientSchema = z.object({
  fullName: z.string().min(1).max(200).optional(),
  email: z.string().max(200).nullish(),
  phone: z.string().min(1).max(50).optional(),
  // Ausente mantém; vazio ou null remove.
  cpf: z.string().max(20).nullish(),
  birthDate: z.union([z.iso.date(), z.iso.datetime()]).nullish(),
  notes: z.string().max(5000).nullish(),
  referredByPartnerId: z.string().max(100).nullish(),
  guardianId: z.string().max(100).nullish(),
});

export const setActiveSchema = z.object({
  active: z.boolean(),
});

export const anamnesisNutritionSchema = z.object({
  weightKg: z.number().min(MIN_WEIGHT_KG).max(MAX_WEIGHT_KG).nullish(),
  heightCm: z.number().min(MIN_HEIGHT_CM).max(MAX_HEIGHT_CM).nullish(),
  weightLossPercent3m: z
    .number()
    .min(MIN_WEIGHT_LOSS_PERCENT)
    .max(MAX_WEIGHT_LOSS_PERCENT)
    .nullish(),
});

export const anamnesisVascularSchema = z.object({
  pulses: z
    .object({
      femoral: z.enum(PULSE_STATUSES).nullish(),
      popliteal: z.enum(PULSE_STATUSES).nullish(),
      posterior_tibial: z.enum(PULSE_STATUSES).nullish(),
      dorsalis_pedis: z.enum(PULSE_STATUSES).nullish(),
    })
    .nullish(),
  comparedTemperature: z.enum(COMPARED_TEMPERATURES).nullish(),
  capillaryRefill: z.enum(CAPILLARY_REFILL_OPTIONS).nullish(),
  abi: z.number().min(MIN_ABI).max(MAX_ABI).nullish(),
  edema: z.enum(EDEMA_GRADES).nullish(),
  sensitivity: z
    .object({
      monofilament10g: z.enum(SENSITIVITY_RESULTS).nullish(),
      tuningFork128Hz: z.enum(SENSITIVITY_RESULTS).nullish(),
      thermal: z.enum(SENSITIVITY_RESULTS).nullish(),
    })
    .nullish(),
});

export const anamnesisStructuredSchema = z.object({
  comorbidities: z.array(z.enum(ANAMNESIS_COMORBIDITIES)).max(20).optional(),
  renalDialysis: z.boolean().optional(),
  cancerTreatment: z.string().max(200).nullish(),
  healingDelayMedications: z
    .array(z.enum(HEALING_DELAY_MEDICATIONS))
    .max(10)
    .optional(),
  nutrition: anamnesisNutritionSchema.nullish(),
  vascular: anamnesisVascularSchema.nullish(),
});

export const anamnesisSchema = z.object({
  comorbidities: z.string().max(5000).optional(),
  allergies: z.string().max(5000).optional(),
  medications: z.string().max(5000).optional(),
  surgicalHistory: z.string().max(5000).optional(),
  notes: z.string().max(5000).optional(),
  structured: anamnesisStructuredSchema.nullish(),
});

export const evolutionSchema = z.object({
  appointmentId: z.string().nullish(),
  subjective: z.string().max(5000).default(''),
  objective: z.string().max(5000).default(''),
  assessment: z.string().max(5000).default(''),
  plan: z.string().max(5000).default(''),
});

export const conditionSchema = z.object({
  kind: z.enum(CONDITION_KINDS),
  title: z.string().min(1).max(200),
  stomaType: z.enum(STOMA_TYPES).nullish(),
  startedAt: z.iso.datetime().nullish(),
  notes: z.string().max(5000).nullish(),
  // Perfil da ferida (#959): ignorado em estomia pelo domínio.
  etiology: z.enum(WOUND_ETIOLOGIES).nullish(),
  chronicity: z.enum(WOUND_CHRONICITIES).nullish(),
  recurrent: z.boolean().nullish(),
  // Perfil da estomia (#960): ignorado em ferida pelo domínio.
  surgeryUrgency: z.enum(STOMA_SURGERY_URGENCIES).nullish(),
  preopMarking: z.boolean().nullish(),
  permanence: z.enum(STOMA_PERMANENCES).nullish(),
  construction: z.enum(STOMA_CONSTRUCTIONS).nullish(),
  quadrant: z.enum(STOMA_QUADRANTS).nullish(),
});

export const detArea = z.number().int().min(0).max(3).nullish();
export const detSeverity = z.number().int().min(0).max(2).nullish();

export const tissuePct = z.number().int().min(0).max(100).nullish();

export const assessmentSchema = z.object({
  lengthMm: z.number().int().min(0).max(10_000).nullish(),
  widthMm: z.number().int().min(0).max(10_000).nullish(),
  depthMm: z.number().int().min(0).max(10_000).nullish(),
  tissueType: z.string().max(200).nullish(),
  exudate: z.enum(EXUDATE_LEVELS).nullish(),
  painScale: z.number().int().min(0).max(10).nullish(),
  skinCondition: z.string().max(1000).nullish(),
  complications: z.string().max(1000).nullish(),
  complicationCodes: z.string().max(500).nullish(),
  detDiscolorationArea: detArea,
  detDiscolorationSeverity: detSeverity,
  detErosionArea: detArea,
  detErosionSeverity: detSeverity,
  detOvergrowthArea: detArea,
  detOvergrowthSeverity: detSeverity,
  infectionLevel: z.enum(INFECTION_LEVELS).nullish(),
  infectionSigns: z.string().max(500).nullish(),
  woundEdges: z.enum(WOUND_EDGES).nullish(),
  exudateType: z.enum(EXUDATE_TYPES).nullish(),
  granulationPct: tissuePct,
  epithelialPct: tissuePct,
  sloughPct: tissuePct,
  necroticPct: tissuePct,
  // Modelo da clínica (#959): o domínio confere os códigos e a classificação contra a etiologia.
  woundClassification: z.string().max(40).nullish(),
  tunnelDepthMm: z.number().int().min(0).max(10_000).nullish(),
  tunnelClock: z.number().int().min(1).max(12).nullish(),
  periwoundSkin: z.string().max(500).nullish(),
  painAtDressing: z.number().int().min(0).max(10).nullish(),
  biofilmSigns: z.string().max(500).nullish(),
  // Avaliação de estomia (#960): o domínio confere os códigos, as faixas e a data.
  stomaMucosaColor: z.string().max(40).nullish(),
  stomaShape: z.string().max(40).nullish(),
  stomaDiameterMm: z.number().int().nullish(),
  stomaHeight: z.string().max(40).nullish(),
  stomaHeightMm: z.number().int().nullish(),
  stomaDrainageAngle: z.string().max(40).nullish(),
  stomaEffluent: z.string().max(40).nullish(),
  stomaOutputMl: z.number().int().nullish(),
  appliancePieces: z.string().max(40).nullish(),
  applianceBag: z.string().max(40).nullish(),
  appliancePlate: z.string().max(40).nullish(),
  applianceCut: z.string().max(40).nullish(),
  applianceChangeDays: z.number().int().nullish(),
  stomaAdjuvants: z.string().max(500).nullish(),
  stomaSelfCare: z.string().max(500).nullish(),
  applianceSource: z.string().max(40).nullish(),
  gastroCatheter: z.string().max(40).nullish(),
  gastroFrench: z.number().int().nullish(),
  gastroBalloonMl: z.number().int().nullish(),
  gastroBumperCm: z.number().int().nullish(),
  gastroRotationFree: z.boolean().nullish(),
  gastroLastChange: z.string().max(10).nullish(),
  // Escalas Braden e RESVECH 2.0 (#962): o domínio confere as faixas e os sinais.
  bradenSensory: z.number().int().nullish(),
  bradenMoisture: z.number().int().nullish(),
  bradenActivity: z.number().int().nullish(),
  bradenMobility: z.number().int().nullish(),
  bradenNutrition: z.number().int().nullish(),
  bradenFriction: z.number().int().nullish(),
  resvechDimension: z.number().int().nullish(),
  resvechDepth: z.number().int().nullish(),
  resvechEdges: z.number().int().nullish(),
  resvechTissue: z.number().int().nullish(),
  resvechExudate: z.number().int().nullish(),
  resvechInfectionSigns: z.string().max(500).nullish(),
  notes: z.string().max(5000).nullish(),
});

export const openCarePlanSchema = z.object({
  conditionId: z.string().min(1).nullish(),
});

/**
 * Origem do diagnóstico (#954): código do catálogo global, item do catálogo da clínica ou título
 * digitado à mão ("sem código"). Exatamente uma das três.
 */
export const diagnosisBodySchema = z.object({
  diagnosisCode: z.string().min(1).max(20).nullish(),
  clinicDiagnosisId: z.string().min(1).max(100).nullish(),
  diagnosisLabel: z.string().trim().min(3).max(200).nullish(),
  type: z.enum(CARE_PLAN_DIAGNOSIS_TYPES),
  relatedFactors: z.string().max(2000).nullish(),
  definingCharacteristics: z.string().max(2000).nullish(),
  // Ausente: copia do catálogo da clínica; presente: texto ajustado para o paciente (PRO-RN-55).
  familyCare: z.string().trim().max(2000).nullable().optional(),
});

export type DiagnosisBody = z.infer<typeof diagnosisBodySchema>;

export type PesFields = Pick<
  DiagnosisBody,
  'relatedFactors' | 'definingCharacteristics'
>;

function validateRiscoFields(body: PesFields, ctx: z.RefinementCtx): void {
  if (!body.relatedFactors?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['relatedFactors'],
      message: 'Fator relacionado é obrigatório para este tipo de diagnóstico',
    });
  }
  if (body.definingCharacteristics?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['definingCharacteristics'],
      message: 'Diagnóstico de risco não tem características definidoras',
    });
  }
}

function validateRealFields(body: PesFields, ctx: z.RefinementCtx): void {
  if (!body.relatedFactors?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['relatedFactors'],
      message: 'Fator relacionado é obrigatório para este tipo de diagnóstico',
    });
  }
  if (!body.definingCharacteristics?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['definingCharacteristics'],
      message:
        'Característica definidora é obrigatória para este tipo de diagnóstico',
    });
  }
}

function validatePromocaoSaudeFields(
  body: PesFields,
  ctx: z.RefinementCtx,
): void {
  if (body.relatedFactors?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['relatedFactors'],
      message: 'Diagnóstico de promoção da saúde não tem fatores relacionados',
    });
  }
  if (!body.definingCharacteristics?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['definingCharacteristics'],
      message:
        'Característica definidora é obrigatória para este tipo de diagnóstico',
    });
  }
}

/** Espelha as regras PES de `CarePlanDiagnosis` para falhar cedo, com mensagem clara. */
function validateSindromeFields(body: PesFields, ctx: z.RefinementCtx): void {
  if (!body.definingCharacteristics?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['definingCharacteristics'],
      message: 'Síndrome exige os diagnósticos do conjunto (evidenciado por)',
    });
  }
}

function validateDiagnosisSource(
  body: DiagnosisBody,
  ctx: z.RefinementCtx,
): void {
  const sources = [
    body.diagnosisCode,
    body.clinicDiagnosisId,
    body.diagnosisLabel,
  ].filter(Boolean);
  if (sources.length !== 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['diagnosisCode'],
      message: 'Escolha um diagnóstico do catálogo ou escreva o diagnóstico',
    });
  }
}

function validatePesFields(body: DiagnosisBody, ctx: z.RefinementCtx): void {
  validateDiagnosisSource(body, ctx);
  if (body.type === 'sindrome') {
    validateSindromeFields(body, ctx);
  } else if (body.type === 'risco') {
    validateRiscoFields(body, ctx);
  } else if (body.type === 'real') {
    validateRealFields(body, ctx);
  } else {
    validatePromocaoSaudeFields(body, ctx);
  }
}

export const diagnosisSchema =
  diagnosisBodySchema.superRefine(validatePesFields);

export const outcomeSchema = z
  .object({
    outcomeCode: z.string().min(1).max(20),
    baselineScore: z.number().int().min(1).max(5),
    targetScore: z.number().int().min(1).max(5),
    deadline: z.iso.datetime().nullish(),
  })
  .refine((body) => body.targetScore > body.baselineScore, {
    error: 'Meta deve ser maior que a pontuação basal',
    path: ['targetScore'],
  });

/** Meta do plano (#966, PRO-RN-56). O domínio valida prazo, texto e percentual. */
export const goalSchema = z.object({
  level: z.enum(CARE_PLAN_GOAL_LEVELS),
  kind: z.enum(CARE_PLAN_GOAL_KINDS),
  description: z.string().max(300).nullish(),
  deadline: z.iso.date().nullish(),
  reductionPercent: z.number().int().min(1).max(100).nullish(),
});

export const interventionSchema = z.object({
  interventionCode: z.string().min(1).max(20),
  frequency: z.string().min(1).max(500),
  priority: z.enum(INTERVENTION_PRIORITIES),
});

export const recordSchema = z.object({
  notes: z.string().max(2000).nullish(),
});

export const evaluationSchema = z.object({
  score: z.number().int().min(1).max(5),
  notes: z.string().max(2000).nullish(),
});

export type ConditionBody = z.input<typeof conditionSchema>;
export type AssessmentBody = z.input<typeof assessmentSchema>;

const dressingText = z.string().max(DRESSING_TEXT_MAX).nullish();
const painScore = z.number().int().min(PAIN_MIN).max(PAIN_MAX).nullish();
const laserNumber = z.number().nullish();
const laserRegionSchema = z
  .object({
    wavelengthNm: laserNumber,
    joulesPerPoint: laserNumber,
    points: laserNumber,
  })
  .nullish();

/**
 * Curativo em etapas (#963, T4): a forma do corpo; as regras (obrigatórios,
 * limites do laser, itens) ficam no domínio, que dá a mensagem em português.
 */
export const dressingRecordSchema = z.object({
  appointmentId: z.string().min(1).max(100),
  conditionId: z.string().min(1).max(100).nullish(),
  painBefore: painScore,
  removal: dressingText,
  cleansingMethod: dressingText,
  cleansingSolution: dressingText,
  debridementType: dressingText,
  debridementResult: dressingText,
  adjuvantTherapy: dressingText,
  periwoundProtection: dressingText,
  primaryCover: z.string().max(DRESSING_TEXT_MAX),
  secondaryCover: dressingText,
  fixation: dressingText,
  guidance: dressingText,
  painAfter: painScore,
  nextChangeOn: z.string().max(10),
  laser: z
    .object({
      bed: laserRegionSchema,
      edge: laserRegionSchema,
      periwound: laserRegionSchema,
      pdt: z.boolean().default(false),
      ilib: z.boolean().default(false),
    })
    .nullish(),
  items: z
    .array(
      z.object({
        role: z.enum(DRESSING_ITEM_ROLES),
        supplyId: z.string().min(1).max(100),
        quantity: z.number(),
      }),
    )
    .max(DRESSING_ITEMS_MAX)
    .default([]),
});

export type DressingRecordBody = z.infer<typeof dressingRecordSchema>;

/** Exame laboratorial seriado (#967); regras de data e "outro" ficam no domínio. */
export const labExamSchema = z.object({
  examDate: z.iso.date(),
  examCode: z.enum(LAB_EXAM_CODES),
  customName: z.string().max(MAX_LAB_EXAM_TEXT_LENGTH).nullish(),
  result: z.string().trim().min(1).max(MAX_LAB_EXAM_TEXT_LENGTH),
  referenceRange: z.string().max(MAX_LAB_EXAM_TEXT_LENGTH).nullish(),
  notes: z.string().max(MAX_LAB_EXAM_NOTES_LENGTH).nullish(),
});

export type LabExamBody = z.infer<typeof labExamSchema>;
