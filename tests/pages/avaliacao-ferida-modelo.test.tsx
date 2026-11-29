// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { ConditionsSection } from '@/app/(staff)/pacientes/[id]/conditions-section';
import type { AssessmentDto, ConditionDto } from '@/lib/dto';

vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/prontuario',
  async () => (await import('../support/ficha-actions-via-fetch')).prontuario,
);

const wound: ConditionDto = {
  id: 'cond-lp',
  patientId: 'pac-1',
  kind: 'wound',
  title: 'Sacral',
  stomaType: null,
  etiology: 'pressure_injury',
  startedAt: null,
  notes: null,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function stubFetch(history: AssessmentDto[] = []) {
  const fetchMock = vi.fn(
    async (_url: string, init?: RequestInit) =>
      new Response(
        JSON.stringify({
          success: true,
          data: init?.method === 'POST' ? history[0] : history,
          error: null,
        }),
        { status: 200 },
      ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderSection(condition: ConditionDto = wound) {
  renderWithToast(
    <ConditionsSection
      patientId="pac-1"
      conditions={[condition]}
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

describe('Feature: avaliação de ferida com o modelo da clínica (#959)', () => {
  it('Dado LP, Quando preencher os campos novos, Então envia classificação, túnel, pele, dor no curativo e biofilme', async () => {
    const fetchMock = stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));

    fireEvent.change(screen.getByLabelText('Classificação'), {
      target: { value: 'stage_3' },
    });
    fireEvent.change(screen.getByLabelText('Túnel (mm)'), {
      target: { value: '15' },
    });
    fireEvent.change(screen.getByLabelText(/Posição do túnel/), {
      target: { value: '12' },
    });
    fireEvent.click(screen.getByText('Maceração'));
    fireEvent.click(screen.getByText('Endurecimento'));
    fireEvent.click(screen.getByText('Endurecimento')); // desmarca
    fireEvent.click(screen.getByText('Esfacelo que se refaz rápido'));
    fireEvent.change(screen.getByLabelText('Dor no curativo (0–10)'), {
      target: { value: '6' },
    });
    fireEvent.click(screen.getByText('Registrar avaliação'));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([, options]) => options?.method === 'POST'),
      ).toBe(true);
    });
    const [, init] = fetchMock.mock.calls.find(
      ([, options]) => options?.method === 'POST',
    ) as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      woundClassification: 'stage_3',
      tunnelDepthMm: 15,
      tunnelClock: 12,
      periwoundSkin: 'maceration',
      painAtDressing: 6,
      biofilmSigns: 'slough_reforms',
    });
  });

  it('Dado os campos novos em branco, Então o corpo não os leva', async () => {
    const fetchMock = stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));
    fireEvent.click(screen.getByText('Registrar avaliação'));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([, options]) => options?.method === 'POST'),
      ).toBe(true);
    });
    const [, init] = fetchMock.mock.calls.find(
      ([, options]) => options?.method === 'POST',
    ) as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body).not.toHaveProperty('woundClassification');
    expect(body).not.toHaveProperty('painAtDressing');
  });

  it('Dado ferida sem etiologia com escala, Então não oferece classificação', () => {
    stubFetch();
    renderSection({ ...wound, etiology: 'venous' });
    fireEvent.click(screen.getByText('+ Avaliação'));

    expect(screen.queryByLabelText('Classificação')).toBeNull();
    expect(screen.getByLabelText('Túnel (mm)')).toBeInTheDocument();
  });

  it('Dado letargia e três letras de STONEES, Então alerta encaminhar e infecção profunda', () => {
    stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));

    fireEvent.click(screen.getByText('Letargia'));
    fireEvent.click(screen.getByText('Toque ósseo (sonda chega ao osso)'));
    fireEvent.click(screen.getByText('Aumento do tamanho'));
    fireEvent.click(screen.getByText('Calor local'));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Sinal sistêmico de infecção: encaminhe o paciente para avaliação médica agora.',
    );
    expect(alert).toHaveTextContent('3 sinais de STONEES');
  });

  it('Dado avaliação com os campos novos, Quando ver a série, Então a linha mostra o resumo', async () => {
    stubFetch([
      {
        id: 'a1',
        conditionId: 'cond-lp',
        lengthMm: 30,
        widthMm: 20,
        depthMm: 5,
        areaMm2: 600,
        tissueType: null,
        exudate: null,
        painScale: 2,
        skinCondition: null,
        complications: null,
        complicationCodes: [],
        detScore: null,
        pushScore: null,
        woundClassification: 'stage_3',
        painAtDressing: 6,
        notes: null,
        createdAt: '2026-11-29T10:00:00.000Z',
      },
    ]);
    renderSection();
    fireEvent.click(screen.getByText('Ver avaliações'));

    expect(
      await screen.findByText('Estágio 3 · Dor no curativo 6/10'),
    ).toBeInTheDocument();
  });
});
