'use client';

import { Checkbox } from '@still-void/ui/react';
import { useState } from 'react';
import { TimeField } from '@/components/time-field';
import { fromTimeInput, toTimeInput } from '@/domain/scheduling/time-of-day';
import { isTime24h } from '@/lib/time-input';

export interface LunchBreakValue {
  startMinute: number;
  endMinute: number;
}

const DEFAULT_LUNCH: LunchBreakValue = { startMinute: 720, endMinute: 780 };

/** Hora pela metade ou inexistente ("12:75") vale 0, que a grade recusa ao salvar. */
const toMinute = (text: string): number =>
  isTime24h(text) ? fromTimeInput(text) : 0;

function LunchTimeField({
  label,
  minute,
  onChange,
}: {
  label: string;
  minute: number;
  onChange: (minute: number) => void;
}) {
  // O que se digita não cabe em minutos enquanto está pela metade.
  const [typed, setTyped] = useState(() => toTimeInput(minute));
  const text = toMinute(typed) === minute ? typed : toTimeInput(minute);

  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: o `<input>` está dentro do TimeField.
    <label className="font-medium text-sm">
      {label}
      <TimeField
        required
        value={text}
        onChange={(next) => {
          setTyped(next);
          onChange(toMinute(next));
        }}
        className="mt-1"
      />
    </label>
  );
}

/** Pausa de almoço da clínica: nenhum agendamento cai dentro dela. */
export function LunchBreakFields({
  value,
  onChange,
}: {
  value: LunchBreakValue | null;
  onChange: (value: LunchBreakValue | null) => void;
}) {
  return (
    <fieldset className="mt-4 max-w-md">
      <label className="flex items-center gap-2 font-medium text-sm">
        <Checkbox
          checked={value !== null}
          onChange={(e) => onChange(e.target.checked ? DEFAULT_LUNCH : null)}
        />
        Pausa para almoço
      </label>
      {value && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <LunchTimeField
            label="Início da pausa"
            minute={value.startMinute}
            onChange={(startMinute) => onChange({ ...value, startMinute })}
          />
          <LunchTimeField
            label="Fim da pausa"
            minute={value.endMinute}
            onChange={(endMinute) => onChange({ ...value, endMinute })}
          />
        </div>
      )}
    </fieldset>
  );
}
