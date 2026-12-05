import type { CarePlan } from '@/domain/clinical/care-plan';
import type { CarePlanDiagnosis } from '@/domain/clinical/care-plan-diagnosis';
import type { CarePlanGoal } from '@/domain/clinical/care-plan-goal';
import type { CarePlanIntervention } from '@/domain/clinical/care-plan-intervention';
import type { CarePlanOutcome } from '@/domain/clinical/care-plan-outcome';
import type {
  CarePlanDiagnosisRepository,
  CarePlanGoalRepository,
  CarePlanInterventionRepository,
  CarePlanOutcomeRepository,
  CarePlanRepository,
  InterventionRecordRepository,
  NursingPrescriptionRepository,
  OutcomeEvaluationRepository,
  PrescriptionSignatureRepository,
} from '@/domain/clinical/clinical-repositories';
import type { InterventionRecord } from '@/domain/clinical/intervention-record';
import type { NursingPrescription } from '@/domain/clinical/nursing-prescription';
import type { OutcomeEvaluation } from '@/domain/clinical/outcome-evaluation';
import type { PrescriptionSignatureMetadata } from '@/domain/clinical/prescription-signature';

export class InMemoryCarePlanRepository implements CarePlanRepository {
  private readonly items = new Map<string, CarePlan>();

  async save(carePlan: CarePlan): Promise<void> {
    this.items.set(carePlan.id, carePlan);
  }

  async findById(id: string): Promise<CarePlan | null> {
    return this.items.get(id) ?? null;
  }

  async findByPatientId(patientId: string): Promise<CarePlan[]> {
    return [...this.items.values()]
      .filter((plan) => plan.patientId === patientId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }

  async findByConditionId(conditionId: string): Promise<CarePlan[]> {
    return [...this.items.values()]
      .filter((plan) => plan.conditionId === conditionId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }
}

export class InMemoryCarePlanGoalRepository implements CarePlanGoalRepository {
  private readonly items = new Map<string, CarePlanGoal[]>();

  async findByCarePlanId(carePlanId: string): Promise<CarePlanGoal[]> {
    return [...(this.items.get(carePlanId) ?? [])];
  }

  findByCarePlanIdForUpdate(carePlanId: string): Promise<CarePlanGoal[]> {
    return this.findByCarePlanId(carePlanId);
  }

  async saveAll(
    carePlanId: string,
    goals: readonly CarePlanGoal[],
  ): Promise<void> {
    this.items.set(carePlanId, [...goals]);
  }
}

export class InMemoryCarePlanDiagnosisRepository
  implements CarePlanDiagnosisRepository
{
  private readonly items = new Map<string, CarePlanDiagnosis>();

  async save(diagnosis: CarePlanDiagnosis): Promise<void> {
    this.items.set(diagnosis.id, diagnosis);
  }

  async findByCarePlanId(carePlanId: string): Promise<CarePlanDiagnosis[]> {
    return [...this.items.values()]
      .filter((item) => item.carePlanId === carePlanId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }

  async findByCarePlanIds(carePlanIds: string[]): Promise<CarePlanDiagnosis[]> {
    const ids = new Set(carePlanIds);
    return [...this.items.values()]
      .filter((item) => ids.has(item.carePlanId))
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }
}

export class InMemoryCarePlanOutcomeRepository
  implements CarePlanOutcomeRepository
{
  private readonly items = new Map<string, CarePlanOutcome>();

  async save(outcome: CarePlanOutcome): Promise<void> {
    this.items.set(outcome.id, outcome);
  }

  async findById(id: string): Promise<CarePlanOutcome | null> {
    return this.items.get(id) ?? null;
  }

  async findByCarePlanId(carePlanId: string): Promise<CarePlanOutcome[]> {
    return [...this.items.values()]
      .filter((item) => item.carePlanId === carePlanId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }

  async findByCarePlanIds(carePlanIds: string[]): Promise<CarePlanOutcome[]> {
    const ids = new Set(carePlanIds);
    return [...this.items.values()]
      .filter((item) => ids.has(item.carePlanId))
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }
}

export class InMemoryCarePlanInterventionRepository
  implements CarePlanInterventionRepository
{
  private readonly items = new Map<string, CarePlanIntervention>();

  async save(intervention: CarePlanIntervention): Promise<void> {
    this.items.set(intervention.id, intervention);
  }

  async findById(id: string): Promise<CarePlanIntervention | null> {
    return this.items.get(id) ?? null;
  }

  async findByCarePlanId(carePlanId: string): Promise<CarePlanIntervention[]> {
    return [...this.items.values()]
      .filter((item) => item.carePlanId === carePlanId)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }

  async findByCarePlanIds(
    carePlanIds: string[],
  ): Promise<CarePlanIntervention[]> {
    const ids = new Set(carePlanIds);
    return [...this.items.values()]
      .filter((item) => ids.has(item.carePlanId))
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }
}

export class InMemoryOutcomeEvaluationRepository
  implements OutcomeEvaluationRepository
{
  private readonly items: OutcomeEvaluation[] = [];

  async save(evaluation: OutcomeEvaluation): Promise<void> {
    this.items.push(evaluation);
  }

  async findByOutcomeId(outcomeId: string): Promise<OutcomeEvaluation[]> {
    return this.items
      .filter((item) => item.outcomeId === outcomeId)
      .sort(
        (a, b) =>
          b.evaluatedAt.getTime() - a.evaluatedAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }

  async findByOutcomeIds(outcomeIds: string[]): Promise<OutcomeEvaluation[]> {
    const ids = new Set(outcomeIds);
    return this.items
      .filter((item) => ids.has(item.outcomeId))
      .sort(
        (a, b) =>
          b.evaluatedAt.getTime() - a.evaluatedAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }
}

export class InMemoryInterventionRecordRepository
  implements InterventionRecordRepository
{
  private readonly items: InterventionRecord[] = [];

  async save(record: InterventionRecord): Promise<void> {
    this.items.push(record);
  }

  async findByInterventionId(
    interventionId: string,
  ): Promise<InterventionRecord[]> {
    return this.items
      .filter((item) => item.interventionId === interventionId)
      .sort(
        (a, b) =>
          b.performedAt.getTime() - a.performedAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }

  async findByInterventionIds(
    interventionIds: string[],
  ): Promise<InterventionRecord[]> {
    const ids = new Set(interventionIds);
    return this.items
      .filter((item) => ids.has(item.interventionId))
      .sort(
        (a, b) =>
          b.performedAt.getTime() - a.performedAt.getTime() ||
          a.id.localeCompare(b.id),
      );
  }
}

export class InMemoryNursingPrescriptionRepository
  implements NursingPrescriptionRepository
{
  private readonly items = new Map<string, NursingPrescription>();

  async save(prescription: NursingPrescription): Promise<void> {
    this.items.set(prescription.id, prescription);
  }

  async findById(id: string): Promise<NursingPrescription | null> {
    return this.items.get(id) ?? null;
  }

  async findByCarePlanId(carePlanId: string): Promise<NursingPrescription[]> {
    return this.newestFirst((item) => item.carePlanId === carePlanId);
  }

  async findByPatientId(patientId: string): Promise<NursingPrescription[]> {
    return this.newestFirst((item) => item.patientId === patientId);
  }

  private newestFirst(
    keep: (item: NursingPrescription) => boolean,
  ): NursingPrescription[] {
    return [...this.items.values()]
      .filter(keep)
      .sort(
        (a, b) =>
          b.issuedAt.getTime() - a.issuedAt.getTime() ||
          b.id.localeCompare(a.id),
      );
  }
}

/** Assinatura do receituário em memória (#958): uma por receituário, como a chave do banco. */
export class InMemoryPrescriptionSignatureRepository
  implements PrescriptionSignatureRepository
{
  private readonly items = new Map<
    string,
    { metadata: PrescriptionSignatureMetadata; pdf: Uint8Array }
  >();

  async save(
    metadata: PrescriptionSignatureMetadata,
    signedPdf: Uint8Array,
  ): Promise<void> {
    if (this.items.has(metadata.prescriptionId)) {
      throw new Error('Receituário já assinado');
    }
    this.items.set(metadata.prescriptionId, {
      metadata,
      pdf: new Uint8Array(signedPdf),
    });
  }

  async findByPrescriptionId(
    prescriptionId: string,
  ): Promise<PrescriptionSignatureMetadata | null> {
    return this.items.get(prescriptionId)?.metadata ?? null;
  }

  async findByPrescriptionIds(
    prescriptionIds: readonly string[],
  ): Promise<PrescriptionSignatureMetadata[]> {
    return prescriptionIds.flatMap((id) => {
      const found = this.items.get(id);
      return found ? [found.metadata] : [];
    });
  }

  async readSignedPdf(prescriptionId: string): Promise<Uint8Array | null> {
    return this.items.get(prescriptionId)?.pdf ?? null;
  }
}
