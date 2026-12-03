// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { AnamnesisSection } from '@/app/(staff)/pacientes/[id]/anamnesis-section';
import type { AnamnesisDto } from '@/lib/dto';
import { identityFor, WithStaffIdentity } from '../support/staff-identity';

const { redirectMock } = vi.hoisted(() => ({ redirectMock: vi.fn() }));

vi.mock(
  '@/app/(staff)/pacientes/[id]/actions/cadastro',
  async () => (await import('../support/ficha-actions-via-fetch')).cadastro,
);

vi.mock('@/lib/login-redirect', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/login-redirect')>()),
  redirectToLoginOnExpiredSession: redirectMock,
}));

type Reply = { status: number; body: unknown };

const ok = (data: unknown): Reply => ({
  status: 200,
  body: { success: true, data, error: null },
});

const expired: Reply = {
  status: 401,
  body: { success: false, data: null, error: 'Não autenticado' },
};

let saveReply: Reply = ok({});
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.sessionStorage.clear();
  saveReply = ok({});
  redirectMock.mockReset().mockReturnValue(true);
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const reply =
      url === '/api/auth/identity'
        ? ok(identityFor('profissional'))
        : init?.method === 'PUT'
          ? saveReply
          : ok(null);
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function renderSection(
  anamnesis: AnamnesisDto | null = null,
  overrides: Partial<{
    isLoading: boolean;
    onSaved: () => void;
    onDirtyChange: (dirty: boolean) => void;
  }> = {},
): Promise<void> {
  const ui: ReactElement = (
    <WithStaffIdentity>
      <AnamnesisSection
        patientId="pac-1"
        anamnesis={anamnesis}
        error={null}
        isLoading={overrides.isLoading ?? false}
        onSaved={overrides.onSaved ?? (() => {})}
        onRetry={() => {}}
        onDirtyChange={overrides.onDirtyChange ?? (() => {})}
      />
    </WithStaffIdentity>
  );
  await act(async () => {
    renderWithToast(ui);
  });
}

function getPutBodies(): Array<Record<string, unknown>> {
  return fetchMock.mock.calls
    .filter(
      ([url, init]) =>
        url === '/api/patients/pac-1/anamnesis' &&
        (init as RequestInit | undefined)?.method === 'PUT',
    )
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)));
}

function changeField(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('Feature: exame vascular e sensitivo na anamnese (#967)', () => {
  it('Dado preenchimento de pulsos, perfusão, ITB, edema e sensibilidade, Quando alterar ITB para faixa de alerta e salvar, Então atualiza classificação ao vivo e envia payload estruturado', async () => {
    const onSaved = vi.fn();
    const onDirtyChange = vi.fn();
    await renderSection(null, { onSaved, onDirtyChange });

    changeField('Pulso femoral', 'present');
    changeField('Pulso poplíteo', 'present');
    changeField('Pulso tibial posterior', 'reduced');
    changeField('Pulso pedioso', 'absent');
    changeField('Temperatura comparada', 'cooler');
    changeField('TEC (enchimento capilar)', 'delayed_gt_2s');
    changeField('ITB (Índice Tornozelo-Braquial)', '1.0');
    changeField('Edema', '2+');
    changeField('Monofilamento 10 g', 'reduced');
    changeField('Diapasão 128 Hz', 'preserved');
    changeField('Sensibilidade térmica', 'absent');

    expect(
      screen.getByText('ITB 1: 0,9 a 1,3 — Normal (compressão alta liberada)'),
    ).toBeInTheDocument();

    changeField('ITB (Índice Tornozelo-Braquial)', '0.65');

    expect(
      screen.getByText(
        'ITB 0,65: 0,5 a 0,79 — Doença arterial moderada (evitar compressão alta)',
      ),
    ).toBeInTheDocument();

    changeField('Observações', 'Pé diabético em acompanhamento');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByText('Salvar anamnese'));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Anamnese salva')).toBeInTheDocument();

    const bodies = getPutBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({
      comorbidities: '',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: 'Pé diabético em acompanhamento',
      structured: {
        comorbidities: [],
        healingDelayMedications: [],
        vascular: {
          pulses: {
            femoral: 'present',
            popliteal: 'present',
            posterior_tibial: 'reduced',
            dorsalis_pedis: 'absent',
          },
          comparedTemperature: 'cooler',
          capillaryRefill: 'delayed_gt_2s',
          abi: 0.65,
          edema: '2+',
          sensitivity: {
            monofilament10g: 'reduced',
            tuningFork128Hz: 'preserved',
            thermal: 'absent',
          },
        },
      },
    });
  });

  it('Dada anamnese com vascular pré-preenchido, Quando limpar todos os campos e salvar, Então oculta classificação de ITB e envia structured null', async () => {
    const existing: AnamnesisDto = {
      patientId: 'pac-1',
      comorbidities: 'Sem comorbidades',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: 'Histórico vascular prévio',
      structured: {
        comorbidities: [],
        healingDelayMedications: [],
        vascular: {
          pulses: {
            femoral: 'present',
            popliteal: 'reduced',
            posterior_tibial: 'absent',
            dorsalis_pedis: 'absent',
          },
          comparedTemperature: 'cooler',
          capillaryRefill: 'delayed_gt_2s',
          abi: 0.35,
          edema: '3+',
          sensitivity: {
            monofilament10g: 'absent',
            tuningFork128Hz: 'reduced',
            thermal: 'absent',
          },
        },
      },
      updatedAt: '2026-01-10T10:00:00.000Z',
    };

    await renderSection(existing);

    expect(screen.getByLabelText('Pulso femoral')).toHaveValue('present');
    expect(screen.getByLabelText('Pulso poplíteo')).toHaveValue('reduced');
    expect(screen.getByLabelText('Pulso tibial posterior')).toHaveValue(
      'absent',
    );
    expect(screen.getByLabelText('Pulso pedioso')).toHaveValue('absent');
    expect(screen.getByLabelText('Temperatura comparada')).toHaveValue(
      'cooler',
    );
    expect(screen.getByLabelText('TEC (enchimento capilar)')).toHaveValue(
      'delayed_gt_2s',
    );
    expect(
      screen.getByLabelText('ITB (Índice Tornozelo-Braquial)'),
    ).toHaveValue(0.35);
    expect(screen.getByLabelText('Edema')).toHaveValue('3+');
    expect(screen.getByLabelText('Monofilamento 10 g')).toHaveValue('absent');
    expect(screen.getByLabelText('Diapasão 128 Hz')).toHaveValue('reduced');
    expect(screen.getByLabelText('Sensibilidade térmica')).toHaveValue(
      'absent',
    );
    expect(
      screen.getByText(
        'ITB 0,35: < 0,4 — Isquemia crítica (encaminhar avaliação vascular)',
      ),
    ).toBeInTheDocument();

    changeField('Pulso femoral', '');
    changeField('Pulso poplíteo', '');
    changeField('Pulso tibial posterior', '');
    changeField('Pulso pedioso', '');
    changeField('Temperatura comparada', '');
    changeField('TEC (enchimento capilar)', '');
    changeField('ITB (Índice Tornozelo-Braquial)', '');
    changeField('Edema', '');
    changeField('Monofilamento 10 g', '');
    changeField('Diapasão 128 Hz', '');
    changeField('Sensibilidade térmica', '');

    expect(screen.queryByText(/ITB 0,35/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Salvar anamnese'));

    await waitFor(() => expect(getPutBodies()).toHaveLength(1));
    expect(getPutBodies()[0]).toEqual({
      comorbidities: 'Sem comorbidades',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: 'Histórico vascular prévio',
      structured: null,
    });
  });

  it('Dada sessão expirada ao salvar com exame vascular preenchido, Quando remontar, Então restaura pulsos, temperatura, TEC, ITB, edema, sensibilidade e alerta de artérias calcificadas', async () => {
    saveReply = expired;
    await renderSection();

    changeField('Pulso femoral', 'present');
    changeField('Pulso poplíteo', 'reduced');
    changeField('Pulso tibial posterior', 'reduced');
    changeField('Pulso pedioso', 'absent');
    changeField('Temperatura comparada', 'symmetric');
    changeField('TEC (enchimento capilar)', 'normal_le_2s');
    changeField('ITB (Índice Tornozelo-Braquial)', '1.4');
    changeField('Edema', '1+');
    changeField('Monofilamento 10 g', 'absent');
    changeField('Diapasão 128 Hz', 'reduced');
    changeField('Sensibilidade térmica', 'preserved');

    fireEvent.click(screen.getByText('Salvar anamnese'));
    await screen.findByText('Sua sessão expirou. Entre novamente.');
    expect(
      window.sessionStorage.getItem('estomasystech:draft:anamnesis:pac-1'),
    ).not.toBeNull();

    cleanup();
    saveReply = ok({});
    await renderSection();

    expect(
      await screen.findByText(/Recuperamos o texto que não foi salvo/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Pulso femoral')).toHaveValue('present');
    expect(screen.getByLabelText('Pulso poplíteo')).toHaveValue('reduced');
    expect(screen.getByLabelText('Pulso tibial posterior')).toHaveValue(
      'reduced',
    );
    expect(screen.getByLabelText('Pulso pedioso')).toHaveValue('absent');
    expect(screen.getByLabelText('Temperatura comparada')).toHaveValue(
      'symmetric',
    );
    expect(screen.getByLabelText('TEC (enchimento capilar)')).toHaveValue(
      'normal_le_2s',
    );
    expect(
      screen.getByLabelText('ITB (Índice Tornozelo-Braquial)'),
    ).toHaveValue(1.4);
    expect(screen.getByLabelText('Edema')).toHaveValue('1+');
    expect(screen.getByLabelText('Monofilamento 10 g')).toHaveValue('absent');
    expect(screen.getByLabelText('Diapasão 128 Hz')).toHaveValue('reduced');
    expect(screen.getByLabelText('Sensibilidade térmica')).toHaveValue(
      'preserved',
    );
    expect(
      screen.getByText(
        'ITB 1,4: > 1,3 — Artérias não compressíveis (avaliar especialista)',
      ),
    ).toBeInTheDocument();
  });
});
