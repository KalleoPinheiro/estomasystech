// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import {
  AddGoalForm,
  CarePlanGoalsSection,
} from '@/app/(staff)/pacientes/[id]/care-plan-goals-section';
import type { CarePlanGoalDto } from '@/lib/dto';

const plan = vi.hoisted(() => ({ add: vi.fn(), mark: vi.fn() }));
const query = vi.hoisted(() => ({
  data: undefined as CarePlanGoalDto[] | undefined,
  error: null as string | null,
  refresh: vi.fn(),
}));

vi.mock('@/app/(staff)/pacientes/[id]/actions/plano-cuidados', () => ({
  addCarePlanGoal: plan.add,
  setCarePlanGoalAchieved: plan.mark,
}));
vi.mock('@/lib/use-api-query', () => ({
  useApiQuery: () => query,
}));

const ok = (data: unknown) => Promise.resolve({ success: true, data });
const fail = (error: string) => Promise.resolve({ success: false, error });

const goal = (over: Partial<CarePlanGoalDto> = {}): CarePlanGoalDto => ({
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
  query.data = undefined;
  query.error = null;
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('Feature: metas na ficha (PRO-RN-56)', () => {
  it('Dado plano sem metas, Quando abrir, Então diz que não há metas', () => {
    query.data = [];
    renderWithToast(
      <CarePlanGoalsSection planId="p1" isActive hasCondition={false} />,
    );
    expect(screen.getByText('Nenhuma meta definida.')).toBeInTheDocument();
  });

  it('Dado erro ao carregar, Quando abrir, Então mostra o erro', () => {
    query.error = 'Falha ao carregar';
    renderWithToast(
      <CarePlanGoalsSection planId="p1" isActive hasCondition={false} />,
    );
    expect(screen.getByText('Falha ao carregar')).toBeInTheDocument();
  });

  it('Dado metas, Quando abrir, Então mostra nível, situação, prazo e o resumo da área', () => {
    query.data = [
      goal(),
      goal({
        id: 'g2',
        kind: 'area',
        description: null,
        status: 'prazo-vencido',
        area: {
          baselineMm2: 400,
          baselineAt: '2026-11-28T12:00:00.000Z',
          reductionPercent: 30,
          targetMm2: 280,
          latestMm2: null,
        },
      }),
    ];
    const { container } = renderWithToast(
      <CarePlanGoalsSection planId="p1" isActive hasCondition />,
    );
    expect(screen.getByText('Zero vazamento')).toBeInTheDocument();
    expect(
      screen.getByText('Reduzir 30% da área: de 4 cm² para 2,8 cm²'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Prazo: 15/12/2026')).toHaveLength(2);
    expect(screen.getByText('Prazo vencido')).toBeInTheDocument();
    expect(
      [...container.querySelectorAll('[data-goal-status]')].map((li) =>
        li.getAttribute('data-goal-status'),
      ),
    ).toEqual(['em-andamento', 'prazo-vencido']);
    // Só a meta escrita tem o botão.
    expect(
      screen.getAllByRole('button', { name: 'Marcar como atingida' }),
    ).toHaveLength(1);
  });

  it('Dado meta escrita, Quando marcar e reabrir, Então envia e recarrega; erro vira aviso', async () => {
    query.data = [goal()];
    plan.mark
      .mockReturnValueOnce(ok({}))
      .mockReturnValueOnce(fail('Sem acesso'));
    renderWithToast(
      <CarePlanGoalsSection planId="p1" isActive hasCondition={false} />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Marcar como atingida' }),
    );
    await waitFor(() => expect(query.refresh).toHaveBeenCalledTimes(1));
    expect(plan.mark).toHaveBeenCalledWith({
      id: 'p1',
      goalId: 'g1',
      achieved: true,
    });

    query.data = [
      goal({ achievedAt: '2026-12-01T12:00:00.000Z', status: 'atingida' }),
    ];
    cleanup();
    renderWithToast(
      <CarePlanGoalsSection planId="p1" isActive hasCondition={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir meta' }));
    expect(await screen.findByText('Sem acesso')).toBeInTheDocument();
    expect(plan.mark).toHaveBeenLastCalledWith({
      id: 'p1',
      goalId: 'g1',
      achieved: false,
    });
  });

  it('Dado plano encerrado, Quando abrir, Então não oferece nova meta nem marcar', () => {
    query.data = [goal()];
    renderWithToast(
      <CarePlanGoalsSection
        planId="p1"
        isActive={false}
        hasCondition={false}
      />,
    );
    expect(screen.queryByRole('button', { name: '+ Meta' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Marcar como atingida' }),
    ).toBeNull();
  });

  it('Dado plano ativo, Quando clicar em + Meta e salvar, Então o formulário fecha e a lista recarrega', async () => {
    query.data = [];
    plan.add.mockReturnValue(ok({}));
    renderWithToast(
      <CarePlanGoalsSection planId="p1" isActive hasCondition={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Meta' }));
    fireEvent.change(screen.getByLabelText('Meta'), {
      target: { value: 'Zero vazamento' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    await waitFor(() => expect(query.refresh).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Salvar meta' })).toBeNull();
  });
});

describe('Feature: formulário da meta (PRO-RN-56)', () => {
  it('Dado plano sem ferida, Quando abrir, Então só há meta escrita e o prazo segue o nível', () => {
    renderWithToast(
      <AddGoalForm planId="p1" hasCondition={false} onSaved={vi.fn()} />,
    );
    expect(screen.queryByText('Reduzir a área da ferida')).toBeNull();
    const deadline = screen.getByLabelText('Prazo');
    expect(deadline).toHaveValue('2026-12-15');
    fireEvent.click(
      screen.getByRole('radio', { name: 'Transição e treino (15 a 45 dias)' }),
    );
    expect(deadline).toHaveValue('2027-01-14');
    fireEvent.click(
      screen.getByRole('radio', { name: 'Reabilitação (acima de 45 dias)' }),
    );
    expect(deadline).toHaveValue('2027-01-29');
  });

  it('Dado meta escrita, Quando salvar, Então envia nível, texto e prazo sem percentual', async () => {
    plan.add.mockReturnValue(ok({}));
    const onSaved = vi.fn();
    renderWithToast(
      <AddGoalForm planId="p1" hasCondition={false} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByLabelText('Meta'), {
      target: { value: '  Zero vazamento ' },
    });
    fireEvent.change(screen.getByLabelText('Prazo'), {
      target: { value: '2026-12-10' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(plan.add).toHaveBeenCalledWith({
      id: 'p1',
      body: {
        level: 'seguranca',
        kind: 'livre',
        description: 'Zero vazamento',
        deadline: '2026-12-10',
      },
    });
  });

  it('Dado plano com ferida, Quando escolher meta de área, Então sugere 30% em 4 semanas e envia o percentual', async () => {
    plan.add.mockReturnValue(ok({}));
    const onSaved = vi.fn();
    renderWithToast(<AddGoalForm planId="p1" hasCondition onSaved={onSaved} />);
    fireEvent.click(
      screen.getByRole('radio', { name: 'Reduzir a área da ferida' }),
    );
    expect(screen.getByLabelText('Prazo')).toHaveValue('2026-12-28');
    const percent = screen.getByLabelText(/Reduzir a área em/);
    expect(percent).toHaveValue(30);
    fireEvent.change(percent, { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(plan.add).toHaveBeenCalledWith({
      id: 'p1',
      body: {
        level: 'transicao',
        kind: 'area',
        description: null,
        deadline: '2026-12-28',
        reductionPercent: 40,
      },
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Meta escrita' }));
    expect(screen.getByLabelText('Prazo')).toHaveValue('2026-12-15');
  });

  it('Dado erro do servidor, Quando salvar, Então mostra a mensagem e não fecha', async () => {
    plan.add.mockReturnValue(
      fail(
        'Meta de área precisa de uma avaliação com comprimento e largura medidos',
      ),
    );
    const onSaved = vi.fn();
    renderWithToast(<AddGoalForm planId="p1" hasCondition onSaved={onSaved} />);
    fireEvent.click(
      screen.getByRole('radio', { name: 'Reduzir a área da ferida' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    expect(
      await screen.findByText(
        'Meta de área precisa de uma avaliação com comprimento e largura medidos',
      ),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
