import { Checkbox, Input, NativeSelect } from '@still-void/ui/react';
import {
  HIGH_OUTPUT_ML,
  isHighOutput,
} from '@/domain/clinical/stoma-assessment';
import {
  APPLIANCE_BAG_LABELS,
  APPLIANCE_CUT_LABELS,
  APPLIANCE_PIECES_LABELS,
  APPLIANCE_PLATE_LABELS,
  APPLIANCE_SOURCE_LABELS,
  GASTROSTOMY_CATHETER_LABELS,
  STOMA_ADJUVANT_LABELS,
  STOMA_DRAINAGE_ANGLE_LABELS,
  STOMA_EFFLUENT_LABELS,
  STOMA_HEIGHT_LABELS,
  STOMA_MUCOSA_COLOR_LABELS,
  STOMA_SELF_CARE_LABELS,
  STOMA_SHAPE_LABELS,
} from '@/lib/format';

/** Campos da avaliação de estomia no formulário (#960). Tudo texto; o servidor valida. */
export interface StomaAssessmentValues {
  stomaMucosaColor: string;
  stomaShape: string;
  stomaDiameterMm: string;
  stomaHeight: string;
  stomaHeightMm: string;
  stomaDrainageAngle: string;
  stomaEffluent: string;
  stomaOutputMl: string;
  appliancePieces: string;
  applianceBag: string;
  appliancePlate: string;
  applianceCut: string;
  applianceChangeDays: string;
  stomaAdjuvants: string[];
  stomaSelfCare: string[];
  applianceSource: string;
  gastroCatheter: string;
  gastroFrench: string;
  gastroBalloonMl: string;
  gastroBumperCm: string;
  /** '' sem resposta, 'yes' ou 'no'. */
  gastroRotationFree: string;
  gastroLastChange: string;
}

export const EMPTY_STOMA_ASSESSMENT: StomaAssessmentValues = {
  stomaMucosaColor: '',
  stomaShape: '',
  stomaDiameterMm: '',
  stomaHeight: '',
  stomaHeightMm: '',
  stomaDrainageAngle: '',
  stomaEffluent: '',
  stomaOutputMl: '',
  appliancePieces: '',
  applianceBag: '',
  appliancePlate: '',
  applianceCut: '',
  applianceChangeDays: '',
  stomaAdjuvants: [],
  stomaSelfCare: [],
  applianceSource: '',
  gastroCatheter: '',
  gastroFrench: '',
  gastroBalloonMl: '',
  gastroBumperCm: '',
  gastroRotationFree: '',
  gastroLastChange: '',
};

const NUMBER_FIELDS = [
  'stomaDiameterMm',
  'stomaHeightMm',
  'stomaOutputMl',
  'applianceChangeDays',
  'gastroFrench',
  'gastroBalloonMl',
  'gastroBumperCm',
] as const;

const LIST_FIELDS = ['stomaAdjuvants', 'stomaSelfCare'] as const;

function payloadValue(
  key: keyof StomaAssessmentValues,
  value: string | string[],
): string | number | boolean | null {
  if (Array.isArray(value)) {
    return value.length > 0 ? value.join(',') : null;
  }
  if (!value) {
    return null;
  }
  if (key === 'gastroRotationFree') {
    return value === 'yes';
  }
  return (NUMBER_FIELDS as readonly string[]).includes(key)
    ? Number(value)
    : value;
}

/** Corpo enviado ao servidor, só com o que foi preenchido: avaliação sem estes campos não muda. */
export function toStomaAssessmentPayload(values: StomaAssessmentValues) {
  const entries = (
    Object.keys(EMPTY_STOMA_ASSESSMENT) as (keyof StomaAssessmentValues)[]
  )
    .map((key) => [key, payloadValue(key, values[key])] as const)
    .filter(([, value]) => value != null);
  return Object.fromEntries(entries);
}

type ScalarKey = Exclude<
  keyof StomaAssessmentValues,
  (typeof LIST_FIELDS)[number]
>;
type ListKey = (typeof LIST_FIELDS)[number];

interface FieldsProps {
  values: StomaAssessmentValues;
  onChange: (patch: Partial<StomaAssessmentValues>) => void;
}

function SelectField({
  label,
  field,
  options,
  values,
  onChange,
}: FieldsProps & {
  label: string;
  field: ScalarKey;
  options: Record<string, string>;
}) {
  return (
    <label className="font-medium text-sm">
      {label}
      <NativeSelect
        value={values[field]}
        onChange={(e) => onChange({ [field]: e.target.value })}
        className="mt-1"
      >
        <option value="">—</option>
        {Object.entries(options).map(([code, text]) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

function NumberField({
  label,
  field,
  values,
  onChange,
}: FieldsProps & { label: string; field: ScalarKey }) {
  return (
    <label className="font-medium text-sm">
      {label}
      <Input
        type="number"
        min="0"
        value={values[field]}
        onChange={(e) => onChange({ [field]: e.target.value })}
        className="mt-1"
      />
    </label>
  );
}

function CheckList({
  legend,
  field,
  options,
  values,
  onChange,
}: FieldsProps & {
  legend: string;
  field: ListKey;
  options: Record<string, string>;
}) {
  const selected = values[field];
  const toggle = (code: string) =>
    onChange({
      [field]: selected.includes(code)
        ? selected.filter((item) => item !== code)
        : [...selected, code],
    });
  return (
    <fieldset>
      <legend className="mb-1 font-medium text-sm">{legend}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {Object.entries(options).map(([code, text]) => (
          <label key={code} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={selected.includes(code)}
              onChange={() => toggle(code)}
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const ROTATION_LABELS: Record<string, string> = { yes: 'Sim', no: 'Não' };
const GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2';

function GastrostomyFields(props: FieldsProps) {
  const { values, onChange } = props;
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 font-semibold text-ink-3 text-xs uppercase">
        Gastrostomia
      </legend>
      <div className={GRID}>
        <SelectField
          {...props}
          label="Tipo de cateter"
          field="gastroCatheter"
          options={GASTROSTOMY_CATHETER_LABELS}
        />
        <NumberField {...props} label="Calibre (Fr)" field="gastroFrench" />
        <NumberField
          {...props}
          label="Volume do balão (ml)"
          field="gastroBalloonMl"
        />
        <NumberField
          {...props}
          label="Marca do anteparo externo (cm)"
          field="gastroBumperCm"
        />
        <SelectField
          {...props}
          label="Gira livre"
          field="gastroRotationFree"
          options={ROTATION_LABELS}
        />
        <label className="font-medium text-sm">
          Última troca do cateter
          <Input
            type="date"
            value={values.gastroLastChange}
            onChange={(e) => onChange({ gastroLastChange: e.target.value })}
            className="mt-1"
          />
        </label>
      </div>
    </fieldset>
  );
}

/** Alto débito em destaque, sem bloquear (§ 2.2). */
export function HighOutputAlert({ outputMl }: { outputMl: string }) {
  if (!outputMl || !isHighOutput(Number(outputMl))) {
    return null;
  }
  return (
    <p
      role="status"
      className="rounded bg-danger-soft px-3 py-2 text-danger text-sm"
    >
      Alto débito: mais de {HIGH_OUTPUT_ML} ml em 24 h. Avalie hidratação e
      eletrólitos.
    </p>
  );
}

/** Estomia, efluente e débito, equipamento, adjuvantes, cateter e autocuidado. Todos opcionais. */
export function StomaAssessmentFields({
  stomaType,
  ...props
}: FieldsProps & { stomaType: string | null }) {
  const { values } = props;
  return (
    <>
      <fieldset className="rounded-lg border border-border p-3">
        <legend className="px-1 font-semibold text-ink-3 text-xs uppercase">
          Estomia
        </legend>
        <div className={GRID}>
          <SelectField
            {...props}
            label="Cor da mucosa"
            field="stomaMucosaColor"
            options={STOMA_MUCOSA_COLOR_LABELS}
          />
          <SelectField
            {...props}
            label="Formato"
            field="stomaShape"
            options={STOMA_SHAPE_LABELS}
          />
          <NumberField
            {...props}
            label="Diâmetro (mm)"
            field="stomaDiameterMm"
          />
          <SelectField
            {...props}
            label="Altura"
            field="stomaHeight"
            options={STOMA_HEIGHT_LABELS}
          />
          <NumberField {...props} label="Altura (mm)" field="stomaHeightMm" />
          <SelectField
            {...props}
            label="Ângulo de drenagem"
            field="stomaDrainageAngle"
            options={STOMA_DRAINAGE_ANGLE_LABELS}
          />
          <SelectField
            {...props}
            label="Efluente"
            field="stomaEffluent"
            options={STOMA_EFFLUENT_LABELS}
          />
          <NumberField
            {...props}
            label="Débito em 24 h (ml)"
            field="stomaOutputMl"
          />
        </div>
      </fieldset>
      <HighOutputAlert outputMl={values.stomaOutputMl} />
      <fieldset className="rounded-lg border border-border p-3">
        <legend className="px-1 font-semibold text-ink-3 text-xs uppercase">
          Equipamento
        </legend>
        <div className={GRID}>
          <SelectField
            {...props}
            label="Peças"
            field="appliancePieces"
            options={APPLIANCE_PIECES_LABELS}
          />
          <SelectField
            {...props}
            label="Bolsa"
            field="applianceBag"
            options={APPLIANCE_BAG_LABELS}
          />
          <SelectField
            {...props}
            label="Placa"
            field="appliancePlate"
            options={APPLIANCE_PLATE_LABELS}
          />
          <SelectField
            {...props}
            label="Recorte"
            field="applianceCut"
            options={APPLIANCE_CUT_LABELS}
          />
          <NumberField
            {...props}
            label="Troca a cada (dias)"
            field="applianceChangeDays"
          />
          <SelectField
            {...props}
            label="Origem do equipamento"
            field="applianceSource"
            options={APPLIANCE_SOURCE_LABELS}
          />
        </div>
        <div className="mt-3">
          <CheckList
            {...props}
            legend="Adjuvantes em uso"
            field="stomaAdjuvants"
            options={STOMA_ADJUVANT_LABELS}
          />
        </div>
      </fieldset>
      {stomaType === 'gastrostomia' && <GastrostomyFields {...props} />}
      <CheckList
        {...props}
        legend="Autocuidado: o paciente ou cuidador já faz sozinho"
        field="stomaSelfCare"
        options={STOMA_SELF_CARE_LABELS}
      />
    </>
  );
}
