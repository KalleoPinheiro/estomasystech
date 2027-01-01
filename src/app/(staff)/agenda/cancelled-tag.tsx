import { APPOINTMENT_STATUS_LABELS } from '@/lib/format';

export const CANCELLED_LABEL = APPOINTMENT_STATUS_LABELS.cancelled;

/**
 * Selo da consulta cancelada na grade (AGE-FLT-02): situação em texto, além da
 * cor e do risco. Fora do nome acessível porque o botão já a traz no rótulo ou
 * no título. `inline-block` tira o selo do risco do texto em volta.
 */
export function CancelledTag() {
  return (
    <span aria-hidden="true" data-cancelled-tag>
      <span className="inline-block rounded border border-border bg-surface px-1 font-medium text-[11px] text-ink-2 leading-3.5">
        {CANCELLED_LABEL}
      </span>
    </span>
  );
}
