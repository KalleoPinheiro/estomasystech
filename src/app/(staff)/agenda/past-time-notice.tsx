import { clinicInstant } from '@/lib/clinic-calendar';

/** Avisa, sem impedir: registrar depois um atendimento já feito é legítimo (AGE-RN-33). */
export function PastTimeNotice({ date, time }: { date: string; time: string }) {
  // Hora pela metade vira data inválida, que nunca é "antes de agora".
  const isPast = clinicInstant(date, time).getTime() < Date.now();
  return (
    // `status`, e não `alert`: é aviso, e o erro de gravação continua sendo o único alerta.
    <div role="status" className="w-full">
      {isPast && (
        <p
          data-past-time
          className="rounded-lg bg-warning-soft px-3 py-2 text-warning text-xs"
        >
          Este horário já passou. Confira a data e a hora antes de gravar.
        </p>
      )}
    </div>
  );
}
