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

const ileostomy: ConditionDto = {
  id: 'cond-ileo',
  patientId: 'pac-1',
  kind: 'stoma',
  title: 'Ileostomia QID',
  stomaType: 'ileostomia',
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

function renderSection(condition: ConditionDto = ileostomy) {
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

async function postedBody(fetchMock: ReturnType<typeof stubFetch>) {
  await waitFor(() => {
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'POST'),
    ).toBe(true);
  });
  const [, init] = fetchMock.mock.calls.find(
    ([, options]) => options?.method === 'POST',
  ) as [string, RequestInit];
  return JSON.parse(String(init.body));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Feature: avaliação de estomia completa (#960)', () => {
  it('Dado ileostomia, Quando preencher estomia, débito, equipamento, adjuvantes e autocuidado, Então envia tudo', async () => {
    const fetchMock = stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));

    expect(screen.queryByLabelText('Tipo de cateter')).toBeNull();
    fireEvent.change(screen.getByLabelText('Cor da mucosa'), {
      target: { value: 'bright_red' },
    });
    fireEvent.change(screen.getByLabelText('Diâmetro (mm)'), {
      target: { value: '30' },
    });
    fireEvent.change(screen.getByLabelText('Altura'), {
      target: { value: 'protruding' },
    });
    fireEvent.change(screen.getByLabelText('Débito em 24 h (ml)'), {
      target: { value: '1500' },
    });
    fireEvent.change(screen.getByLabelText('Placa'), {
      target: { value: 'convex' },
    });
    fireEvent.change(screen.getByLabelText('Troca a cada (dias)'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByLabelText('Pasta'));
    fireEvent.click(screen.getByLabelText('Cinto'));
    fireEvent.click(screen.getByLabelText('Pasta')); // desmarca
    fireEvent.click(screen.getByLabelText('Esvaziamento'));
    fireEvent.click(screen.getByText('Registrar avaliação'));

    expect(await postedBody(fetchMock)).toMatchObject({
      stomaMucosaColor: 'bright_red',
      stomaDiameterMm: 30,
      stomaHeight: 'protruding',
      stomaOutputMl: 1500,
      appliancePlate: 'convex',
      applianceChangeDays: 3,
      stomaAdjuvants: 'belt',
      stomaSelfCare: 'emptying',
    });
  });

  it('Dado débito acima de 1000 ml, Então alerta alto débito sem bloquear', () => {
    stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));

    fireEvent.change(screen.getByLabelText('Débito em 24 h (ml)'), {
      target: { value: '1000' },
    });
    expect(screen.queryByText(/Alto débito/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Débito em 24 h (ml)'), {
      target: { value: '1001' },
    });
    expect(
      screen.getByText(/Alto débito: mais de 1000 ml em 24 h/),
    ).toBeInTheDocument();
    expect(screen.getByText('Registrar avaliação')).not.toBeDisabled();
  });

  it('Dado gastrostomia, Então oferece o cateter e envia os campos dele', async () => {
    const fetchMock = stubFetch();
    renderSection({ ...ileostomy, stomaType: 'gastrostomia' });
    fireEvent.click(screen.getByText('+ Avaliação'));

    fireEvent.change(screen.getByLabelText('Tipo de cateter'), {
      target: { value: 'balloon_tube' },
    });
    fireEvent.change(screen.getByLabelText('Calibre (Fr)'), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByLabelText('Gira livre'), {
      target: { value: 'no' },
    });
    fireEvent.change(screen.getByLabelText('Última troca do cateter'), {
      target: { value: '2026-11-01' },
    });
    fireEvent.click(screen.getByText('Registrar avaliação'));

    expect(await postedBody(fetchMock)).toMatchObject({
      gastroCatheter: 'balloon_tube',
      gastroFrench: 20,
      gastroRotationFree: false,
      gastroLastChange: '2026-11-01',
    });
  });

  it('Dado os campos em branco, Então o corpo não os leva', async () => {
    const fetchMock = stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));
    fireEvent.click(screen.getByText('Registrar avaliação'));

    const body = await postedBody(fetchMock);
    expect(body).not.toHaveProperty('stomaOutputMl');
    expect(body).not.toHaveProperty('stomaAdjuvants');
  });

  it('Dado avaliação com alto débito, Quando ver a série, Então a linha mostra o resumo', async () => {
    stubFetch([
      {
        id: 'a1',
        conditionId: 'cond-ileo',
        lengthMm: null,
        widthMm: null,
        depthMm: null,
        areaMm2: null,
        tissueType: null,
        exudate: null,
        painScale: null,
        skinCondition: null,
        complications: null,
        complicationCodes: [],
        detScore: null,
        pushScore: null,
        stoma: { stomaEffluent: 'liquid', stomaOutputMl: 1500 },
        notes: null,
        createdAt: '2026-11-29T10:00:00.000Z',
      },
    ]);
    renderSection();
    fireEvent.click(screen.getByText('Ver avaliações'));

    expect(
      await screen.findByText('Fezes líquidas, Alto débito: 1500 ml/24 h'),
    ).toHaveClass('text-danger');
  });

  it('Dado avaliação de estomia, Quando ver a série, Então o resumo fica numa linha de largura total, fora de Complicações (#1058)', async () => {
    stubFetch([
      {
        id: 'a1',
        conditionId: 'cond-ileo',
        lengthMm: null,
        widthMm: null,
        depthMm: null,
        areaMm2: null,
        tissueType: null,
        exudate: null,
        painScale: null,
        skinCondition: null,
        complications: null,
        complicationCodes: [],
        detScore: null,
        pushScore: null,
        stoma: { stomaEffluent: 'liquid', stomaOutputMl: 800 },
        notes: null,
        createdAt: '2026-11-29T10:00:00.000Z',
      },
    ]);
    renderSection();
    fireEvent.click(screen.getByText('Ver avaliações'));

    const summary = await screen.findByText(
      'Fezes líquidas, débito 800 ml/24 h',
    );
    const cell = summary.closest('td');
    expect(cell).toHaveAttribute('colspan', '10');
    expect(cell).not.toHaveAttribute('data-label');
    expect(summary).not.toHaveClass('text-danger');
  });
});
