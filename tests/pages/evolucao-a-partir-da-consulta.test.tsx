// @vitest-environment jsdom

import { ToastProvider, TooltipProvider } from '@still-void/ui/react/client';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TodayAppointmentsCard } from '@/app/(staff)/_hoje/today-appointments';
import { AppointmentDetail } from '@/app/(staff)/agenda/appointment-detail';
import {
  PatientRecordClient,
  type PatientRecordClientProps,
} from '@/app/(staff)/pacientes/[id]/patient-record-client';
import type { UserRole } from '@/domain/auth/user-role';
import type { Session } from '@/lib/auth/session';
import type { AnamnesisDto, AppointmentDto, PatientDto } from '@/lib/dto';
import { StaffIdentityProvider } from '@/lib/staff-access';
import { renderWithToast } from '../support/render-with-toast';
import { identityFor } from '../support/staff-identity';

const { router, listAppointmentsFor, addEvolutionNote } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  listAppointmentsFor: vi.fn(),
  addEvolutionNote: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/server/data/appointments', () => ({ listAppointmentsFor }));
vi.mock('@/app/(staff)/pacientes/[id]/actions/prontuario', () => ({
  addEvolutionNote,
}));

const DAY_MS = 86_400_000;
const LINK = { name: 'Registrar evolução' };

const consulta = (over: Partial<AppointmentDto> = {}): AppointmentDto => ({
  id: 'con-1',
  patientId: 'pac-1',
  patientName: 'Paciente Sintético',
  startsAt: new Date().toISOString(),
  endsAt: new Date(Date.now() + 1_800_000).toISOString(),
  procedure: 'Curativo',
  priceCents: 10000,
  notes: null,
  status: 'confirmed',
  professionalId: 'pro-1',
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  cancelledLate: false,
  ...over,
});

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: {}, error: null }),
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Feature: atalho na tela Hoje (DEV-267)', () => {
  const renderHoje = async (role: UserRole, today: AppointmentDto[]) => {
    listAppointmentsFor.mockResolvedValue(today);
    render(await TodayAppointmentsCard({ session: { role } as Session }));
  };

  it.each(['profissional', 'company_admin'] as const)(
    'Dado %s, Quando vê a consulta de hoje, Então o atalho leva à evolução dela',
    async (role) => {
      await renderHoje(role, [consulta()]);

      expect(
        screen.getByRole('link', { name: /^Registrar evolução de Paciente/ }),
      ).toHaveAttribute(
        'href',
        '/pacientes/pac-1?aba=evolucoes&consulta=con-1',
      );
    },
  );

  it('Dado a atendente, Então não há atalho', async () => {
    await renderHoje('atendente', [consulta()]);

    expect(screen.getByText('Curativo')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Registrar evolução/ }),
    ).toBeNull();
  });

  it('Dado consulta cancelada ou falta, Então não há atalho', async () => {
    await renderHoje('profissional', [
      consulta({ status: 'cancelled' }),
      consulta({ id: 'con-2', status: 'no_show' }),
    ]);

    expect(
      screen.queryByRole('link', { name: /Registrar evolução/ }),
    ).toBeNull();
  });
});

describe('Feature: detalhe da consulta na Agenda (DEV-267)', () => {
  const renderDetail = (
    role: UserRole,
    over: Partial<AppointmentDto> = {},
    professionalName?: string,
  ) =>
    renderWithToast(
      <StaffIdentityProvider initialIdentity={identityFor(role)}>
        <AppointmentDetail
          appointment={consulta(over)}
          professionalName={professionalName}
          onAction={vi.fn()}
          onReschedule={vi.fn()}
        />
      </StaffIdentityProvider>,
    );

  it('Dado o profissional, Então vê quem atende e o link da evolução', () => {
    renderDetail('profissional', {}, 'Enf. Sintética');

    expect(screen.getByText('Enf. Sintética')).toBeInTheDocument();
    expect(screen.getByRole('link', LINK)).toHaveAttribute(
      'href',
      '/pacientes/pac-1?aba=evolucoes&consulta=con-1',
    );
  });

  it('Dado a atendente, Então vê quem atende, sem o link', () => {
    renderDetail('atendente', {}, 'Enf. Sintética');

    expect(screen.getByText('Enf. Sintética')).toBeInTheDocument();
    expect(screen.queryByRole('link', LINK)).toBeNull();
  });

  it('Dado consulta de outro dia no futuro, Então não há link', () => {
    renderDetail('profissional', {
      startsAt: new Date(Date.now() + 2 * DAY_MS).toISOString(),
    });

    expect(screen.queryByRole('link', LINK)).toBeNull();
  });

  it('Dado consulta sem profissional, Então diz «sem atribuição»', () => {
    renderDetail('company_admin', { professionalId: null });

    expect(screen.getByText('sem atribuição')).toBeInTheDocument();
  });

  it('Dado profissional fora da lista carregada, Então a linha não aparece', () => {
    renderDetail('company_admin');

    expect(screen.queryByText('Profissional:')).toBeNull();
  });
});

describe('Feature: ficha aberta a partir da consulta (DEV-267)', () => {
  const ok = { data: [], error: null };
  const props: PatientRecordClientProps = {
    patient: {
      id: 'pac-1',
      fullName: 'Paciente Sintético',
      phone: '11999990000',
      active: true,
    } as PatientDto,
    canExport: false,
    initialTab: 'evolucoes',
    anamnesis: { data: null, error: null },
    conditions: ok,
    evolutions: ok,
    carePlans: ok,
    packages: ok,
    partnerConsent: { data: null, error: null },
    professionals: ok,
    dressings: {
      data: {
        records: [],
        supplies: [],
        appointments: [
          { id: 'con-2', startsAt: '2026-11-29T12:00:00.000Z', procedure: 'B' },
          { id: 'con-1', startsAt: '2026-11-28T12:00:00.000Z', procedure: 'A' },
        ],
      },
      error: null,
    },
  };
  const renderFicha = (
    initialAppointmentId?: string,
    over: Partial<PatientRecordClientProps> = {},
  ) =>
    renderWithToast(
      <StaffIdentityProvider initialIdentity={identityFor('profissional')}>
        <PatientRecordClient
          {...props}
          {...over}
          initialAppointmentId={initialAppointmentId}
        />
      </StaffIdentityProvider>,
    );
  const chosen = async () =>
    ((await screen.findByLabelText('Consulta')) as HTMLSelectElement).value;
  const openTab = (name: string) =>
    fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 });

  it('Dado a consulta da URL, Então o formulário abre nela, e não na mais recente', async () => {
    renderFicha('con-1');

    expect(await chosen()).toBe('con-1');
  });

  it('Dado ficha sem consulta na URL, Então a aba abre como antes', async () => {
    renderFicha();

    fireEvent.click(
      await screen.findByRole('button', { name: '+ Nova evolução' }),
    );
    expect(await chosen()).toBe('con-2');
    expect(screen.queryByText(/não está na lista deste paciente/)).toBeNull();
  });

  it('Dado consulta fora da lista, Então explica e não escolhe outra no lugar', async () => {
    renderFicha('de-outro-paciente');

    expect(
      await screen.findByText(/não está na lista deste paciente/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '+ Nova evolução' }));
    expect(await chosen()).toBe('');
  });

  it('Dado a lista que falhou, Quando a nova tentativa a traz, Então o formulário abre na consulta pedida', async () => {
    const ficha = (over: Partial<PatientRecordClientProps>) => (
      <ToastProvider>
        <TooltipProvider>
          <StaffIdentityProvider initialIdentity={identityFor('profissional')}>
            <PatientRecordClient
              {...props}
              {...over}
              initialAppointmentId="con-1"
            />
          </StaffIdentityProvider>
        </TooltipProvider>
      </ToastProvider>
    );
    const failed = { dressings: { data: null, error: 'Falha ao ler' } };
    const { rerender } = render(ficha(failed));

    const notice = await screen.findByText(
      /Não foi possível carregar as consultas/,
    );
    expect(screen.queryByText(/não está na lista deste paciente/)).toBeNull();
    fireEvent.click(
      within(notice.parentElement as HTMLElement).getByRole('button', {
        name: 'Tentar novamente',
      }),
    );
    expect(router.refresh).toHaveBeenCalled();

    rerender(ficha({}));
    expect(await chosen()).toBe('con-1');
    expect(screen.queryByText(/Não foi possível carregar/)).toBeNull();

    // Uma falha depois disso não fecha o formulário nem desfaz a escolha.
    fireEvent.change(screen.getByLabelText(/S — Subjetivo/), {
      target: { value: 'Dor leve' },
    });
    rerender(ficha(failed));
    rerender(ficha({}));
    expect(await chosen()).toBe('con-1');
    expect(screen.getByLabelText(/S — Subjetivo/)).toHaveValue('Dor leve');
  });

  it.each([
    [undefined, false],
    ['con-1', true],
  ])(
    'Dado alergia e consulta %s na URL, Então há um só aviso, junto do prontuário = %s',
    async (id, near) => {
      renderFicha(id, {
        anamnesis: {
          data: { allergies: 'Látex' } as AnamnesisDto,
          error: null,
        },
      });

      const banner = await screen.findByText('Alergias: Látex');
      expect(banner.closest('[data-record-start]') !== null).toBe(near);
    },
  );

  it('Dado a evolução registrada, Então vai com a consulta, sem profissional, e a URL não reabre o formulário', async () => {
    addEvolutionNote.mockResolvedValue({
      success: true,
      data: {},
      error: null,
    });
    const replaceState = vi.spyOn(window.history, 'replaceState');
    renderFicha('con-1');

    fireEvent.change(await screen.findByLabelText(/S — Subjetivo/), {
      target: { value: 'Dor leve' },
    });
    fireEvent.click(screen.getByRole('button', LINK));

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const { body } = addEvolutionNote.mock.calls[0][0];
    expect(body).toMatchObject({ appointmentId: 'con-1' });
    expect(body).not.toHaveProperty('professionalId');
    expect(replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/pacientes/pac-1?aba=evolucoes',
    );
    openTab('Anamnese');
    openTab('Evoluções (SOAP)');
    expect(
      await screen.findByRole('button', { name: '+ Nova evolução' }),
    ).toBeInTheDocument();
  });

  it('Dado texto não salvo, Quando troca de aba, Então segue pedindo confirmação', async () => {
    renderFicha('con-1');
    fireEvent.change(await screen.findByLabelText(/S — Subjetivo/), {
      target: { value: 'Dor leve' },
    });

    openTab('Anamnese');

    expect(
      await screen.findByText('Descartar alterações?'),
    ).toBeInTheDocument();
  });

  it.each([
    ['abaixo da metade da tela', 700, 1],
    ['já à vista', 100, 0],
  ])(
    'Dado o prontuário %s, Então rola até o início dele %#',
    async (_caso, top, times) => {
      const scrollIntoView = vi.fn();
      vi.stubGlobal('innerHeight', 800);
      HTMLDivElement.prototype.scrollIntoView = scrollIntoView;
      vi.spyOn(
        HTMLDivElement.prototype,
        'getBoundingClientRect',
      ).mockReturnValue({ top } as DOMRect);
      renderFicha('con-1');
      await chosen();

      expect(scrollIntoView).toHaveBeenCalledTimes(times);
      Reflect.deleteProperty(HTMLDivElement.prototype, 'scrollIntoView');
    },
  );

  it('Dado o rodapé fixo do celular, Quando foca um campo, Então ele sobe para a área visível', async () => {
    renderFicha('con-1');
    const field = await screen.findByLabelText(/P — Plano/);
    field.scrollIntoView = vi.fn();

    fireEvent.focus(field);

    expect(field.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });
});
