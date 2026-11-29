import { isHighOutput } from '@/domain/clinical/stoma-assessment';
import type { StomaAssessmentDto } from '@/lib/dto';
import {
  APPLIANCE_BAG_LABELS,
  APPLIANCE_CUT_LABELS,
  APPLIANCE_PIECES_LABELS,
  APPLIANCE_PLATE_LABELS,
  APPLIANCE_SOURCE_LABELS,
  formatCivilDate,
  GASTROSTOMY_CATHETER_LABELS,
  STOMA_ADJUVANT_LABELS,
  STOMA_DRAINAGE_ANGLE_LABELS,
  STOMA_EFFLUENT_LABELS,
  STOMA_HEIGHT_LABELS,
  STOMA_MUCOSA_COLOR_LABELS,
  STOMA_SELF_CARE_LABELS,
  STOMA_SHAPE_LABELS,
} from '@/lib/format';

const label = (labels: Record<string, string>, code?: string | null) =>
  code ? (labels[code] ?? code) : null;

const join = (parts: (string | null | undefined)[], separator = ', ') => {
  const kept = parts.filter((part): part is string => Boolean(part));
  return kept.length > 0 ? kept.join(separator) : null;
};

const listLabels = (
  codes: string[] | undefined,
  labels: Record<string, string>,
) => join((codes ?? []).map((code) => (labels[code] ?? code).toLowerCase()));

const withUnit = (value: number | null | undefined, unit: string) =>
  value != null ? `${value} ${unit}` : null;

function stomaPart(s: StomaAssessmentDto): string | null {
  const height = join(
    [
      label(STOMA_HEIGHT_LABELS, s.stomaHeight),
      withUnit(s.stomaHeightMm, 'mm'),
    ],
    ' ',
  );
  return join([
    s.stomaMucosaColor
      ? `mucosa ${label(STOMA_MUCOSA_COLOR_LABELS, s.stomaMucosaColor)?.toLowerCase()}`
      : null,
    label(STOMA_SHAPE_LABELS, s.stomaShape)?.toLowerCase(),
    s.stomaDiameterMm != null ? `Ø ${s.stomaDiameterMm} mm` : null,
    height?.toLowerCase(),
    s.stomaDrainageAngle
      ? `drenagem ${label(STOMA_DRAINAGE_ANGLE_LABELS, s.stomaDrainageAngle)?.toLowerCase()}`
      : null,
  ]);
}

function outputPart(s: StomaAssessmentDto): string | null {
  const output =
    s.stomaOutputMl != null
      ? `${isHighOutput(s.stomaOutputMl) ? 'Alto débito: ' : 'débito '}${s.stomaOutputMl} ml/24 h`
      : null;
  return join([label(STOMA_EFFLUENT_LABELS, s.stomaEffluent), output]);
}

function appliancePart(s: StomaAssessmentDto): string | null {
  const equipment = join([
    label(APPLIANCE_PIECES_LABELS, s.appliancePieces),
    label(APPLIANCE_BAG_LABELS, s.applianceBag)?.toLowerCase(),
    label(APPLIANCE_PLATE_LABELS, s.appliancePlate)?.toLowerCase(),
    label(APPLIANCE_CUT_LABELS, s.applianceCut)?.toLowerCase(),
    s.applianceChangeDays != null
      ? `troca a cada ${s.applianceChangeDays} dias`
      : null,
    s.applianceSource
      ? `origem: ${label(APPLIANCE_SOURCE_LABELS, s.applianceSource)?.toLowerCase()}`
      : null,
  ]);
  return equipment ? `Equipamento: ${equipment}` : null;
}

function gastroPart(s: StomaAssessmentDto): string | null {
  const rotation =
    s.gastroRotationFree == null
      ? null
      : s.gastroRotationFree
        ? 'gira livre'
        : 'não gira';
  const catheter = join([
    label(GASTROSTOMY_CATHETER_LABELS, s.gastroCatheter),
    withUnit(s.gastroFrench, 'Fr'),
    s.gastroBalloonMl != null ? `balão ${s.gastroBalloonMl} ml` : null,
    s.gastroBumperCm != null
      ? `anteparo na marca ${s.gastroBumperCm} cm`
      : null,
    rotation,
    s.gastroLastChange
      ? `última troca ${formatCivilDate(s.gastroLastChange)}`
      : null,
  ]);
  return catheter ? `Cateter: ${catheter}` : null;
}

/**
 * Avaliação de estomia (#960) numa linha, para a série na ficha e no relatório. Null quando
 * nenhum campo foi preenchido (avaliação antiga não muda).
 */
export function stomaAssessmentSummary(
  stoma: StomaAssessmentDto | undefined,
): string | null {
  if (!stoma) {
    return null;
  }
  const adjuvants = listLabels(stoma.stomaAdjuvants, STOMA_ADJUVANT_LABELS);
  const selfCare = listLabels(stoma.stomaSelfCare, STOMA_SELF_CARE_LABELS);
  return join(
    [
      outputPart(stoma),
      stomaPart(stoma),
      appliancePart(stoma),
      adjuvants ? `Adjuvantes: ${adjuvants}` : null,
      gastroPart(stoma),
      selfCare ? `Faz sozinho: ${selfCare}` : null,
    ],
    ' · ',
  );
}

/** Alto débito em destaque na série (acima de 1000 ml em 24 h). */
export function hasHighOutput(stoma: StomaAssessmentDto | undefined): boolean {
  return isHighOutput(stoma?.stomaOutputMl);
}
