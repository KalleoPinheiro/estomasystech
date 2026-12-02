// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgendaPeriod } from '@/app/(staff)/agenda/agenda-period';
import { CalendarGrid } from '@/app/(staff)/agenda/calendar-grid';
import { PeriodNav } from '@/app/(staff)/agenda/period-nav';
import { StatusFilter } from '@/app/(staff)/agenda/status-filter';

afterEach(cleanup);

const COUNTS = {
  scheduled: 3,
  confirmed: 1,
  completed: 0,
  cancelled: 4,
  no_show: 2,
};

const makePeriod = (view: AgendaPeriod['view'] = 'month'): AgendaPeriod => ({
  view,
  setView: vi.fn(),
  monthDate: new Date(2026, 9, 1),
  weekStart: new Date(2026, 9, 18),
  dayDate: new Date(2026, 9, 22),
  from: new Date(2026, 9, 1),
  to: new Date(2026, 10, 1),
  closuresFrom: '2026-09-24',
  closuresTo: '2026-11-07',
  label: 'Outubro de 2026',
  shift: vi.fn(),
});

describe('Feature: Apresentação neutra e compacta dos filtros da agenda (#974)', () => {
  it('StatusFilter: chip ativo usa superfície neutra sem accent e inativo usa borda/fundo transparentes', () => {
    render(
      <StatusFilter
        selected={['scheduled']}
        counts={COUNTS}
        onToggle={vi.fn()}
      />,
    );

    const activeChip = screen.getByRole('button', {
      name: 'Agendada, 3 consultas',
    });
    expect(activeChip.className).toContain('bg-surface-2');
    expect(activeChip.className).toContain('border-border-strong');
    expect(activeChip.className).toContain('text-ink');
    expect(activeChip.className).not.toContain('border-accent');
    expect(activeChip.className).not.toContain('bg-accent-soft');

    const inactiveChip = screen.getByRole('button', {
      name: 'Cancelada, 4 consultas',
    });
    expect(inactiveChip.className).toContain('border-transparent');
    expect(inactiveChip.className).toContain('bg-transparent');
    expect(inactiveChip.className).toContain('text-ink-3');
  });

  it('PeriodNav: seletor de visão usa cápsula segmentada neutra sem sv-btn--accent e botões compactos em desktop', () => {
    render(<PeriodNav period={makePeriod('month')} compact={false} />);

    const group = screen.getByRole('group', { name: 'Visão da agenda' });
    expect(group.className).toContain('bg-surface-2');

    const activeView = screen.getByRole('button', { name: 'Mês' });
    expect(activeView.className).toContain('bg-surface');
    expect(activeView.className).toContain('text-ink');
    expect(activeView.className).not.toContain('sv-btn--accent');
    expect(activeView.className).toContain('md:h-7');

    const prevButton = screen.getByRole('button', { name: 'Mês anterior' });
    const nextButton = screen.getByRole('button', { name: 'Próximo mês' });
    expect(prevButton.className).toContain('md:h-8');
    expect(nextButton.className).toContain('md:h-8');
  });

  it('CalendarGrid: remove legenda duplicada dos 5 status acima da grade e preserva Sem desfecho (já passou)', () => {
    render(
      <CalendarGrid
        monthDate={new Date(2026, 9, 1)}
        appointments={[]}
        onDayClick={vi.fn()}
        onAppointmentClick={vi.fn()}
      />,
    );

    expect(screen.getByText(/Sem desfecho \(já passou\)/)).toBeInTheDocument();
    for (const label of [
      'Agendada',
      'Confirmada',
      'Concluída',
      'Cancelada',
      'Faltou',
    ]) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });
});
