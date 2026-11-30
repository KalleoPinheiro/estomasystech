// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CarePlanGoalsPrint } from '@/components/care-plan-goals-print';
import type { CarePlanGoalDto } from '@/lib/dto';

afterEach(cleanup);

const goal = (over: Partial<CarePlanGoalDto>): CarePlanGoalDto => ({
  id: 'g1',
  level: 'seguranca',
  kind: 'livre',
  description: 'Zero vazamento',
  deadline: '2026-12-15',
  achievedAt: null,
  status: 'em-andamento',
  createdAt: '2026-11-30T12:00:00.000Z',
  ...over,
});

describe('Feature: metas no plano impresso (PRO-RN-56)', () => {
  it('Dado plano sem metas, Quando imprimir, Então a seção não aparece', () => {
    const { container } = render(<CarePlanGoalsPrint goals={[]} />);
    expect(container.querySelector('[data-goals]')).toBeNull();
  });

  it('Dado metas escrita e de área, Quando imprimir, Então mostra nível, meta, prazo e situação', () => {
    const { container } = render(
      <CarePlanGoalsPrint
        goals={[
          goal({}),
          goal({
            id: 'g2',
            level: 'transicao',
            kind: 'area',
            description: null,
            status: 'atingida',
            area: {
              baselineMm2: 400,
              baselineAt: '2026-11-28T12:00:00.000Z',
              reductionPercent: 30,
              targetMm2: 280,
              latestMm2: 250,
            },
          }),
        ]}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Metas' })).toBeInTheDocument();
    const items = [...container.querySelectorAll('li')].map(
      (li) => li.textContent,
    );
    expect(items).toEqual([
      'Segurança (até 15 dias): Zero vazamento (prazo 15/12/2026; em andamento)',
      'Transição e treino (15 a 45 dias): Reduzir 30% da área: de 4 cm² para 2,8 cm² · última medida 2,5 cm² (prazo 15/12/2026; atingida)',
    ]);
  });
});
