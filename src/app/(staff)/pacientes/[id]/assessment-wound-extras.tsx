'use client';

import { Button, Input, NativeSelect } from '@still-void/ui/react';
import { useEffect, useRef } from 'react';
import {
  classificationsFor,
  infectionScreen,
  infectionScreenWarnings,
} from '@/domain/clinical/wound-assessment-extras';
import {
  BIOFILM_SIGN_LABELS,
  PERIWOUND_SKIN_LABELS,
  WOUND_CLASSIFICATION_LABELS,
} from '@/lib/format';

/** Campos do modelo da clínica na avaliação de ferida (#959, 2ª parte). */
export interface WoundExtrasValues {
  woundClassification: string;
  tunnelDepthMm: string;
  tunnelClock: string;
  periwoundSkin: string[];
  painAtDressing: string;
  biofilmSigns: string[];
}

export const EMPTY_WOUND_EXTRAS: WoundExtrasValues = {
  woundClassification: '',
  tunnelDepthMm: '',
  tunnelClock: '',
  periwoundSkin: [],
  painAtDressing: '',
  biofilmSigns: [],
};

/**
 * Corpo enviado ao servidor, só com o que foi preenchido: a avaliação sem esses campos segue
 * com o corpo de antes. O domínio confere os códigos.
 */
export function toWoundExtrasPayload(values: WoundExtrasValues) {
  const payload = {
    woundClassification: values.woundClassification || null,
    tunnelDepthMm: values.tunnelDepthMm ? Number(values.tunnelDepthMm) : null,
    tunnelClock: values.tunnelClock ? Number(values.tunnelClock) : null,
    periwoundSkin: values.periwoundSkin.join(',') || null,
    painAtDressing: values.painAtDressing
      ? Number(values.painAtDressing)
      : null,
    biofilmSigns: values.biofilmSigns.join(',') || null,
  };
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value != null),
  );
}

const CLOCK_HOURS = Array.from({ length: 12 }, (_, index) => String(index + 1));

interface ChipGroupProps {
  legend: string;
  options: Record<string, string>;
  selected: string[];
  onToggle: (code: string) => void;
}

/** Marcação múltipla em pílulas, como os sinais de infecção. */
function ChipGroup({ legend, options, selected, onToggle }: ChipGroupProps) {
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className="px-1 font-semibold text-ink-3 text-xs uppercase">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(options).map(([code, label]) => (
          <Button
            key={code}
            type="button"
            aria-pressed={selected.includes(code)}
            onClick={() => onToggle(code)}
            className={`rounded-full px-2.5 py-1 font-medium text-xs ${
              selected.includes(code)
                ? 'border border-accent bg-accent-soft text-accent-ink'
                : 'border border-border-strong text-ink-2 hover:bg-surface-2'
            }`}
            variant="outline"
          >
            {label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

const toggle = (list: string[], code: string) =>
  list.includes(code) ? list.filter((c) => c !== code) : [...list, code];

/** Rola sem animação quando a pessoa pediu menos movimento no sistema. */
const scrollBehavior = (): ScrollBehavior =>
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';

/**
 * Triagem de infecção pelos sinais marcados: sistêmico manda encaminhar, NERDS e STONEES orientam.
 * Fica logo abaixo dos sinais e, quando o aviso aparece ou muda, rola o mínimo para ficar à vista:
 * no celular o sinal marcado no fim da lista deixava o "encaminhe agora" fora da tela (#1046).
 * O foco fica no sinal marcado; `role="alert"` anuncia o texto ao leitor de tela.
 */
export function InfectionScreenAlert({ signs }: { signs: string[] }) {
  const warnings = infectionScreenWarnings(infectionScreen(signs.join(',')));
  const ref = useRef<HTMLDivElement>(null);
  const key = warnings.join('|');
  // biome-ignore lint/correctness/useExhaustiveDependencies: rola de novo só quando o texto do aviso muda
  useEffect(() => {
    ref.current?.scrollIntoView?.({
      block: 'nearest',
      behavior: scrollBehavior(),
    });
  }, [key]);
  if (warnings.length === 0) {
    return null;
  }
  return (
    <div
      ref={ref}
      role="alert"
      className="mt-3 rounded bg-danger-soft px-3 py-2 text-danger text-sm"
    >
      {warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
    </div>
  );
}

interface WoundExtrasFieldsProps {
  etiology: string | null | undefined;
  values: WoundExtrasValues;
  onChange: (patch: Partial<WoundExtrasValues>) => void;
}

/** Classificação (quando a etiologia tem escala), túnel, pele adjacente e biofilme. */
export function WoundExtrasFields({
  etiology,
  values,
  onChange,
}: WoundExtrasFieldsProps) {
  const classifications = classificationsFor(etiology);
  return (
    <>
      {classifications.length > 0 && (
        <label className="font-medium text-sm">
          Classificação
          <NativeSelect
            value={values.woundClassification}
            onChange={(e) => onChange({ woundClassification: e.target.value })}
            className="mt-1"
          >
            <option value="">—</option>
            {classifications.map((code) => (
              <option key={code} value={code}>
                {WOUND_CLASSIFICATION_LABELS[code] ?? code}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="font-medium text-sm">
          Túnel (mm)
          <Input
            type="number"
            min="0"
            value={values.tunnelDepthMm}
            onChange={(e) => onChange({ tunnelDepthMm: e.target.value })}
            className="mt-1"
          />
        </label>
        <label className="font-medium text-sm">
          Posição do túnel (horas do relógio)
          <NativeSelect
            value={values.tunnelClock}
            onChange={(e) => onChange({ tunnelClock: e.target.value })}
            className="mt-1"
          >
            <option value="">—</option>
            {CLOCK_HOURS.map((hour) => (
              <option key={hour} value={hour}>
                {hour}h
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <ChipGroup
        legend="Pele adjacente (10 a 20 cm da borda)"
        options={PERIWOUND_SKIN_LABELS}
        selected={values.periwoundSkin}
        onToggle={(code) =>
          onChange({ periwoundSkin: toggle(values.periwoundSkin, code) })
        }
      />
      <ChipGroup
        legend="Biofilme: sinal direto e indiretos"
        options={BIOFILM_SIGN_LABELS}
        selected={values.biofilmSigns}
        onToggle={(code) =>
          onChange({ biofilmSigns: toggle(values.biofilmSigns, code) })
        }
      />
    </>
  );
}

/** Dor durante o curativo, ao lado da dor em repouso. */
export function PainAtDressingField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="font-medium text-sm">
      Dor no curativo (0–10)
      <Input
        type="number"
        min="0"
        max="10"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1"
      />
    </label>
  );
}
