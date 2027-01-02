'use client';

import { Input } from '@still-void/ui/react';
import {
  completeTime24h,
  maskTime24h,
  TIME_24H_PATTERN,
} from '@/lib/time-input';

/**
 * Campo de hora sempre em 24h. O `<input type="time">` segue o idioma do
 * aparelho e mostra AM/PM em navegador fora do pt-BR; aqui o que se vê é o que
 * se grava. O rótulo vem de fora, como nos demais campos, ou por `aria-label`.
 */
export function TimeField({
  value,
  onChange,
  required,
  disabled,
  className,
  'aria-label': ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  return (
    <Input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="HH:mm"
      title="Hora em 24h, de 00:00 a 23:59"
      pattern={TIME_24H_PATTERN}
      size={5}
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(maskTime24h(e.target.value))}
      onBlur={() => {
        // Só passar pelo campo não é escolher a hora.
        const completed = completeTime24h(value);
        if (completed !== value) onChange(completed);
      }}
      className={className}
    />
  );
}
