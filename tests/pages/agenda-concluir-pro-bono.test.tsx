// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { AppointmentDetail } from '@/app/(staff)/agenda/appointment-detail';
import type { AppointmentDto } from '@/lib/dto';

afterEach(cleanup);

const consulta: AppointmentDto = {
  id: 'appt-1',
  patientId: 'pat-1',
  patientName: 'Paciente Sintético',
  startsAt: new Date(Date.now() + 86_400_000).toISOString(),
  endsAt: new Date(Date.now() + 86_400_000 + 3_600_000).toISOString(),
  procedure: 'Curativo',
  priceCents: 0,
  notes: null,
  status: 'confirmed',
  professionalId: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  cancelledLate: false,
};

const renderDetail = (priceCents: number) => {
  const onAction = vi.fn().mockResolvedValue(undefined);
  renderWithToast(
    <AppointmentDetail
      appointment={{ ...consulta, priceCents }}
      onAction={onAction}
      onReschedule={vi.fn()}
    />,
  );
  return onAction;
};

describe('Feature: concluir consulta pro bono na agenda (DEV-257)', () => {
  it('Dado consulta de valor zero, Quando abrir o detalhe, Então o botão não promete fatura e conclui', async () => {
    const onAction = renderDetail(0);

    expect(screen.queryByText('Concluir + faturar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));

    await waitFor(() =>
      expect(onAction).toHaveBeenCalledWith('complete', null),
    );
  });

  it('Dado consulta de um centavo, Quando abrir o detalhe, Então o botão segue «Concluir + faturar»', () => {
    renderDetail(1);

    expect(
      screen.getByRole('button', { name: 'Concluir + faturar' }),
    ).toBeInTheDocument();
  });
});
