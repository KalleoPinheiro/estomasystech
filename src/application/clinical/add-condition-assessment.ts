import type {
  ClinicalConditionRepository,
  ConditionAssessmentRepository,
} from '@/domain/clinical/clinical-repositories';
import {
  ConditionAssessment,
  type ExudateLevel,
} from '@/domain/clinical/condition-assessment';
import {
  applicableStomaFields,
  type StomaAssessmentProps,
} from '@/domain/clinical/stoma-assessment';
import {
  validateWoundClassification,
  type WoundAssessmentExtrasProps,
} from '@/domain/clinical/wound-assessment-extras';
import {
  applicableScaleFields,
  type WoundScalesProps,
} from '@/domain/clinical/wound-scales';
import type { WoundTimeProps } from '@/domain/clinical/wound-time';
import { NotFoundError, ValidationError } from '@/domain/shared/errors';

export interface AddConditionAssessmentInput
  extends WoundTimeProps,
    WoundAssessmentExtrasProps,
    StomaAssessmentProps,
    WoundScalesProps {
  conditionId: string;
  lengthMm?: number | null;
  widthMm?: number | null;
  depthMm?: number | null;
  tissueType?: string | null;
  exudate?: ExudateLevel | null;
  painScale?: number | null;
  skinCondition?: string | null;
  complications?: string | null;
  notes?: string | null;
}

export class AddConditionAssessment {
  constructor(
    private readonly assessments: ConditionAssessmentRepository,
    private readonly conditions: ClinicalConditionRepository,
  ) {}

  async execute(
    input: AddConditionAssessmentInput,
  ): Promise<ConditionAssessment> {
    const condition = await this.conditions.findById(input.conditionId);
    if (!condition) {
      throw new NotFoundError('Condição clínica', input.conditionId);
    }
    if (!condition.isActive) {
      throw new ValidationError('Não é possível avaliar condição já resolvida');
    }
    // A classificação depende da etiologia gravada na ferida (#959).
    validateWoundClassification(condition.etiology, input.woundClassification);
    // Campos de estomia só na estomia, e os do cateter só na gastrostomia (#960).
    // A RESVECH é só da ferida; a Braden vale para as duas (#962).
    const assessment = ConditionAssessment.create(
      applicableScaleFields(
        condition.kind,
        applicableStomaFields(condition.kind, condition.stomaType, input),
      ),
    );
    await this.assessments.save(assessment);
    return assessment;
  }
}
