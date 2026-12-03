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
import {
  ANAMNESIS_COMORBIDITY_LABELS,
  HEALING_DELAY_MEDICATION_LABELS,
} from '@/lib/anamnesis-labels';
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

describe('Feature: anamnese estruturada na ficha clínica (#967)', () => {
  it('Dado preenchimento de comorbidades condicionais, medicamento e texto livre, Quando salvar, Então envia payload estruturado e preserva texto livre', async () => {
    const onSaved = vi.fn();
    const onDirtyChange = vi.fn();
    await renderSection(null, { onSaved, onDirtyChange });

    expect(screen.queryByLabelText('Em diálise')).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('Tratamento oncológico (opcional)'),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(ANAMNESIS_COMORBIDITY_LABELS.dm));
    fireEvent.click(screen.getByLabelText(ANAMNESIS_COMORBIDITY_LABELS.renal));
    expect(screen.getByLabelText('Em diálise')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Em diálise'));

    fireEvent.click(screen.getByLabelText(ANAMNESIS_COMORBIDITY_LABELS.cancer));
    const cancerInput = screen.getByLabelText(
      'Tratamento oncológico (opcional)',
    );
    fireEvent.change(cancerInput, { target: { value: 'Quimioterapia oral' } });

    fireEvent.click(
      screen.getByLabelText(HEALING_DELAY_MEDICATION_LABELS.corticosteroid),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      /retardar a cicatrização/i,
    );

    fireEvent.change(screen.getByLabelText('Comorbidades'), {
      target: { value: 'DM2 há 10 anos' },
    });
    fireEvent.change(screen.getByLabelText('Alergias'), {
      target: { value: 'Látex' },
    });

    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByText('Salvar anamnese'));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Anamnese salva')).toBeInTheDocument();

    const bodies = getPutBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({
      comorbidities: 'DM2 há 10 anos',
      allergies: 'Látex',
      medications: '',
      surgicalHistory: '',
      notes: '',
      structured: {
        comorbidities: ['dm', 'renal', 'cancer'],
        renalDialysis: true,
        cancerTreatment: 'Quimioterapia oral',
        healingDelayMedications: ['corticosteroid'],
      },
    });
  });

  it('Dada anamnese com structured pré-selecionado, Quando desmarcar tudo e salvar, Então envia structured null e preserva texto livre', async () => {
    const existing: AnamnesisDto = {
      patientId: 'pac-1',
      comorbidities: 'DRC + CA',
      allergies: 'Dipirona',
      medications: 'Prednisona',
      surgicalHistory: 'Colectomia',
      notes: 'Acompanhamento semanal',
      structured: {
        comorbidities: ['renal', 'cancer'],
        renalDialysis: true,
        cancerTreatment: 'Radioterapia',
        healingDelayMedications: ['corticosteroid'],
      },
      updatedAt: '2026-01-10T10:00:00.000Z',
    };

    await renderSection(existing);

    const renalCheckbox = screen.getByLabelText(
      ANAMNESIS_COMORBIDITY_LABELS.renal,
    ) as HTMLInputElement;
    const dialysisCheckbox = screen.getByLabelText(
      'Em diálise',
    ) as HTMLInputElement;
    const cancerCheckbox = screen.getByLabelText(
      ANAMNESIS_COMORBIDITY_LABELS.cancer,
    ) as HTMLInputElement;
    const cancerInput = screen.getByLabelText(
      'Tratamento oncológico (opcional)',
    ) as HTMLInputElement;
    const corticoCheckbox = screen.getByLabelText(
      HEALING_DELAY_MEDICATION_LABELS.corticosteroid,
    ) as HTMLInputElement;

    expect(renalCheckbox.checked).toBe(true);
    expect(dialysisCheckbox.checked).toBe(true);
    expect(cancerCheckbox.checked).toBe(true);
    expect(cancerInput.value).toBe('Radioterapia');
    expect(corticoCheckbox.checked).toBe(true);
    expect(screen.getByRole('status')).toBeInTheDocument();

    fireEvent.click(renalCheckbox);
    expect(screen.queryByLabelText('Em diálise')).not.toBeInTheDocument();

    fireEvent.click(cancerCheckbox);
    expect(
      screen.queryByLabelText('Tratamento oncológico (opcional)'),
    ).not.toBeInTheDocument();

    fireEvent.click(corticoCheckbox);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Salvar anamnese'));

    await waitFor(() => expect(getPutBodies()).toHaveLength(1));
    expect(getPutBodies()[0]).toEqual({
      comorbidities: 'DRC + CA',
      allergies: 'Dipirona',
      medications: 'Prednisona',
      surgicalHistory: 'Colectomia',
      notes: 'Acompanhamento semanal',
      structured: null,
    });
  });

  it('Dada sessão expirada ao salvar, Quando recuperar rascunho do sessionStorage, Então restaura checkboxes estruturados e texto livre', async () => {
    saveReply = expired;
    await renderSection();

    fireEvent.click(screen.getByLabelText(ANAMNESIS_COMORBIDITY_LABELS.has));
    fireEvent.click(screen.getByLabelText(ANAMNESIS_COMORBIDITY_LABELS.cancer));
    fireEvent.change(
      screen.getByLabelText('Tratamento oncológico (opcional)'),
      {
        target: { value: 'Imunoterapia' },
      },
    );
    fireEvent.click(
      screen.getByLabelText(HEALING_DELAY_MEDICATION_LABELS.anticoagulant),
    );
    fireEvent.change(screen.getByLabelText('Observações'), {
      target: { value: 'Rascunho importante' },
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
    expect(
      (
        screen.getByLabelText(
          ANAMNESIS_COMORBIDITY_LABELS.has,
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(
      (
        screen.getByLabelText(
          ANAMNESIS_COMORBIDITY_LABELS.cancer,
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(
      screen.getByLabelText('Tratamento oncológico (opcional)'),
    ).toHaveValue('Imunoterapia');
    expect(
      (
        screen.getByLabelText(
          HEALING_DELAY_MEDICATION_LABELS.anticoagulant,
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(screen.getByLabelText('Observações')).toHaveValue(
      'Rascunho importante',
    );
    expect(screen.getByText(/retardar a cicatrização/i)).toBeInTheDocument();
  });
});
