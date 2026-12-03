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
import { ANAMNESIS_COMORBIDITY_LABELS } from '@/lib/anamnesis-labels';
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

describe('Feature: estado nutricional na anamnese (#967)', () => {
  it('Dado preenchimento de peso, altura e perda ponderal, Quando atingir 5% e salvar, Então calcula IMC, exibe alerta e envia payload estruturado', async () => {
    const onSaved = vi.fn();
    const onDirtyChange = vi.fn();
    await renderSection(null, { onSaved, onDirtyChange });

    fireEvent.change(screen.getByLabelText('Peso (kg)'), {
      target: { value: '70' },
    });
    fireEvent.change(screen.getByLabelText('Altura (cm)'), {
      target: { value: '175' },
    });
    fireEvent.change(screen.getByLabelText('Perda ponderal em 3 meses (%)'), {
      target: { value: '4.9' },
    });

    expect(
      screen.getByText('IMC: 22,9 kg/m² (Peso adequado)'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Alerta nutricional/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Perda ponderal em 3 meses (%)'), {
      target: { value: '5' },
    });

    expect(
      screen.getByText(
        /Alerta nutricional: perda ponderal de 5% em 3 meses \(≥ 5%\)/,
      ),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Observações'), {
      target: { value: 'Acompanhamento nutricional' },
    });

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
      notes: 'Acompanhamento nutricional',
      structured: {
        comorbidities: [],
        healingDelayMedications: [],
        nutrition: {
          weightKg: 70,
          heightCm: 175,
          weightLossPercent3m: 5,
        },
      },
    });
  });

  it('Dada anamnese com nutrition pré-preenchido, Quando limpar todos os campos e salvar, Então oculta IMC/alerta e envia structured null', async () => {
    const existing: AnamnesisDto = {
      patientId: 'pac-1',
      comorbidities: 'Sem comorbidades',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: 'Histórico nutricional prévio',
      structured: {
        comorbidities: [],
        healingDelayMedications: [],
        nutrition: {
          weightKg: 58,
          heightCm: 170,
          weightLossPercent3m: 6.5,
        },
      },
      updatedAt: '2026-01-10T10:00:00.000Z',
    };

    await renderSection(existing);

    const weightInput = screen.getByLabelText('Peso (kg)');
    const heightInput = screen.getByLabelText('Altura (cm)');
    const lossInput = screen.getByLabelText('Perda ponderal em 3 meses (%)');

    expect(weightInput).toHaveValue(58);
    expect(heightInput).toHaveValue(170);
    expect(lossInput).toHaveValue(6.5);
    expect(
      screen.getByText('IMC: 20,1 kg/m² (Peso adequado)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Alerta nutricional: perda ponderal de 6,5% em 3 meses \(≥ 5%\)/,
      ),
    ).toBeInTheDocument();

    fireEvent.change(weightInput, { target: { value: '' } });
    fireEvent.change(heightInput, { target: { value: '' } });
    fireEvent.change(lossInput, { target: { value: '' } });

    expect(screen.queryByText(/IMC:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Alerta nutricional/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Salvar anamnese'));

    await waitFor(() => expect(getPutBodies()).toHaveLength(1));
    expect(getPutBodies()[0]).toEqual({
      comorbidities: 'Sem comorbidades',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: 'Histórico nutricional prévio',
      structured: null,
    });
  });

  it('Dado rascunho legado sem structured no sessionStorage, Quando restaurar com anamnese carregada, Então restaura texto livre e preserva structured existente', async () => {
    window.sessionStorage.setItem(
      'estomasystech:draft:anamnesis:pac-1',
      JSON.stringify({
        owner: identityFor('profissional').account.email,
        values: { comorbidities: 'Texto rascunho' },
      }),
    );

    const existing: AnamnesisDto = {
      patientId: 'pac-1',
      comorbidities: 'DM prévio',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: '',
      structured: {
        comorbidities: ['dm'],
        healingDelayMedications: [],
        nutrition: { weightKg: 72, heightCm: 168 },
      },
      updatedAt: '2026-01-10T10:00:00.000Z',
    };

    await renderSection(existing);

    expect(
      await screen.findByText(/Recuperamos o texto que não foi salvo/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Comorbidades')).toHaveValue('Texto rascunho');
    expect(
      (
        screen.getByLabelText(
          ANAMNESIS_COMORBIDITY_LABELS.dm,
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(screen.getByLabelText('Peso (kg)')).toHaveValue(72);
    expect(screen.getByLabelText('Altura (cm)')).toHaveValue(168);
    expect(screen.getByText('IMC: 25,5 kg/m² (Sobrepeso)')).toBeInTheDocument();
  });

  it('Dada sessão expirada ao salvar com estado nutricional preenchido, Quando remontar, Então restaura campos, IMC e alerta nutricional', async () => {
    saveReply = expired;
    await renderSection();

    fireEvent.change(screen.getByLabelText('Peso (kg)'), {
      target: { value: '62' },
    });
    fireEvent.change(screen.getByLabelText('Altura (cm)'), {
      target: { value: '160' },
    });
    fireEvent.change(screen.getByLabelText('Perda ponderal em 3 meses (%)'), {
      target: { value: '8.2' },
    });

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
    expect(screen.getByLabelText('Peso (kg)')).toHaveValue(62);
    expect(screen.getByLabelText('Altura (cm)')).toHaveValue(160);
    expect(screen.getByLabelText('Perda ponderal em 3 meses (%)')).toHaveValue(
      8.2,
    );
    expect(
      screen.getByText('IMC: 24,2 kg/m² (Peso adequado)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Alerta nutricional: perda ponderal de 8,2% em 3 meses \(≥ 5%\)/,
      ),
    ).toBeInTheDocument();
  });
});
