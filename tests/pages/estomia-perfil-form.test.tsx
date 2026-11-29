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

const baseStoma: ConditionDto = {
  id: 'cond-1',
  patientId: 'pac-1',
  kind: 'stoma',
  title: 'Colostomia QIE',
  stomaType: 'colostomia',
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
          data: init?.method === 'POST' ? { ...baseStoma, id: 'novo' } : [],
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

describe('Feature: perfil da estomia na nova condição (#960)', () => {
  it('Dado estomia com cirurgia e perfil, Quando criar, Então envia o perfil', async () => {
    const fetchMock = stubFetch();
    renderSection([]);

    fireEvent.click(screen.getByText('+ Nova condição'));
    expect(
      screen.getByLabelText('Início (data da cirurgia)'),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tipo de estomia/), {
      target: { value: 'gastrostomia' },
    });
    fireEvent.change(screen.getByLabelText(/Descrição\/localização/), {
      target: { value: 'Gastrostomia endoscópica' },
    });
    fireEvent.change(screen.getByLabelText('Cirurgia'), {
      target: { value: 'elective' },
    });
    fireEvent.change(screen.getByLabelText('Demarcação pré-operatória'), {
      target: { value: 'no' },
    });
    fireEvent.change(screen.getByLabelText('Temporária ou definitiva'), {
      target: { value: 'permanent' },
    });
    fireEvent.change(screen.getByLabelText('Construção'), {
      target: { value: 'end' },
    });
    fireEvent.change(screen.getByLabelText('Quadrante'), {
      target: { value: 'left_upper' },
    });
    fireEvent.click(screen.getByText('Criar condição'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/patients/pac-1/conditions',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            kind: 'stoma',
            title: 'Gastrostomia endoscópica',
            stomaType: 'gastrostomia',
            startedAt: null,
            notes: null,
            surgeryUrgency: 'elective',
            preopMarking: false,
            permanence: 'permanent',
            construction: 'end',
            quadrant: 'left_upper',
          }),
        }),
      );
    });
  });

  it('Dado demarcação marcada como sim, Então envia verdadeiro', async () => {
    const fetchMock = stubFetch();
    renderSection([]);

    fireEvent.click(screen.getByText('+ Nova condição'));
    fireEvent.change(screen.getByLabelText(/Descrição\/localização/), {
      target: { value: 'Colostomia' },
    });
    fireEvent.change(screen.getByLabelText('Demarcação pré-operatória'), {
      target: { value: 'yes' },
    });
    fireEvent.click(screen.getByText('Criar condição'));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([, init]) => init?.method === 'POST',
      );
      expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
        preopMarking: true,
      });
    });
  });

  it('Dado ferida, Então o perfil da estomia não aparece', () => {
    stubFetch();
    renderSection([]);

    fireEvent.click(screen.getByText('+ Nova condição'));
    fireEvent.change(screen.getByLabelText(/Tipo \*/), {
      target: { value: 'wound' },
    });
    expect(screen.queryByLabelText('Quadrante')).toBeNull();
    expect(
      screen.getByLabelText('Início (cirurgia/lesão)'),
    ).toBeInTheDocument();
  });

  it('Dado estomia com perfil, Então a lista mostra o resumo', () => {
    stubFetch();
    renderSection([
      {
        ...baseStoma,
        permanence: 'temporary',
        construction: 'loop',
        quadrant: 'right_lower',
      },
    ]);

    expect(
      screen.getByText(/Temporária · Em alça · Quadrante inferior direito/),
    ).toBeInTheDocument();
  });
});
