// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { ConditionsSection } from '@/app/(staff)/pacientes/[id]/conditions-section';
import type { ConditionDto } from '@/lib/dto';

vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/prontuario',
  async () => (await import('../support/ficha-actions-via-fetch')).prontuario,
);

const baseWound: ConditionDto = {
  id: 'cond-1',
  patientId: 'pac-1',
  kind: 'wound',
  title: 'Úlcera perna E',
  stomaType: null,
  startedAt: null,
  notes: null,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function stubFetch() {
  const fetchMock = vi.fn(
    async (_url: string, init?: RequestInit) =>
      new Response(
        JSON.stringify({
          success: true,
          data: init?.method === 'POST' ? { ...baseWound, id: 'novo' } : [],
          error: null,
        }),
        { status: 200 },
      ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderSection(conditions: ConditionDto[]) {
  renderWithToast(
    <ConditionsSection
      patientId="pac-1"
      conditions={conditions}
      error={null}
      isLoading={false}
      onChanged={() => undefined}
      onRetry={() => undefined}
    />,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Feature: perfil da ferida na nova condição (#959)', () => {
  it('Dado ferida com perfil preenchido, Quando criar, Então envia etiologia, cronicidade e recidiva', async () => {
    const fetchMock = stubFetch();
    renderSection([]);

    fireEvent.click(screen.getByText('+ Nova condição'));
    expect(screen.queryByLabelText('Etiologia')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Tipo \*/), {
      target: { value: 'wound' },
    });
    fireEvent.change(screen.getByLabelText(/Descrição\/localização/), {
      target: { value: 'Úlcera perna E' },
    });
    fireEvent.change(screen.getByLabelText('Etiologia'), {
      target: { value: 'venous' },
    });
    fireEvent.change(screen.getByLabelText('Aguda ou crônica'), {
      target: { value: 'chronic' },
    });
    fireEvent.click(screen.getByLabelText(/Recidiva/));
    fireEvent.click(screen.getByText('Criar condição'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/patients/pac-1/conditions',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            kind: 'wound',
            title: 'Úlcera perna E',
            stomaType: null,
            startedAt: null,
            notes: null,
            etiology: 'venous',
            chronicity: 'chronic',
            recurrent: true,
          }),
        }),
      );
    });
  });

  it('Dado aguda com início há mais de 90 dias, Então avisa para conferir sem bloquear', () => {
    stubFetch();
    renderSection([]);

    fireEvent.click(screen.getByText('+ Nova condição'));
    fireEvent.change(screen.getByLabelText(/Tipo \*/), {
      target: { value: 'wound' },
    });
    fireEvent.change(screen.getByLabelText(/Início/), {
      target: { value: '2020-01-01' },
    });
    fireEvent.change(screen.getByLabelText('Aguda ou crônica'), {
      target: { value: 'acute' },
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'A lesão tem mais de 90 dias; confira se não é crônica.',
    );
    expect(screen.getByText('Criar condição')).not.toBeDisabled();
  });

  it('Dado duas feridas com perfil, Então a lista mostra o número e o resumo de cada uma', () => {
    stubFetch();
    renderSection([
      {
        ...baseWound,
        etiology: 'pressure_injury',
        chronicity: 'chronic',
        recurrent: true,
      },
      {
        ...baseWound,
        id: 'cond-2',
        title: 'Sacral',
        createdAt: '2026-02-01T00:00:00.000Z',
      },
    ]);

    expect(screen.getByText('Ferida 1')).toBeInTheDocument();
    expect(screen.getByText('Ferida 2')).toBeInTheDocument();
    expect(
      screen.getByText(/Lesão por pressão · Crônica · Recidiva/),
    ).toBeInTheDocument();
  });
});
