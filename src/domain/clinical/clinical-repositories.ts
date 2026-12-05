import type { Anamnesis } from './anamnesis';
import type { CarePlan } from './care-plan';
import type { CarePlanDiagnosis } from './care-plan-diagnosis';
import type { CarePlanGoal } from './care-plan-goal';
import type { CarePlanIntervention } from './care-plan-intervention';
import type { CarePlanOutcome } from './care-plan-outcome';
import type { ClinicalCondition } from './clinical-condition';
import type { ConditionAssessment } from './condition-assessment';
import type { ConditionPhoto } from './condition-photo';
import type { DressingRecord } from './dressing-record';
import type { EvolutionNote } from './evolution-note';
import type { InterventionRecord } from './intervention-record';
import type { LabExam } from './lab-exam';
import type { NursingPrescription } from './nursing-prescription';
import type { OutcomeEvaluation } from './outcome-evaluation';
import type { PrescriptionSignatureMetadata } from './prescription-signature';

export interface AnamnesisRepository {
  save(anamnesis: Anamnesis): Promise<void>;
  findByPatientId(patientId: string): Promise<Anamnesis | null>;
}

export interface EvolutionNoteRepository {
  save(note: EvolutionNote): Promise<void>;
  findByPatientId(patientId: string): Promise<EvolutionNote[]>;
}

export interface ClinicalConditionRepository {
  save(condition: ClinicalCondition): Promise<void>;
  findById(id: string): Promise<ClinicalCondition | null>;
  findByIds(ids: string[]): Promise<ClinicalCondition[]>;
  findByPatientId(patientId: string): Promise<ClinicalCondition[]>;
  /** Busca em lote — evita N+1 ao montar dados de vários pacientes. */
  findByPatientIds(patientIds: string[]): Promise<ClinicalCondition[]>;
}

export interface ConditionPhotoRepository {
  save(photo: ConditionPhoto): Promise<void>;
  findById(id: string): Promise<ConditionPhoto | null>;
  findByConditionId(conditionId: string): Promise<ConditionPhoto[]>;
  findByConditionIds(conditionIds: string[]): Promise<ConditionPhoto[]>;
  /** Fila de triagem: fotos de pacientes aguardando avaliação. */
  findPendingTriage(): Promise<ConditionPhoto[]>;
  /** Fotos enviadas pelo paciente nessas condições desde `since` (cota diária, #213). */
  countPatientUploadsSince(
    conditionIds: string[],
    since: Date,
  ): Promise<number>;
  /** Exclusão restrita a correção de upload — sempre auditada na camada de API. */
  delete(id: string): Promise<void>;
}

export interface ConditionAssessmentRepository {
  save(assessment: ConditionAssessment): Promise<void>;
  findByConditionId(conditionId: string): Promise<ConditionAssessment[]>;
  /** Busca em lote — evita N+1 ao montar dados de várias condições. */
  findByConditionIds(conditionIds: string[]): Promise<ConditionAssessment[]>;
}

export interface CarePlanRepository {
  save(carePlan: CarePlan): Promise<void>;
  findById(id: string): Promise<CarePlan | null>;
  findByPatientId(patientId: string): Promise<CarePlan[]>;
  findByConditionId(conditionId: string): Promise<CarePlan[]>;
}

/** Metas do plano (#966, PRO-RN-56): lidas e gravadas juntas, como uma lista do plano. */
export interface CarePlanGoalRepository {
  findByCarePlanId(carePlanId: string): Promise<CarePlanGoal[]>;
  /** Lê travando a linha do plano até o fim da transação: duas gravações não se perdem. */
  findByCarePlanIdForUpdate(carePlanId: string): Promise<CarePlanGoal[]>;
  /** Troca a lista inteira de metas do plano. */
  saveAll(carePlanId: string, goals: readonly CarePlanGoal[]): Promise<void>;
}

export interface CarePlanDiagnosisRepository {
  save(diagnosis: CarePlanDiagnosis): Promise<void>;
  findByCarePlanId(carePlanId: string): Promise<CarePlanDiagnosis[]>;
  findByCarePlanIds(carePlanIds: string[]): Promise<CarePlanDiagnosis[]>;
}

export interface CarePlanOutcomeRepository {
  save(outcome: CarePlanOutcome): Promise<void>;
  findById(id: string): Promise<CarePlanOutcome | null>;
  findByCarePlanId(carePlanId: string): Promise<CarePlanOutcome[]>;
  findByCarePlanIds(carePlanIds: string[]): Promise<CarePlanOutcome[]>;
}

export interface CarePlanInterventionRepository {
  save(intervention: CarePlanIntervention): Promise<void>;
  findById(id: string): Promise<CarePlanIntervention | null>;
  findByCarePlanId(carePlanId: string): Promise<CarePlanIntervention[]>;
  findByCarePlanIds(carePlanIds: string[]): Promise<CarePlanIntervention[]>;
}

/** Registro do curativo em etapas (#963): só se grava uma vez, nunca se altera. */
export interface DressingRecordRepository {
  save(record: DressingRecord): Promise<void>;
  /** Da consulta, do mais antigo para o mais novo. */
  findByAppointmentId(appointmentId: string): Promise<DressingRecord[]>;
  /** Do paciente, do mais novo para o mais antigo. */
  findByPatientId(patientId: string): Promise<DressingRecord[]>;
}

/** Receituário emitido (#956, ADR-116): só se grava uma vez, nunca se altera. */
export interface NursingPrescriptionRepository {
  save(prescription: NursingPrescription): Promise<void>;
  findById(id: string): Promise<NursingPrescription | null>;
  /** Do mais novo para o mais antigo. */
  findByCarePlanId(carePlanId: string): Promise<NursingPrescription[]>;
  /** Todos os do paciente (portal), do mais novo para o mais antigo. */
  findByPatientId(patientId: string): Promise<NursingPrescription[]>;
}

/**
 * Assinatura ICP-Brasil do receituário (#958, ADR-119): uma por receituário.
 * Gravar de novo o mesmo receituário falha (a chave é o receituário).
 */
export interface PrescriptionSignatureRepository {
  save(
    metadata: PrescriptionSignatureMetadata,
    signedPdf: Uint8Array,
  ): Promise<void>;
  findByPrescriptionId(
    prescriptionId: string,
  ): Promise<PrescriptionSignatureMetadata | null>;
  findByPrescriptionIds(
    prescriptionIds: readonly string[],
  ): Promise<PrescriptionSignatureMetadata[]>;
  /** PDF assinado; `null` sem assinatura ou depois da retenção. */
  readSignedPdf(prescriptionId: string): Promise<Uint8Array | null>;
}

export interface OutcomeEvaluationRepository {
  save(evaluation: OutcomeEvaluation): Promise<void>;
  findByOutcomeId(outcomeId: string): Promise<OutcomeEvaluation[]>;
  findByOutcomeIds(outcomeIds: string[]): Promise<OutcomeEvaluation[]>;
}

export interface InterventionRecordRepository {
  save(record: InterventionRecord): Promise<void>;
  findByInterventionId(interventionId: string): Promise<InterventionRecord[]>;
  findByInterventionIds(
    interventionIds: string[],
  ): Promise<InterventionRecord[]>;
}

/** Exames laboratoriais seriados (#967). */
export interface LabExamRepository {
  save(exam: LabExam): Promise<void>;
  findByPatientId(patientId: string): Promise<LabExam[]>;
  deleteById(id: string, patientId: string): Promise<boolean>;
}
