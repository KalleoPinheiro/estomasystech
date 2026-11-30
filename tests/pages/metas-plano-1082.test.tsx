// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { AddGoalForm } from '@/app/(staff)/pacientes/[id]/care-plan-goals-section';

const plan = vi.hoisted(() => ({ add: vi.fn(), mark: vi.fn() }));

vi.mock('@/app/(staff)/pacientes/[id]/actions/plano-cuidados', () => ({
  addCarePlanGoal: plan.add,
  setCarePlanGoalAchieved: plan.mark,
}));

const ok = (data: unknown) => Promise.resolve({ success: true, data });

const radio = (name: string) => screen.getByRole('radio', { name });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('Feature: nível da meta de área acompanha o prazo (#1082)', () => {
  it('Dado meta de área, Quando abrir, Então vem em transição com 4 semanas', () => {
    renderWithToast(<AddGoalForm planId="p1" hasCondition onSaved={vi.fn()} />);
    fireEvent.click(radio('Reduzir a área da ferida'));
    expect(screen.getByLabelText('Prazo')).toHaveValue('2026-12-28');
    expect(radio('Transição e treino (15 a 45 dias)')).toBeChecked();
  });

  it('Dado meta de área, Quando trocar o prazo, Então o nível se ajusta às faixas e é enviado', async () => {
    plan.add.mockReturnValue(ok({}));
    const onSaved = vi.fn();
    renderWithToast(<AddGoalForm planId="p1" hasCondition onSaved={onSaved} />);
    fireEvent.click(radio('Reduzir a área da ferida'));
    const deadline = screen.getByLabelText('Prazo');

    fireEvent.change(deadline, { target: { value: '2026-12-15' } });
    expect(radio('Segurança (até 15 dias)')).toBeChecked();
    fireEvent.change(deadline, { target: { value: '2027-01-15' } });
    expect(radio('Reabilitação (acima de 45 dias)')).toBeChecked();
    fireEvent.change(deadline, { target: { value: '' } });
    expect(radio('Reabilitação (acima de 45 dias)')).toBeChecked();
    fireEvent.change(deadline, { target: { value: '2027-01-14' } });
    expect(radio('Transição e treino (15 a 45 dias)')).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(plan.add).toHaveBeenCalledWith({
      id: 'p1',
      body: {
        level: 'transicao',
        kind: 'area',
        description: null,
        deadline: '2027-01-14',
        reductionPercent: 30,
      },
    });
  });

  it('Dado meta de área, Quando escolher um nível, Então o prazo vai para a referência dele', () => {
    renderWithToast(<AddGoalForm planId="p1" hasCondition onSaved={vi.fn()} />);
    fireEvent.click(radio('Reduzir a área da ferida'));
    fireEvent.click(radio('Reabilitação (acima de 45 dias)'));
    expect(screen.getByLabelText('Prazo')).toHaveValue('2027-01-29');
    expect(radio('Reabilitação (acima de 45 dias)')).toBeChecked();
  });

  it('Dado meta escrita, Quando trocar o prazo, Então o nível escolhido fica', () => {
    renderWithToast(
      <AddGoalForm planId="p1" hasCondition={false} onSaved={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Prazo'), {
      target: { value: '2027-03-01' },
    });
    expect(radio('Segurança (até 15 dias)')).toBeChecked();
  });
});
