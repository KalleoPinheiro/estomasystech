import type { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import type { ConditionAssessment } from '@/domain/clinical/condition-assessment';
import type { ConditionPhoto } from '@/domain/clinical/condition-photo';
import type { StomaAssessmentProps } from '@/domain/clinical/stoma-assessment';
import { parseCodes } from '@/domain/clinical/wound-assessment-extras';
import {
  BRADEN_FIELDS,
  bradenRisk,
  RESVECH_FIELDS,
} from '@/domain/clinical/wound-scales';

export interface ConditionDto {
  id: string;
  patientId: string;
  kind: string;
  title: string;
  stomaType: string | null;
  // Perfil da ferida (#959): opcionais no tipo porque condições anteriores não os trazem.
  etiology?: string | null;
  chronicity?: string | null;
  recurrent?: boolean | null;
  // Perfil da estomia (#960): só na estomia; ausente nas condições anteriores e na ferida.
  surgeryUrgency?: string | null;
  preopMarking?: boolean | null;
  permanence?: string | null;
  construction?: string | null;
  quadrant?: string | null;
  startedAt: string | null;
  notes: string | null;
  status: string;
  createdAt: string;
}

/**
 * Perfil da estomia (#960) só quando a estomia tem algum campo preenchido: a estomia sem perfil e
 * a ferida seguem com o DTO de antes.
 */
function stomaProfileDto(condition: ClinicalCondition) {
  const profile = {
    surgeryUrgency: condition.surgeryUrgency,
    preopMarking: condition.preopMarking,
    permanence: condition.permanence,
    construction: condition.construction,
    quadrant: condition.quadrant,
  };
  const filled = Object.values(profile).some((value) => value != null);
  return condition.kind === 'stoma' && filled ? profile : {};
}

export const toConditionDto = (condition: ClinicalCondition): ConditionDto => ({
  id: condition.id,
  patientId: condition.patientId,
  kind: condition.kind,
  title: condition.title,
  stomaType: condition.stomaType,
  // Só a ferida tem perfil (#959): a estomia segue com o DTO de antes.
  ...(condition.kind === 'wound'
    ? {
        etiology: condition.etiology,
        chronicity: condition.chronicity,
        recurrent: condition.recurrent,
      }
    : {}),
  ...stomaProfileDto(condition),
  startedAt: condition.startedAt?.toISOString() ?? null,
  notes: condition.notes,
  status: condition.status,
  createdAt: condition.createdAt.toISOString(),
});

/**
 * DTO allowlist do portal (#69) — sem `notes` (nota interna da equipe).
 * Tipo próprio (não `Omit<ConditionDto, "notes">`) para que um campo novo no
 * domínio não vaze automaticamente: cada campo exposto é citado aqui.
 */
export interface PortalConditionDto {
  id: string;
  patientId: string;
  kind: string;
  title: string;
  stomaType: string | null;
  startedAt: string | null;
  status: string;
  createdAt: string;
}

export const toPortalConditionDto = (
  condition: ClinicalCondition,
): PortalConditionDto => ({
  id: condition.id,
  patientId: condition.patientId,
  kind: condition.kind,
  title: condition.title,
  stomaType: condition.stomaType,
  startedAt: condition.startedAt?.toISOString() ?? null,
  status: condition.status,
  createdAt: condition.createdAt.toISOString(),
});

export interface AssessmentDto {
  id: string;
  conditionId: string;
  lengthMm: number | null;
  widthMm: number | null;
  depthMm: number | null;
  areaMm2: number | null;
  tissueType: string | null;
  exudate: string | null;
  painScale: number | null;
  skinCondition: string | null;
  complications: string | null;
  complicationCodes: string[];
  detScore: number | null;
  pushScore: number | null;
  // TIME completo (#464): opcionais no tipo porque avaliações anteriores não os trazem.
  infectionLevel?: string | null;
  infectionSigns?: string[];
  woundEdges?: string | null;
  exudateType?: string | null;
  granulationPct?: number | null;
  epithelialPct?: number | null;
  sloughPct?: number | null;
  necroticPct?: number | null;
  // Modelo da clínica (#959): presentes só quando preenchidos.
  woundClassification?: string | null;
  tunnelDepthMm?: number | null;
  tunnelClock?: number | null;
  periwoundSkin?: string[];
  painAtDressing?: number | null;
  biofilmSigns?: string[];
  // Avaliação de estomia (#960): presente só quando algum campo foi preenchido.
  stoma?: StomaAssessmentDto;
  // Escalas (#962): presentes só quando algum item foi preenchido.
  braden?: BradenDto;
  resvech?: ResvechDto;
  notes: string | null;
  createdAt: string;
}

export interface BradenDto {
  items: Partial<Record<(typeof BRADEN_FIELDS)[number], number>>;
  score: number | null;
  risk: string | null;
}

export interface ResvechDto {
  items: Partial<Record<string, number>>;
  infectionSigns: string[];
  score: number | null;
}

const filledItems = (
  scales: Record<string, unknown>,
  keys: readonly string[],
): Record<string, number> =>
  Object.fromEntries(
    keys
      .map((key) => [key, scales[key]] as const)
      .filter(([, value]) => value != null),
  ) as Record<string, number>;

/** Braden e RESVECH 2.0 (#962) só quando algum item foi preenchido. */
function scalesDto(assessment: ConditionAssessment) {
  const scales = assessment.scales;
  const braden = filledItems(scales, BRADEN_FIELDS);
  const resvechKeys = RESVECH_FIELDS.filter(
    (key) => key !== 'resvechInfectionSigns',
  );
  const resvech = filledItems(scales, resvechKeys);
  const signs = parseCodes(scales.resvechInfectionSigns);
  return {
    ...(Object.keys(braden).length > 0
      ? {
          braden: {
            items: braden,
            score: assessment.bradenScore,
            risk: bradenRisk(assessment.bradenScore),
          },
        }
      : {}),
    ...(Object.keys(resvech).length > 0 || signs.length > 0
      ? {
          resvech: {
            items: resvech,
            infectionSigns: signs,
            score: assessment.resvechScore,
          },
        }
      : {}),
  };
}

/** Campos da avaliação de estomia (#960); listas de códigos já separadas. */
export type StomaAssessmentDto = Partial<
  Omit<Required<StomaAssessmentProps>, 'stomaAdjuvants' | 'stomaSelfCare'>
> & { stomaAdjuvants?: string[]; stomaSelfCare?: string[] };

function stomaDto(assessment: ConditionAssessment) {
  const { stomaAdjuvants, stomaSelfCare, ...rest } = assessment.stoma;
  const entries = Object.entries({
    ...rest,
    stomaAdjuvants: parseCodes(stomaAdjuvants),
    stomaSelfCare: parseCodes(stomaSelfCare),
  }).filter(([, value]) =>
    Array.isArray(value) ? value.length > 0 : value != null,
  );
  return entries.length > 0
    ? { stoma: Object.fromEntries(entries) as StomaAssessmentDto }
    : {};
}

/** Campos do modelo da clínica (#959) só quando preenchidos: a avaliação antiga segue igual. */
function woundExtrasDto(assessment: ConditionAssessment) {
  const entries = Object.entries({
    woundClassification: assessment.woundClassification,
    tunnelDepthMm: assessment.tunnelDepthMm,
    tunnelClock: assessment.tunnelClock,
    periwoundSkin: assessment.periwoundSkin,
    painAtDressing: assessment.painAtDressing,
    biofilmSigns: assessment.biofilmSigns,
  }).filter(([, value]) =>
    Array.isArray(value) ? value.length > 0 : value != null,
  );
  return Object.fromEntries(entries) as Partial<AssessmentDto>;
}

export const toAssessmentDto = (
  assessment: ConditionAssessment,
): AssessmentDto => ({
  id: assessment.id,
  conditionId: assessment.conditionId,
  lengthMm: assessment.lengthMm,
  widthMm: assessment.widthMm,
  depthMm: assessment.depthMm,
  areaMm2: assessment.areaMm2,
  tissueType: assessment.tissueType,
  exudate: assessment.exudate,
  painScale: assessment.painScale,
  skinCondition: assessment.skinCondition,
  complications: assessment.complications,
  complicationCodes: assessment.complicationCodes,
  detScore: assessment.detScore,
  pushScore: assessment.pushScore,
  infectionLevel: assessment.infectionLevel,
  infectionSigns: assessment.infectionSigns,
  woundEdges: assessment.woundEdges,
  exudateType: assessment.exudateType,
  granulationPct: assessment.granulationPct,
  epithelialPct: assessment.epithelialPct,
  sloughPct: assessment.sloughPct,
  necroticPct: assessment.necroticPct,
  ...woundExtrasDto(assessment),
  ...stomaDto(assessment),
  ...scalesDto(assessment),
  notes: assessment.notes,
  createdAt: assessment.createdAt.toISOString(),
});

/**
 * DTO allowlist do portal (#69, #93) — sem `notes` nem `complications` (texto
 * livre escrito por um profissional pra outro, não pra leitura do paciente/
 * parceiro — achado P0 real de #93, `complicationCodes` codificado continua
 * disponível pra quem quiser status estruturado). Tipo próprio para que um
 * campo novo no domínio não vaze automaticamente.
 */
export interface PortalAssessmentDto {
  id: string;
  conditionId: string;
  lengthMm: number | null;
  widthMm: number | null;
  depthMm: number | null;
  areaMm2: number | null;
  tissueType: string | null;
  exudate: string | null;
  painScale: number | null;
  skinCondition: string | null;
  complicationCodes: string[];
  detScore: number | null;
  pushScore: number | null;
  createdAt: string;
}

export const toPortalAssessmentDto = (
  assessment: ConditionAssessment,
): PortalAssessmentDto => ({
  id: assessment.id,
  conditionId: assessment.conditionId,
  lengthMm: assessment.lengthMm,
  widthMm: assessment.widthMm,
  depthMm: assessment.depthMm,
  areaMm2: assessment.areaMm2,
  tissueType: assessment.tissueType,
  exudate: assessment.exudate,
  painScale: assessment.painScale,
  skinCondition: assessment.skinCondition,
  complicationCodes: assessment.complicationCodes,
  detScore: assessment.detScore,
  pushScore: assessment.pushScore,
  createdAt: assessment.createdAt.toISOString(),
});

export interface ConditionPhotoDto {
  id: string;
  conditionId: string;
  assessmentId: string | null;
  contentType: string;
  sizeBytes: number;
  origin: string;
  patientNote: string | null;
  triageStatus: string | null;
  createdAt: string;
}

export const toConditionPhotoDto = (
  photo: ConditionPhoto,
): ConditionPhotoDto => ({
  id: photo.id,
  conditionId: photo.conditionId,
  assessmentId: photo.assessmentId,
  contentType: photo.contentType,
  sizeBytes: photo.sizeBytes,
  origin: photo.origin,
  patientNote: photo.patientNote,
  triageStatus: photo.triageStatus,
  createdAt: photo.createdAt.toISOString(),
});

/** Item da fila de triagem (`GET /api/photos/triage`) — foto de paciente aguardando revisão do staff. */
export interface TriagePhotoDto {
  id: string;
  conditionTitle: string;
  patientId: string | null;
  patientName: string;
  patientNote: string | null;
  createdAt: string;
  waitingHours: number;
  latestScore: { kind: 'push' | 'det'; value: number } | null;
  /** Nível de infecção da última avaliação quando local ou pior (ADR-063). */
  infectionAlert?: string | null;
}
