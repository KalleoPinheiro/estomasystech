// @vitest-environment jsdom

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { EvolutionsSection } from '@/app/(staff)/pacientes/[id]/evolutions-section';
import type { DressingAppointmentOptionDto } from '@/lib/dto';

const { addEvolutionNote } = vi.hoisted(() => ({
  addEvolutionNote: vi.fn(),
}));
vi.mock('@/app/(staff)/pacientes/[id]/actions/prontuario', () => ({
  addEvolutionNote,
}));

const appointments: DressingAppointmentOptionDto[] = [
  { id: 'con-2', startsAt: '2026-11-29T12:00:00.000Z', procedure: 'Curativo' },
  { id: 'con-1', startsAt: '2026-11-28T12:00:00.000Z', procedure: 'Curativo' },
];

const render = (options?: DressingAppointmentOptionDto[]) => {
  const onSaved = vi.fn();
  renderWithToast(
    <EvolutionsSection
      patientId="pac-1"
      evolutions={[]}
      professionals={[]}
      error={null}
      isLoading={false}
      onSaved={onSaved}
      onRetry={vi.fn()}
      onDirtyChange={vi.fn()}
      appointments={options}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '+ Nova evolução' }));
  return { onSaved };
};

const fillAndSubmit = () => {
  fireEvent.change(screen.getByLabelText(/S — Subjetivo/), {
    target: { value: 'Dor leve' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar evolução' }));
};

afterEach(() => {
  addEvolutionNote.mockReset();
});

describe('Feature: evolução ligada à consulta (#1031)', () => {
  it('Dado consultas de hoje ou passadas, Quando abre a nova evolução, Então a mais recente vem escolhida e vai no registro', async () => {
    addEvolutionNote.mockResolvedValue({
      success: true,
      data: { id: 'e1' },
      error: null,
    });
    const { onSaved } = render(appointments);

    expect((screen.getByLabelText('Consulta') as HTMLSelectElement).value).toBe(
      'con-2',
    );
    fillAndSubmit();

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(addEvolutionNote).toHaveBeenCalledWith({
      patientId: 'pac-1',
      body: expect.objectContaining({
        appointmentId: 'con-2',
        subjective: 'Dor leve',
      }),
    });
  });

  it('Dado a evolução avulsa escolhida, Quando registra, Então vai sem consulta', async () => {
    addEvolutionNote.mockResolvedValue({
      success: true,
      data: { id: 'e1' },
      error: null,
    });
    const { onSaved } = render(appointments);

    fireEvent.change(screen.getByLabelText('Consulta'), {
      target: { value: '' },
    });
    fillAndSubmit();

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(addEvolutionNote.mock.calls[0]?.[0].body).not.toHaveProperty(
      'appointmentId',
    );
  });

  it('Dado paciente sem consulta de hoje ou passada, Quando abre a nova evolução, Então não há seletor e a evolução segue avulsa', () => {
    render([]);

    expect(screen.queryByLabelText('Consulta')).toBeNull();
    expect(screen.getByLabelText(/S — Subjetivo/)).toBeTruthy();
  });
});
