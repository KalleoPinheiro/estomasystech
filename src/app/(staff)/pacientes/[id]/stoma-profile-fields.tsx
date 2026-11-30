import { NativeSelect } from '@still-void/ui/react';
import {
  STOMA_CONSTRUCTION_LABELS,
  STOMA_PERMANENCE_LABELS,
  STOMA_QUADRANT_LABELS,
  STOMA_SURGERY_URGENCY_LABELS,
} from '@/lib/format';

/** Perfil da estomia no formulário de nova condição (#960). */
export interface StomaProfileValues {
  surgeryUrgency: string;
  /** '' sem resposta, 'yes' ou 'no': a falta de resposta não vira "não". */
  preopMarking: string;
  permanence: string;
  construction: string;
  quadrant: string;
}

export const EMPTY_STOMA_PROFILE: StomaProfileValues = {
  surgeryUrgency: '',
  preopMarking: '',
  permanence: '',
  construction: '',
  quadrant: '',
};

/** Corpo enviado ao servidor, só com o que foi preenchido. O `zod` da ação valida os códigos. */
export function toStomaProfilePayload(values: StomaProfileValues) {
  return {
    ...(values.surgeryUrgency ? { surgeryUrgency: values.surgeryUrgency } : {}),
    ...(values.preopMarking
      ? { preopMarking: values.preopMarking === 'yes' }
      : {}),
    ...(values.permanence ? { permanence: values.permanence } : {}),
    ...(values.construction ? { construction: values.construction } : {}),
    ...(values.quadrant ? { quadrant: values.quadrant } : {}),
  };
}

const MARKING_LABELS: Record<string, string> = { yes: 'Sim', no: 'Não' };

interface FieldProps {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
}

function SelectField({ label, value, options, onChange }: FieldProps) {
  return (
    <label className="font-medium text-sm">
      {label}
      <NativeSelect
        value={value}
        onChange={(e) => onChange(e.target.value)}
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

interface StomaProfileFieldsProps {
  values: StomaProfileValues;
  onChange: (patch: Partial<StomaProfileValues>) => void;
}

/** Cirurgia de confecção e perfil da estomia. Todos opcionais. */
export function StomaProfileFields({
  values,
  onChange,
}: StomaProfileFieldsProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <SelectField
        label="Cirurgia"
        value={values.surgeryUrgency}
        options={STOMA_SURGERY_URGENCY_LABELS}
        onChange={(surgeryUrgency) => onChange({ surgeryUrgency })}
      />
      <SelectField
        label="Demarcação pré-operatória"
        value={values.preopMarking}
        options={MARKING_LABELS}
        onChange={(preopMarking) => onChange({ preopMarking })}
      />
      <SelectField
        label="Temporária ou definitiva"
        value={values.permanence}
        options={STOMA_PERMANENCE_LABELS}
        onChange={(permanence) => onChange({ permanence })}
      />
      <SelectField
        label="Construção"
        value={values.construction}
        options={STOMA_CONSTRUCTION_LABELS}
        onChange={(construction) => onChange({ construction })}
      />
      <SelectField
        label="Quadrante"
        value={values.quadrant}
        options={STOMA_QUADRANT_LABELS}
        onChange={(quadrant) => onChange({ quadrant })}
      />
    </div>
  );
}
