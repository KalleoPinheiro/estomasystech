'use client';

import { Input, NativeSelect } from '@still-void/ui/react';
import {
  type AnamnesisVascular,
  type AnamnesisVascularInput,
  classifyAbi,
  isAbiCompressionAlert,
  MAX_ABI,
  MIN_ABI,
  type PulseArtery,
} from '@/domain/clinical/anamnesis-vascular';
import {
  ABI_RANGE_LABELS,
  CAPILLARY_REFILL_LABELS,
  COMPARED_TEMPERATURE_LABELS,
  EDEMA_GRADE_LABELS,
  PULSE_STATUS_LABELS,
  SENSITIVITY_RESULT_LABELS,
} from '@/lib/anamnesis-labels';

export interface VascularFormValues {
  pulses: Record<PulseArtery, string>;
  comparedTemperature: string;
  capillaryRefill: string;
  abi: string;
  edema: string;
  sensitivity: {
    monofilament10g: string;
    tuningFork128Hz: string;
    thermal: string;
  };
}

export const EMPTY_VASCULAR: VascularFormValues = {
  pulses: {
    femoral: '',
    popliteal: '',
    posterior_tibial: '',
    dorsalis_pedis: '',
  },
  comparedTemperature: '',
  capillaryRefill: '',
  abi: '',
  edema: '',
  sensitivity: {
    monofilament10g: '',
    tuningFork128Hz: '',
    thermal: '',
  },
};

function toPulsesFormValues(
  pulses: AnamnesisVascular['pulses'],
): Record<PulseArtery, string> {
  return {
    femoral: pulses?.femoral ?? '',
    popliteal: pulses?.popliteal ?? '',
    posterior_tibial: pulses?.posterior_tibial ?? '',
    dorsalis_pedis: pulses?.dorsalis_pedis ?? '',
  };
}

function toSensitivityFormValues(
  sensitivity: AnamnesisVascular['sensitivity'],
): VascularFormValues['sensitivity'] {
  return {
    monofilament10g: sensitivity?.monofilament10g ?? '',
    tuningFork128Hz: sensitivity?.tuningFork128Hz ?? '',
    thermal: sensitivity?.thermal ?? '',
  };
}

export function toVascularFormValues(
  vascular: AnamnesisVascular | null | undefined,
): VascularFormValues {
  return {
    pulses: toPulsesFormValues(vascular?.pulses),
    comparedTemperature: vascular?.comparedTemperature ?? '',
    capillaryRefill: vascular?.capillaryRefill ?? '',
    abi: vascular?.abi !== undefined ? String(vascular.abi) : '',
    edema: vascular?.edema ?? '',
    sensitivity: toSensitivityFormValues(vascular?.sensitivity),
  };
}

function pickNonEmpty<K extends string>(
  record: Record<K, string>,
): Partial<Record<K, string>> | undefined {
  const entries = (Object.entries(record) as Array<[K, string]>).filter(
    ([, val]) => val !== '',
  );
  return entries.length > 0
    ? (Object.fromEntries(entries) as Partial<Record<K, string>>)
    : undefined;
}

function parseAbiField(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return undefined;
  }
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseVascularFormValues(
  values: VascularFormValues,
): AnamnesisVascularInput | undefined {
  const result: AnamnesisVascularInput = {};
  const pulses = pickNonEmpty(values.pulses);
  const sensitivity = pickNonEmpty(values.sensitivity);
  const abi = parseAbiField(values.abi);

  if (pulses !== undefined) result.pulses = pulses;
  if (values.comparedTemperature !== '') {
    result.comparedTemperature = values.comparedTemperature;
  }
  if (values.capillaryRefill !== '') {
    result.capillaryRefill = values.capillaryRefill;
  }
  if (abi !== undefined) result.abi = abi;
  if (values.edema !== '') result.edema = values.edema;
  if (sensitivity !== undefined) result.sensitivity = sensitivity;

  return Object.keys(result).length > 0 ? result : undefined;
}

function formatAbiPt(abi: number): string {
  return String(abi).replace('.', ',');
}

interface OptionSelectProps {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
}

function OptionSelect({ label, value, options, onChange }: OptionSelectProps) {
  return (
    <label className="block font-medium text-sm">
      {label}
      <NativeSelect
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full"
      >
        <option value="">Não informado</option>
        {Object.entries(options).map(([code, text]) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

function AbiReadout({ abi }: { abi: number | undefined }) {
  if (abi === undefined || abi < MIN_ABI || abi > MAX_ABI) {
    return null;
  }
  const range = classifyAbi(abi);
  const label = ABI_RANGE_LABELS[range];
  const text = `ITB ${formatAbiPt(abi)}: ${label}`;

  if (isAbiCompressionAlert(abi)) {
    return (
      <p
        role="status"
        className="mt-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning"
      >
        {text}
      </p>
    );
  }

  return (
    <p aria-live="polite" className="mt-2 text-ink-2 text-sm">
      {text}
    </p>
  );
}

interface AnamnesisVascularFieldsProps {
  vascular: VascularFormValues;
  onChange: (next: VascularFormValues) => void;
}

export function AnamnesisVascularFields({
  vascular,
  onChange,
}: AnamnesisVascularFieldsProps) {
  const parsedAbi = parseAbiField(vascular.abi);

  const updatePulse = (artery: PulseArtery, value: string) => {
    onChange({
      ...vascular,
      pulses: { ...vascular.pulses, [artery]: value },
    });
  };

  const updateSensitivity = (
    field: keyof VascularFormValues['sensitivity'],
    value: string,
  ) => {
    onChange({
      ...vascular,
      sensitivity: { ...vascular.sensitivity, [field]: value },
    });
  };

  return (
    <fieldset>
      <legend className="mb-2 font-medium text-sm">
        Exame vascular e sensitivo
      </legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <OptionSelect
          label="Pulso femoral"
          value={vascular.pulses.femoral}
          options={PULSE_STATUS_LABELS}
          onChange={(value) => updatePulse('femoral', value)}
        />
        <OptionSelect
          label="Pulso poplíteo"
          value={vascular.pulses.popliteal}
          options={PULSE_STATUS_LABELS}
          onChange={(value) => updatePulse('popliteal', value)}
        />
        <OptionSelect
          label="Pulso tibial posterior"
          value={vascular.pulses.posterior_tibial}
          options={PULSE_STATUS_LABELS}
          onChange={(value) => updatePulse('posterior_tibial', value)}
        />
        <OptionSelect
          label="Pulso pedioso"
          value={vascular.pulses.dorsalis_pedis}
          options={PULSE_STATUS_LABELS}
          onChange={(value) => updatePulse('dorsalis_pedis', value)}
        />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <OptionSelect
          label="Temperatura comparada"
          value={vascular.comparedTemperature}
          options={COMPARED_TEMPERATURE_LABELS}
          onChange={(comparedTemperature) =>
            onChange({ ...vascular, comparedTemperature })
          }
        />
        <OptionSelect
          label="TEC (enchimento capilar)"
          value={vascular.capillaryRefill}
          options={CAPILLARY_REFILL_LABELS}
          onChange={(capillaryRefill) =>
            onChange({ ...vascular, capillaryRefill })
          }
        />
        <label className="block font-medium text-sm">
          ITB (Índice Tornozelo-Braquial)
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            min={MIN_ABI}
            max={MAX_ABI}
            placeholder="Ex.: 1.0"
            value={vascular.abi}
            onChange={(e) => onChange({ ...vascular, abi: e.target.value })}
            className="mt-1 w-full"
          />
        </label>
        <OptionSelect
          label="Edema"
          value={vascular.edema}
          options={EDEMA_GRADE_LABELS}
          onChange={(edema) => onChange({ ...vascular, edema })}
        />
      </div>
      <AbiReadout abi={parsedAbi} />
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <OptionSelect
          label="Monofilamento 10 g"
          value={vascular.sensitivity.monofilament10g}
          options={SENSITIVITY_RESULT_LABELS}
          onChange={(value) => updateSensitivity('monofilament10g', value)}
        />
        <OptionSelect
          label="Diapasão 128 Hz"
          value={vascular.sensitivity.tuningFork128Hz}
          options={SENSITIVITY_RESULT_LABELS}
          onChange={(value) => updateSensitivity('tuningFork128Hz', value)}
        />
        <OptionSelect
          label="Sensibilidade térmica"
          value={vascular.sensitivity.thermal}
          options={SENSITIVITY_RESULT_LABELS}
          onChange={(value) => updateSensitivity('thermal', value)}
        />
      </div>
    </fieldset>
  );
}
