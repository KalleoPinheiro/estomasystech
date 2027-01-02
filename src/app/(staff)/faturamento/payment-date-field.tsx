import { Input } from '@still-void/ui/react';
import { useState } from 'react';
import { EARLIEST_PAYMENT_DAY } from '@/domain/billing/payment-date';
import { zonedDateKey, zonedInstant } from '@/domain/shared/time-zone';

/** Meio-dia do dia escolhido na clínica: a data não «volta» um dia em UTC. */
const toPaidAt = (day: string) =>
  zonedInstant(
    ...(day.split('-').map(Number) as [number, number, number]),
    12,
  ).toISOString();

const clinicToday = () => zonedDateKey(new Date());

/**
 * Dia do pagamento (DEV-272), com hoje preenchido. `paidAt` só existe quando o
 * dia não é hoje: sem ele o servidor grava o momento do registro. Por isso ele
 * é calculado na hora de confirmar: na janela aberta antes da meia-noite, o dia
 * mostrado já é ontem e precisa ir junto (DEV-275).
 */
export function usePaymentDate() {
  const [day, setDay] = useState(clinicToday);
  const today = clinicToday();
  const future = day > today;
  const tooOld = day !== '' && day < EARLIEST_PAYMENT_DAY;
  const valid = day !== '' && !future && !tooOld;
  const paidAt = (): [string?] =>
    valid && day !== clinicToday() ? [toPaidAt(day)] : [];
  return { today, day, setDay, future, tooOld, valid, paidAt };
}

export function PaymentDateField({
  date,
}: {
  date: ReturnType<typeof usePaymentDate>;
}) {
  // Digitar 2027 passa por 0002, 0020 e 0202: o aviso espera sair do campo.
  const [typing, setTyping] = useState(false);
  return (
    <>
      <label className="font-medium text-sm">
        Data do pagamento
        <Input
          type="date"
          required
          min={EARLIEST_PAYMENT_DAY}
          max={date.today}
          value={date.day}
          onChange={(e) => {
            setTyping(true);
            date.setDay(e.target.value);
          }}
          onBlur={() => setTyping(false)}
          className="mt-1"
        />
      </label>
      {date.future && (
        <p role="alert" className="text-danger text-xs">
          A data do pagamento não pode ser futura.
        </p>
      )}
      {date.tooOld && !typing && (
        <p role="alert" className="text-danger text-xs">
          Confira o ano: a data do pagamento deve ser a partir de 01/01/2000.
        </p>
      )}
    </>
  );
}
