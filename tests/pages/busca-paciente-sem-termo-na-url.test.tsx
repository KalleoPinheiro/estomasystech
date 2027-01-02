// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PatientsClient } from '@/app/(staff)/pacientes/patients-client';
import { PatientPicker } from '@/components/patient-picker';
import { renderWithToast } from '../support/render-with-toast';

vi.mock('@/app/(staff)/pacientes/actions', () => ({ createPatient: vi.fn() }));

const patient = { id: 'p9', fullName: 'Beatriz Alves', active: true };

function stubSearch() {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => ({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      data: [patient],
      error: null,
      meta: { nextCursor: null },
    }),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Feature: nome do paciente fora da URL (DEV-269)', () => {
  it('Dado o seletor de paciente, Quando digita o nome, Então ele vai no corpo', async () => {
    const fetchMock = stubSearch();
    render(<PatientPicker value="" onChange={() => {}} label="Paciente" />);

    fireEvent.change(screen.getByLabelText('Paciente'), {
      target: { value: 'Beatriz' },
    });
    await screen.findByRole('button', { name: 'Beatriz Alves' });

    expect(fetchMock.mock.calls).toEqual([
      [
        '/api/patients/search',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ search: 'Beatriz', limit: 20 }),
        }),
      ],
    ]);
  });

  it('Dada a lista de Pacientes, Quando digita, Então busca a partir de 2 letras e com o termo no corpo', async () => {
    const fetchMock = stubSearch();
    renderWithToast(
      <PatientsClient
        initialPage={{ items: [], nextCursor: null }}
        partners={[]}
      />,
    );
    const input = screen.getByPlaceholderText(
      'Buscar por nome, email ou telefone…',
    );

    fireEvent.change(input, { target: { value: 'B' } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: ' Beatriz ' } });
    expect(await screen.findByText('Beatriz Alves')).toBeInTheDocument();
    expect(fetchMock.mock.calls).toEqual([
      [
        '/api/patients/search',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ search: 'Beatriz', limit: 100 }),
        }),
      ],
    ]);
  });
});
