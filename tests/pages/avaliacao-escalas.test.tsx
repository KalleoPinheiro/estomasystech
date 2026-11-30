// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { ConditionsSection } from '@/app/(staff)/pacientes/[id]/conditions-section';
import { ScalesTable } from '@/app/documentos/relatorio/[conditionId]/scales-table';
import type { AssessmentDto, ConditionDto } from '@/lib/dto';

vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/prontuario',
  async () => (await import('../support/ficha-actions-via-fetch')).prontuario,
);

const wound: ConditionDto = {
  id: 'cond-lpp',
  patientId: 'pac-1',
  kind: 'wound',
  title: 'LPP sacral',
  stomaType: null,
  startedAt: null,
  notes: null,
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const stoma: ConditionDto = {
  ...wound,
  id: 'cond-colo',
  kind: 'stoma',
  title: 'Colostomia',
  stomaType: 'colostomia',
};

const baseAssessment: AssessmentDto = {
  id: 'a1',
  conditionId: 'cond-lpp',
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
  pushScore: 9,
  notes: null,
  createdAt: '2026-11-29T10:00:00.000Z',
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

const BRADEN_LABELS = [
  'Percepção sensorial',
  'Umidade',
  'Atividade',
  'Mobilidade',
  'Nutrição',
  'Fricção e cisalhamento',
];

const RESVECH_LABELS = [
  'Dimensão da lesão',
  'Tecidos atingidos (profundidade)',
  'Bordas da lesão',
  'Tipo de tecido no leito',
  'Exsudação (quantidade)',
];

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Feature: escalas Braden e RESVECH 2.0 no formulário (#962)', () => {
  it('Dado ferida, Quando preencher as duas escalas, Então mostra os escores e envia os itens', async () => {
    const fetchMock = stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));

    expect(
      screen.getByText('Braden: preencha os seis itens para ver o escore.'),
    ).toBeInTheDocument();
    for (const label of BRADEN_LABELS) {
      choose(label, '2');
    }
    expect(screen.getByText('Braden 12: risco alto')).toHaveClass(
      'text-danger',
    );
    choose('Percepção sensorial', '4');
    expect(screen.getByText('Braden 14: risco moderado')).not.toHaveClass(
      'text-danger',
    );

    expect(
      screen.getByText('RESVECH: preencha os cinco itens para ver o escore.'),
    ).toBeInTheDocument();
    for (const label of RESVECH_LABELS) {
      choose(label, '1');
    }
    fireEvent.click(screen.getByLabelText('Odor'));
    fireEvent.click(screen.getByLabelText('Hipergranulação'));
    fireEvent.click(screen.getByLabelText('Odor')); // desmarca
    expect(
      screen.getByText('RESVECH 5 de 35 (0 é a ferida cicatrizada)'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText('Registrar avaliação'));

    expect(await postedBody(fetchMock)).toMatchObject({
      bradenSensory: 4,
      bradenMoisture: 2,
      bradenFriction: 2,
      resvechDimension: 1,
      resvechExudate: 1,
      resvechInfectionSigns: 'hypergranulation',
    });
  });

  it('Dado estomia, Então oferece só a Braden', () => {
    stubFetch();
    renderSection(stoma);
    fireEvent.click(screen.getByText('+ Avaliação'));

    expect(screen.getByLabelText('Umidade')).toBeInTheDocument();
    expect(screen.queryByLabelText('Dimensão da lesão')).toBeNull();
    expect(screen.queryByText('RESVECH 2.0')).toBeNull();
  });

  it('Dado as escalas em branco, Então o corpo não as leva', async () => {
    const fetchMock = stubFetch();
    renderSection();
    fireEvent.click(screen.getByText('+ Avaliação'));
    choose('Umidade', '3');
    choose('Umidade', '');
    fireEvent.click(screen.getByText('Registrar avaliação'));

    const body = await postedBody(fetchMock);
    expect(body).not.toHaveProperty('bradenMoisture');
    expect(body).not.toHaveProperty('resvechInfectionSigns');
  });

  it('Dado avaliação com Braden de risco alto, Quando ver a série, Então destaca as escalas', async () => {
    stubFetch([
      {
        ...baseAssessment,
        braden: { items: {}, score: 11, risk: 'high' },
        resvech: { items: {}, infectionSigns: [], score: 14 },
      },
    ]);
    renderSection();
    fireEvent.click(screen.getByText('Ver avaliações'));

    expect(
      await screen.findByText('RESVECH 14 · Braden 11 (risco alto)'),
    ).toHaveClass('text-danger');
  });

  it('Dado avaliação com Braden sem risco, Quando ver a série, Então mostra sem destaque', async () => {
    stubFetch([
      {
        ...baseAssessment,
        braden: { items: {}, score: 20, risk: 'none' },
      },
    ]);
    renderSection();
    fireEvent.click(screen.getByText('Ver avaliações'));

    expect(await screen.findByText('Braden 20 (sem risco)')).toHaveClass(
      'text-ink-3',
    );
  });
});

describe('Feature: série das escalas no relatório (#962)', () => {
  it('Dado avaliações com e sem escalas, Então a tabela lista só as que têm', () => {
    render(
      <ScalesTable
        assessments={[
          { ...baseAssessment, id: 'a0' },
          {
            ...baseAssessment,
            id: 'a1',
            braden: { items: {}, score: 11, risk: 'high' },
          },
          {
            ...baseAssessment,
            id: 'a2',
            pushScore: null,
            detScore: 4,
            resvech: { items: {}, infectionSigns: [], score: 8 },
          },
          {
            ...baseAssessment,
            id: 'a3',
            pushScore: null,
            braden: { items: {}, score: null, risk: null },
          },
        ]}
      />,
    );

    expect(screen.getByText('Escalas')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.getByText('Braden 11 (risco alto)')).toBeInTheDocument();
    expect(screen.getByText('PUSH 9')).toBeInTheDocument();
    expect(screen.getByText('DET 4')).toBeInTheDocument();
    expect(screen.getByText('RESVECH 8')).toBeInTheDocument();
    expect(screen.getByText('Braden incompleta')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(4);
  });

  it('Dado nenhuma avaliação com escalas, Então não mostra a tabela', () => {
    const { container } = render(
      <ScalesTable assessments={[baseAssessment]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
