'use client';

import { Button, Icon } from '@still-void/ui/react';
import type { AgendaPeriod, AgendaView } from './agenda-period';

const VIEWS: { value: AgendaView; label: string }[] = [
  { value: 'month', label: 'Mês' },
  { value: 'week', label: 'Semana' },
  { value: 'day', label: 'Dia' },
];

/** Navegação do período (anterior, rótulo, próximo) e a escolha da visão: mês/semana/dia no desktop, mês/dia no celular. */
export function PeriodNav({
  period,
  compact,
}: {
  period: AgendaPeriod;
  /**
   * Celular, depois da hidratação: sem a visão semanal (7 colunas não cabem); a
   * visão Dia é uma coluna só. Antes dela o servidor não sabe a largura, então
   * o botão vem escondido por CSS abaixo de `md` e some de vez aqui (#551).
   */
  compact: boolean;
}) {
  const unit = {
    month: { prev: 'Mês anterior', next: 'Próximo mês' },
    week: { prev: 'Semana anterior', next: 'Próxima semana' },
    day: { prev: 'Dia anterior', next: 'Próximo dia' },
  }[period.view];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        onClick={() => period.shift(-1)}
        aria-label={unit.prev}
        variant="outline"
        className="hover:bg-surface-2 md:h-8 md:w-8 md:p-0"
      >
        <Icon name="chevron-left" />
      </Button>
      <span className="min-w-48 flex-1 text-center font-semibold text-base md:flex-none md:text-lg">
        {period.label}
      </span>
      <Button
        type="button"
        onClick={() => period.shift(1)}
        aria-label={unit.next}
        variant="outline"
        className="hover:bg-surface-2 md:h-8 md:w-8 md:p-0"
      >
        <Icon name="chevron-right" />
      </Button>
      <fieldset
        className="m-0 inline-flex min-w-0 items-center gap-0.5 rounded-lg border border-border bg-surface-2 p-0.5"
        aria-label="Visão da agenda"
      >
        {VIEWS.filter((option) => !(compact && option.value === 'week')).map(
          (option) => {
            const active = period.view === option.value;
            return (
              <span
                key={option.value}
                className={
                  option.value === 'week'
                    ? 'hidden md:inline-flex'
                    : 'inline-flex'
                }
              >
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-pressed={active}
                  onClick={() => period.setView(option.value)}
                  className={`rounded-md md:h-7 md:px-2.5 ${
                    active
                      ? 'bg-surface text-ink shadow-xs hover:bg-surface'
                      : 'bg-transparent text-ink-2 hover:text-ink'
                  }`}
                >
                  {option.label}
                </Button>
              </span>
            );
          },
        )}
      </fieldset>
    </div>
  );
}
