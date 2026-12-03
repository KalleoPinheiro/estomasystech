'use client';

import { Button, Checkbox, Input, Textarea } from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useEffect, useState } from 'react';
import {
  DraftRecoveredAlert,
  ErrorAlert,
  LoadingIndicator,
} from '@/components/feedback';
import { SafeForm } from '@/components/safe-form';
import {
  ANAMNESIS_COMORBIDITIES,
  type AnamnesisComorbidity,
  type AnamnesisStructured,
  HEALING_DELAY_MEDICATIONS,
  type HealingDelayMedication,
  MAX_CANCER_TREATMENT_LENGTH,
  normalizeAnamnesisStructured,
} from '@/domain/clinical/anamnesis-structured';
import { unwrapAction } from '@/lib/action-result';
import {
  ANAMNESIS_COMORBIDITY_LABELS,
  HEALING_DELAY_MEDICATION_LABELS,
} from '@/lib/anamnesis-labels';
import { isSessionExpiredError } from '@/lib/client';
import type { AnamnesisDto } from '@/lib/dto';
import { useSessionDraft } from '@/lib/use-session-draft';
import { saveAnamnesis } from './actions/cadastro';
import {
  AnamnesisNutritionFields,
  EMPTY_NUTRITION,
  type NutritionFormValues,
  parseNutritionFormValues,
  toNutritionFormValues,
} from './anamnesis-nutrition-fields';
import {
  AnamnesisVascularFields,
  EMPTY_VASCULAR,
  parseVascularFormValues,
  toVascularFormValues,
  type VascularFormValues,
} from './anamnesis-vascular-fields';

interface AnamnesisSectionProps {
  patientId: string;
  anamnesis: AnamnesisDto | null;
  /** Erro ao *carregar* a anamnese — distinto de "sem histórico" (issue #65). */
  error: string | null;
  isLoading: boolean;
  onSaved: () => void;
  onRetry: () => void;
  /** Reporta se há alteração não salva — troca de aba pede confirmação (issue #66). */
  onDirtyChange: (dirty: boolean) => void;
}

const FIELDS = [
  {
    key: 'comorbidities',
    label: 'Comorbidades',
    placeholder: 'Ex.: Diabetes tipo 2, HAS',
  },
  {
    key: 'allergies',
    label: 'Alergias',
    placeholder: 'Ex.: adesivo hidrocoloide, látex',
  },
  {
    key: 'medications',
    label: 'Medicações em uso',
    placeholder: 'Ex.: Metformina 850mg 2x/dia',
  },
  {
    key: 'surgicalHistory',
    label: 'Histórico cirúrgico',
    placeholder: 'Ex.: Colectomia (2024)',
  },
  { key: 'notes', label: 'Observações', placeholder: '' },
] as const;

type FieldKey = (typeof FIELDS)[number]['key'];

interface StructuredValues {
  comorbidities: AnamnesisComorbidity[];
  renalDialysis: boolean;
  cancerTreatment: string;
  healingDelayMedications: HealingDelayMedication[];
  nutrition: NutritionFormValues;
  vascular: VascularFormValues;
}

type AnamnesisFormValues = Record<FieldKey, string> & {
  structured: StructuredValues;
};

const EMPTY_STRUCTURED: StructuredValues = {
  comorbidities: [],
  renalDialysis: false,
  cancerTreatment: '',
  healingDelayMedications: [],
  nutrition: EMPTY_NUTRITION,
  vascular: EMPTY_VASCULAR,
};

const toStructuredValues = (
  structured: AnamnesisStructured | null | undefined,
): StructuredValues => ({
  comorbidities: structured?.comorbidities ?? [],
  renalDialysis: structured?.renalDialysis ?? false,
  cancerTreatment: structured?.cancerTreatment ?? '',
  healingDelayMedications: structured?.healingDelayMedications ?? [],
  nutrition: toNutritionFormValues(structured?.nutrition),
  vascular: toVascularFormValues(structured?.vascular),
});

const toFormValues = (anamnesis: AnamnesisDto | null): AnamnesisFormValues => {
  const entries = FIELDS.map((field) => [
    field.key,
    anamnesis ? anamnesis[field.key] : '',
  ]);
  return {
    ...(Object.fromEntries(entries) as Record<FieldKey, string>),
    structured: toStructuredValues(anamnesis?.structured),
  };
};

function toggleCode<T extends string>(
  current: readonly T[],
  code: T,
  checked: boolean,
  canonical: readonly T[],
): T[] {
  const next = new Set(current);
  if (checked) {
    next.add(code);
  } else {
    next.delete(code);
  }
  return canonical.filter((item) => next.has(item));
}

function structuredKey(s: StructuredValues): string {
  return JSON.stringify({
    c: s.comorbidities,
    d: s.comorbidities.includes('renal') && s.renalDialysis,
    t: s.comorbidities.includes('cancer') ? s.cancerTreatment.trim() : '',
    m: s.healingDelayMedications,
    n: parseNutritionFormValues(s.nutrition) ?? null,
    v: parseVascularFormValues(s.vascular) ?? null,
  });
}

function toSaveBody(values: AnamnesisFormValues, hadStructured: boolean) {
  const normalized = normalizeAnamnesisStructured({
    comorbidities: values.structured.comorbidities,
    renalDialysis: values.structured.renalDialysis,
    cancerTreatment: values.structured.cancerTreatment,
    healingDelayMedications: values.structured.healingDelayMedications,
    nutrition: parseNutritionFormValues(values.structured.nutrition),
    vascular: parseVascularFormValues(values.structured.vascular),
  });
  const textEntries = FIELDS.map((field) => [field.key, values[field.key]]);
  const base = Object.fromEntries(textEntries) as Record<FieldKey, string>;
  return normalized !== null || hadStructured
    ? { ...base, structured: normalized }
    : base;
}

function mergeRestoredVascular(
  vascular: Partial<VascularFormValues> | undefined,
): VascularFormValues {
  return {
    pulses: {
      ...EMPTY_VASCULAR.pulses,
      ...vascular?.pulses,
    },
    comparedTemperature: vascular?.comparedTemperature ?? '',
    capillaryRefill: vascular?.capillaryRefill ?? '',
    abi: vascular?.abi ?? '',
    edema: vascular?.edema ?? '',
    sensitivity: {
      ...EMPTY_VASCULAR.sensitivity,
      ...vascular?.sensitivity,
    },
  };
}

function mergeRestoredStructured(
  restored: Partial<AnamnesisFormValues>,
  fallback: StructuredValues,
): StructuredValues {
  if (!restored.structured) {
    return fallback;
  }
  return {
    ...EMPTY_STRUCTURED,
    ...restored.structured,
    nutrition: {
      ...EMPTY_NUTRITION,
      ...restored.structured.nutrition,
    },
    vascular: mergeRestoredVascular(restored.structured.vascular),
  };
}

interface StructuredChecklistProps {
  structured: StructuredValues;
  onChange: (next: StructuredValues) => void;
}

function ComorbiditiesChecklist({
  structured,
  onChange,
}: StructuredChecklistProps) {
  const hasRenal = structured.comorbidities.includes('renal');
  const hasCancer = structured.comorbidities.includes('cancer');

  const handleToggle = (code: AnamnesisComorbidity, checked: boolean) => {
    const comorbidities = toggleCode(
      structured.comorbidities,
      code,
      checked,
      ANAMNESIS_COMORBIDITIES,
    );
    onChange({
      ...structured,
      comorbidities,
      renalDialysis: comorbidities.includes('renal')
        ? structured.renalDialysis
        : false,
      cancerTreatment: comorbidities.includes('cancer')
        ? structured.cancerTreatment
        : '',
    });
  };

  return (
    <fieldset>
      <legend className="mb-2 font-medium text-sm">
        Comorbidades (lista estruturada)
      </legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ANAMNESIS_COMORBIDITIES.map((code) => (
          <label
            key={code}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-2 text-sm lg:min-h-0"
          >
            <Checkbox
              checked={structured.comorbidities.includes(code)}
              onChange={(e) => handleToggle(code, e.target.checked)}
            />
            {ANAMNESIS_COMORBIDITY_LABELS[code]}
          </label>
        ))}
      </div>
      {hasRenal && (
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm lg:min-h-0">
          <Checkbox
            checked={structured.renalDialysis}
            onChange={(e) =>
              onChange({ ...structured, renalDialysis: e.target.checked })
            }
          />
          Em diálise
        </label>
      )}
      {hasCancer && (
        <label className="mt-2 block font-medium text-sm">
          Tratamento oncológico (opcional)
          <Input
            value={structured.cancerTreatment}
            maxLength={MAX_CANCER_TREATMENT_LENGTH}
            placeholder="Ex.: Quimioterapia em curso"
            onChange={(e) =>
              onChange({ ...structured, cancerTreatment: e.target.value })
            }
            className="mt-1 w-full"
          />
        </label>
      )}
    </fieldset>
  );
}

function HealingMedicationsChecklist({
  structured,
  onChange,
}: StructuredChecklistProps) {
  const handleToggle = (code: HealingDelayMedication, checked: boolean) => {
    const healingDelayMedications = toggleCode(
      structured.healingDelayMedications,
      code,
      checked,
      HEALING_DELAY_MEDICATIONS,
    );
    onChange({ ...structured, healingDelayMedications });
  };

  return (
    <fieldset>
      <legend className="mb-2 font-medium text-sm">
        Medicamentos que atrasam a cicatrização
      </legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {HEALING_DELAY_MEDICATIONS.map((code) => (
          <label
            key={code}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-2 text-sm lg:min-h-0"
          >
            <Checkbox
              checked={structured.healingDelayMedications.includes(code)}
              onChange={(e) => handleToggle(code, e.target.checked)}
            />
            {HEALING_DELAY_MEDICATION_LABELS[code]}
          </label>
        ))}
      </div>
      {structured.healingDelayMedications.length > 0 && (
        <p
          role="status"
          className="mt-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning"
        >
          Uso de medicamento que pode retardar a cicatrização
        </p>
      )}
    </fieldset>
  );
}

export function AnamnesisSection({
  patientId,
  anamnesis,
  error,
  isLoading,
  onSaved,
  onRetry,
  onDirtyChange,
}: AnamnesisSectionProps) {
  const { toast } = useToast();
  const [values, setValues] = useState<AnamnesisFormValues>(() =>
    toFormValues(anamnesis),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Anamnese não se perde se a sessão expirar no salvamento (#207). Só
  // restaura com a anamnese carregada: a seção remonta quando ela chega.
  const draft = useSessionDraft<Partial<AnamnesisFormValues>>(
    `anamnesis:${patientId}`,
    (restored) =>
      setValues((prev) => ({
        ...prev,
        ...restored,
        structured: mergeRestoredStructured(restored, prev.structured),
      })),
    !isLoading && !error,
  );

  const baseline = toFormValues(anamnesis);
  const isDirty =
    FIELDS.some((field) => values[field.key] !== baseline[field.key]) ||
    structuredKey(values.structured) !== structuredKey(baseline.structured);
  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleStructuredChange = (structured: StructuredValues) => {
    setValues((prev) => ({ ...prev, structured }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const body = toSaveBody(values, Boolean(anamnesis?.structured));
      await unwrapAction(saveAnamnesis({ patientId, body }));
      toast({ description: 'Anamnese salva', variant: 'success' });
      draft.dismiss();
      onSaved();
    } catch (err) {
      if (isSessionExpiredError(err)) draft.stash(values);
      setFormError(
        err instanceof Error ? err.message : 'Erro ao salvar anamnese',
      );
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <LoadingIndicator />;
  if (error) return <ErrorAlert message={error} onRetry={onRetry} />;

  return (
    <SafeForm onSubmit={handleSubmit} className="flex flex-col gap-4">
      {draft.recovered && <DraftRecoveredAlert action="salve" />}
      {formError && <ErrorAlert message={formError} />}
      <ComorbiditiesChecklist
        structured={values.structured}
        onChange={handleStructuredChange}
      />
      <HealingMedicationsChecklist
        structured={values.structured}
        onChange={handleStructuredChange}
      />
      <AnamnesisNutritionFields
        nutrition={values.structured.nutrition}
        onChange={(nutrition) =>
          handleStructuredChange({ ...values.structured, nutrition })
        }
      />
      <AnamnesisVascularFields
        vascular={values.structured.vascular}
        onChange={(vascular) =>
          handleStructuredChange({ ...values.structured, vascular })
        }
      />
      {FIELDS.map((field) => (
        <label key={field.key} className="font-medium text-sm">
          {field.label}
          <Textarea
            rows={2}
            value={values[field.key]}
            placeholder={field.placeholder}
            onChange={(e) =>
              setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
            }
            className="mt-1 w-full"
          />
        </label>
      ))}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={saving} variant="accent">
          {saving ? 'Salvando…' : 'Salvar anamnese'}
        </Button>
      </div>
    </SafeForm>
  );
}
