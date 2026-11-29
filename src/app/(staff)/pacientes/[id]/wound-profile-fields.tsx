import { Checkbox, NativeSelect } from '@still-void/ui/react';
import {
  chronicityWarning,
  evolutionDays,
} from '@/domain/clinical/wound-profile';
import { WOUND_CHRONICITY_LABELS, WOUND_ETIOLOGY_LABELS } from '@/lib/format';

/** Perfil da ferida no formulário de nova condição (#959). */
export interface WoundProfileValues {
  etiology: string;
  chronicity: string;
  recurrent: boolean;
}

export const EMPTY_WOUND_PROFILE: WoundProfileValues = {
  etiology: '',
  chronicity: '',
  recurrent: false,
};

/**
 * Corpo enviado ao servidor, só com o que foi preenchido: a ferida sem perfil segue com o corpo
 * de antes. O `zod` da ação valida os códigos.
 */
export function toWoundProfilePayload(values: WoundProfileValues) {
  return {
    ...(values.etiology ? { etiology: values.etiology } : {}),
    ...(values.chronicity ? { chronicity: values.chronicity } : {}),
    ...(values.recurrent ? { recurrent: true } : {}),
  };
}

interface WoundProfileFieldsProps {
  values: WoundProfileValues;
  /** Data de início digitada (yyyy-mm-dd), para o aviso de cronicidade. */
  startedAt: string;
  onChange: (patch: Partial<WoundProfileValues>) => void;
}

function OptionList({ options }: { options: Record<string, string> }) {
  return (
    <>
      <option value="">—</option>
      {Object.entries(options).map(([code, label]) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </>
  );
}

/** Etiologia, aguda ou crônica e recidiva. Todos opcionais. */
export function WoundProfileFields({
  values,
  startedAt,
  onChange,
}: WoundProfileFieldsProps) {
  const days = evolutionDays(
    startedAt ? new Date(startedAt) : null,
    new Date(),
  );
  const warning = chronicityWarning(values.chronicity, days);
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="font-medium text-sm">
          Etiologia
          <NativeSelect
            value={values.etiology}
            onChange={(e) => onChange({ etiology: e.target.value })}
            className="mt-1"
          >
            <OptionList options={WOUND_ETIOLOGY_LABELS} />
          </NativeSelect>
        </label>
        <label className="font-medium text-sm">
          Aguda ou crônica
          <NativeSelect
            value={values.chronicity}
            onChange={(e) => onChange({ chronicity: e.target.value })}
            className="mt-1"
          >
            <OptionList options={WOUND_CHRONICITY_LABELS} />
          </NativeSelect>
        </label>
      </div>
      <label className="flex items-center gap-2 font-medium text-sm">
        <Checkbox
          checked={values.recurrent}
          onChange={(e) => onChange({ recurrent: e.target.checked })}
        />
        Recidiva (a ferida já cicatrizou antes e reabriu)
      </label>
      {warning && (
        <p
          role="status"
          className="rounded bg-warning-soft px-3 py-2 text-sm text-warning"
        >
          {warning}
        </p>
      )}
    </>
  );
}
