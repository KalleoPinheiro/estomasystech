import { Input } from '@still-void/ui/react';
import { useState } from 'react';
import { zonedDateKey, zonedInstant } from '@/domain/shared/time-zone';

/** Meio-dia do dia escolhido na clínica: a data não «volta» um dia em UTC. */
const toPaidAt = (day: string) =>
  zonedInstant(
    ...(day.split('-').map(Number) as [number, number, number]),
    12,
  ).toISOString();

/**
 * Dia do pagamento (DEV-272), com hoje preenchido. `paidAt` só existe quando o
 * dia não é hoje: sem ele o servidor grava o momento do registro, como antes.
 */
export function usePaymentDate() {
  const [today] = useState(() => zonedDateKey(new Date()));
  const [day, setDay] = useState(today);
  const future = day > today;
  const valid = day !== '' && !future;
  const paidAt: [string?] = valid && day !== today ? [toPaidAt(day)] : [];
  return { today, day, setDay, future, valid, paidAt };
}

export function PaymentDateField({
  date,
}: {
  date: ReturnType<typeof usePaymentDate>;
}) {
  return (
    <>
      <label className="font-medium text-sm">
        Data do pagamento
        <Input
          type="date"
          required
          max={date.today}
          value={date.day}
          onChange={(e) => date.setDay(e.target.value)}
          className="mt-1"
        />
      </label>
      {date.future && (
        <p role="alert" className="text-danger text-xs">
          A data do pagamento não pode ser futura.
        </p>
      )}
    </>
  );
}
