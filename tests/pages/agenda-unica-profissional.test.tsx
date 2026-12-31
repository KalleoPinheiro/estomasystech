// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentForm } from '@/app/(staff)/agenda/appointment-form';

const PROF_A = { id: 'prof-a', fullName: 'Enf. Fictícia A', active: true };
const PROF_B = { id: 'prof-b', fullName: 'Enf. Fictícia B', active: true };

const renderForm = (
  professionals: { id: string; fullName: string; active: boolean }[],
  onSubmit = vi.fn().mockResolvedValue(undefined),
) => {
  render(
    <AppointmentForm
      professionals={professionals}
      defaultDate={new Date(2026, 6, 19)}
      defaultPatientId="pat-1"
      onSubmit={onSubmit}
    />,
  );
  return onSubmit;
};

const professionalField = () => screen.getByLabelText(/^Profissional/);

const submit = () => {
  fireEvent.change(screen.getByLabelText(/Procedimento \*/), {
    target: { value: 'Curativo' },
  });
  fireEvent.change(screen.getByLabelText(/Valor/), {
    target: { value: '100' },
  });
  fireEvent.click(screen.getByText('Agendar consulta'));
};

describe('Feature: nova consulta já vem com a única profissional ativa (DEV-256)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: true, data: [], error: null }),
            { headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('Dada uma única profissional ativa, Quando abrir o formulário, Então ela já vem selecionada e segue no envio', async () => {
    const onSubmit = renderForm([PROF_A]);

    expect(professionalField()).toHaveValue('prof-a');
    submit();
    await vi.waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ professionalId: 'prof-a' }),
      ),
    );
  });

  it('Dada a única profissional já selecionada, Quando escolher sem atribuição, Então a consulta segue sem profissional', async () => {
    const onSubmit = renderForm([PROF_A]);

    expect(professionalField()).toHaveValue('prof-a');
    fireEvent.change(professionalField(), { target: { value: '' } });
    submit();
    await vi.waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ professionalId: '' }),
      ),
    );
  });

  it('Dada uma ativa e uma inativa, Quando abrir o formulário, Então a ativa vem selecionada', () => {
    renderForm([{ ...PROF_B, active: false }, PROF_A]);

    expect(professionalField()).toHaveValue('prof-a');
  });

  it('Dadas duas profissionais ativas, Quando abrir o formulário, Então começa sem atribuição', () => {
    renderForm([PROF_A, PROF_B]);

    expect(professionalField()).toHaveValue('');
  });
});
