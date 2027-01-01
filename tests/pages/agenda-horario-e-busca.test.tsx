// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentDetail } from '@/app/(staff)/agenda/appointment-detail';
import { AppointmentForm } from '@/app/(staff)/agenda/appointment-form';
import { CalendarGrid } from '@/app/(staff)/agenda/calendar-grid';
import { PatientSearchModal } from '@/app/(staff)/agenda/patient-search';
import { WeekView } from '@/app/(staff)/agenda/week-view';
import { DEFAULT_SCHEDULE_CONFIG } from '@/domain/scheduling/schedule-config';
import type { AppointmentDto } from '@/lib/dto';
import { renderWithToast } from '../support/render-with-toast';

// Quarta-feira, 28/10/2026, 14:07 em São Paulo.
const NOW = new Date('2026-10-28T17:07:00Z');
const TODAY = new Date(2026, 9, 28);

const appointment = (over: Partial<AppointmentDto>): AppointmentDto => ({
  id: 'a1',
  patientId: 'pat-1',
  patientName: 'Paciente Sintético',
  startsAt: '2026-10-29T12:00:00.000Z',
  endsAt: '2026-10-29T13:00:00.000Z',
  procedure: 'Curativo',
  priceCents: 9000,
  notes: null,
  status: 'scheduled',
  professionalId: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  cancelledLate: false,
  ...over,
});

const reply = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data, error: null }), {
    headers: { 'Content-Type': 'application/json' },
  });

/** `routes`: começo da URL para a resposta; o resto devolve lista vazia. */
const stubApi = (routes: Record<string, (url: string) => Response> = {}) => {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      const key = Object.keys(routes).find((prefix) => url.startsWith(prefix));
      return key ? routes[key](url) : reply([]);
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const NEXT_SLOT = '/api/appointments/next-slot';
const dateField = () => screen.getByLabelText(/^Data \*/);
const startField = () => screen.getByLabelText(/^Início \*/);

beforeEach(() => {
  vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Feature: nova consulta no próximo horário de atendimento (AGE-RN-33)', () => {
  const open = (
    props: Partial<React.ComponentProps<typeof AppointmentForm>> = {},
  ) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithToast(
      <AppointmentForm
        scheduleConfig={DEFAULT_SCHEDULE_CONFIG}
        defaultDate={TODAY}
        defaultPatientId="pat-1"
        defaultProcedure="Curativo"
        onSubmit={onSubmit}
        {...props}
      />,
    );
    return onSubmit;
  };

  it('Dado hoje às 14:07, Quando abrir, Então já vem 14:15 e sem aviso', () => {
    stubApi();
    open();
    expect(dateField()).toHaveValue('2026-10-28');
    expect(startField()).toHaveValue('14:15');
    expect(screen.queryByText(/já passou/)).toBeNull();
  });

  it('Dado o expediente encerrado, Quando abrir, Então vai para amanhã e explica', () => {
    vi.setSystemTime(new Date('2026-10-28T22:00:00Z'));
    stubApi();
    open();
    expect(dateField()).toHaveValue('2026-10-29');
    expect(startField()).toHaveValue('08:00');
    expect(
      screen.getByText(/Hoje não há mais horário de atendimento/),
    ).toBeInTheDocument();
  });

  it('Dado o horário do profissional no servidor, Quando responde, Então refina a sugestão', async () => {
    const fetchMock = stubApi({
      [NEXT_SLOT]: () => reply({ startsAt: '2026-10-28T19:00:00.000Z' }),
    });
    const onSubmit = open({
      professionals: [
        { id: 'prof-1', fullName: 'Enf. Fictícia', active: true },
      ],
    });
    await waitFor(() => expect(startField()).toHaveValue('16:00'));
    expect(fetchMock).toHaveBeenCalledWith(
      `${NEXT_SLOT}?date=2026-10-28&durationMinutes=60&professionalId=prof-1&advance=1`,
      expect.anything(),
    );

    fireEvent.change(screen.getByLabelText(/Valor/), {
      target: { value: '90' },
    });
    fireEvent.click(screen.getByText('Agendar consulta'));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ date: '2026-10-28', startTime: '16:00' }),
      ),
    );
  });

  it('Dada a data escolhida, Quando muda, Então sugere a abertura dela e não sai do dia', async () => {
    const fetchMock = stubApi();
    open();
    fireEvent.change(dateField(), { target: { value: '2026-10-31' } });
    // Sábado, sem atendimento: a data escolhida fica.
    expect(dateField()).toHaveValue('2026-10-31');
    expect(startField()).toHaveValue('08:00');
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `${NEXT_SLOT}?date=2026-10-31&durationMinutes=60`,
        expect.anything(),
      ),
    );
  });

  it('Dado o dia que o servidor recusa (feriado), Então a hora fica em branco e diz o motivo', async () => {
    stubApi({ [NEXT_SLOT]: () => reply({ startsAt: null }) });
    open();
    fireEvent.change(dateField(), { target: { value: '2026-11-02' } });
    expect(
      await screen.findByText(/Sem horário de atendimento disponível/),
    ).toBeInTheDocument();
    expect(dateField()).toHaveValue('2026-11-02');
    expect(startField()).toHaveValue('');
    fireEvent.change(startField(), { target: { value: '1000' } });
    expect(screen.queryByText(/Sem horário de atendimento/)).toBeNull();
  });

  it('Dado quem só passa pelo campo de hora, Então a sugestão segue acompanhando o servidor', async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).startsWith(NEXT_SLOT)
          ? new Promise<Response>((resolve) => {
              answer = resolve;
            })
          : Promise.resolve(reply([])),
      ),
    );
    open();
    expect(startField()).toHaveValue('14:15');
    fireEvent.focus(startField());
    fireEvent.blur(startField());
    answer(reply({ startsAt: '2026-10-28T19:00:00.000Z' }));
    await waitFor(() => expect(startField()).toHaveValue('16:00'));
  });

  it('Dada a data apagada, Então o formulário segue de pé, à espera dela', () => {
    stubApi();
    open();
    fireEvent.change(dateField(), { target: { value: '' } });
    expect(dateField()).toHaveValue('');
    expect(startField()).toHaveValue('08:00');
  });

  it('Dada a hora escolhida, Quando a duração muda, Então a hora não anda; no passado, avisa sem bloquear', async () => {
    stubApi();
    const onSubmit = open();
    fireEvent.change(startField(), { target: { value: '9' } });
    fireEvent.blur(startField());
    expect(startField()).toHaveValue('09:00');
    fireEvent.change(screen.getByLabelText(/Duração/), {
      target: { value: '90' },
    });
    expect(startField()).toHaveValue('09:00');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Este horário já passou',
    );

    fireEvent.change(screen.getByLabelText(/Valor/), {
      target: { value: '90' },
    });
    fireEvent.click(screen.getByText('Agendar consulta'));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ startTime: '09:00', durationMinutes: 90 }),
      ),
    );
  });

  it('O campo de hora é 24h em qualquer navegador e abre o teclado numérico', () => {
    stubApi();
    open();
    expect(startField()).toHaveAttribute('type', 'text');
    expect(startField()).toHaveAttribute('inputmode', 'numeric');
    fireEvent.change(startField(), { target: { value: '1630' } });
    expect(startField()).toHaveValue('16:30');
    expect(startField()).toBeValid();
    fireEvent.change(startField(), { target: { value: '25:00' } });
    expect(startField()).toBeInvalid();
  });
});

describe('Feature: remarcação com hora em 24h e aviso de passado', () => {
  it('Dada hora inválida, Quando confirmar, Então pede HH:mm e não remarca; no passado, avisa e deixa', async () => {
    stubApi();
    const onReschedule = vi.fn().mockResolvedValue(undefined);
    renderWithToast(
      <AppointmentDetail
        appointment={appointment({ status: 'confirmed' })}
        onAction={vi.fn()}
        onReschedule={onReschedule}
      />,
    );
    fireEvent.click(screen.getByText('Remarcar'));
    const time = screen.getByLabelText('Novo horário');
    fireEvent.change(time, { target: { value: '25:00' } });
    fireEvent.click(screen.getByText('Confirmar remarcação'));
    expect(await screen.findByText(/no formato HH:mm/)).toBeInTheDocument();
    expect(onReschedule).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nova data'), {
      target: { value: '2026-10-27' },
    });
    fireEvent.change(time, { target: { value: '10:30' } });
    expect(screen.getByText(/Este horário já passou/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Confirmar remarcação'));
    await waitFor(() =>
      expect(onReschedule).toHaveBeenCalledWith(
        new Date('2026-10-27T13:30:00Z'),
        new Date('2026-10-27T14:30:00Z'),
      ),
    );
  });
});

describe('Feature: busca por paciente na Agenda (AGE-RN-34)', () => {
  const PATIENT = {
    id: 'pat-1',
    fullName: 'Paciente Sintético',
    active: false,
  };
  const open = (found: () => Response) => {
    const fetchMock = stubApi({
      '/api/patients': () => reply([PATIENT]),
      '/api/appointments/by-patient': found,
    });
    const onAppointmentClick = vi.fn();
    renderWithToast(
      <PatientSearchModal
        professionalName={() => 'Enf. Fictícia'}
        onAppointmentClick={onAppointmentClick}
        onClose={vi.fn()}
      />,
    );
    return { fetchMock, onAppointmentClick };
  };
  const pick = async () => {
    fireEvent.change(screen.getByLabelText('Paciente'), {
      target: { value: 'Pac' },
    });
    fireEvent.click(await screen.findByText(/Paciente Sintético \(inativo\)/));
  };

  it('Dado o paciente, Então próximas e recentes com situação e profissional, e tocar abre a consulta', async () => {
    const cancelled = appointment({
      id: 'a2',
      status: 'cancelled',
      professionalId: 'prof-1',
    });
    const { fetchMock, onAppointmentClick } = open(() =>
      reply({ upcoming: [cancelled], recent: [] }),
    );
    await pick();

    const next = await screen.findByRole('region', {
      name: 'Próximas consultas',
    });
    const row = within(next).getByRole('button');
    expect(row).toHaveTextContent('29/10/2026, 09:00');
    expect(row).toHaveTextContent('Curativo · Enf. Fictícia');
    expect(row).toHaveTextContent('Cancelada');
    expect(screen.getByText('Nenhuma consulta anterior.')).toBeInTheDocument();

    fireEvent.click(row);
    expect(onAppointmentClick).toHaveBeenCalledWith(cancelled);
    // O termo buscado vai no corpo; na URL, só o id do paciente.
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      '/api/patients/search',
      '/api/appointments/by-patient?patientId=pat-1',
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/patients/search',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ search: 'Pac', limit: 20 }),
      }),
    );
  });

  it('Dada a leitura que falha, Então mostra o erro e deixa tentar de novo', async () => {
    let fails = true;
    open(() =>
      fails
        ? new Response(
            JSON.stringify({ success: false, data: null, error: 'Falhou' }),
            { status: 500 },
          )
        : reply({
            upcoming: [],
            recent: [appointment({ status: 'estranho' })],
          }),
    );
    await pick();
    await screen.findByText('Falhou');
    fails = false;
    fireEvent.click(screen.getByText('Tentar novamente'));
    expect(
      await screen.findByText('Nenhuma consulta marcada.'),
    ).toBeInTheDocument();
    expect(screen.getByText('estranho')).toBeInTheDocument();
  });
});

describe('Feature: consulta cancelada visível com selo (AGE-FLT-02)', () => {
  const at = (hour: number, status: string, name: string) =>
    appointment({
      id: name,
      patientName: name,
      status,
      startsAt: `2026-10-28T${hour}:00:00.000Z`,
      endsAt: `2026-10-28T${hour + 1}:00:00.000Z`,
    });
  const month = (appointments: AppointmentDto[], compact = false) =>
    renderWithToast(
      <CalendarGrid
        monthDate={TODAY}
        appointments={appointments}
        showCancelled
        compact={compact}
        onDayClick={vi.fn()}
        onAppointmentClick={vi.fn()}
      />,
    );
  const cell = () =>
    document.querySelector<HTMLElement>('[data-calendar-day="2026-10-28"]');

  it('Dadas 3 ativas e 1 cancelada mais cedo, Então a cancelada não tira nenhuma ativa da célula', () => {
    month([
      at(11, 'cancelled', 'Cedo Cancelada'),
      at(12, 'scheduled', 'Ativa Um'),
      at(13, 'confirmed', 'Ativa Dois'),
      at(14, 'scheduled', 'Ativa Três'),
    ]);
    expect(cell()).toHaveTextContent(/Ativa Um.*Ativa Dois.*Ativa Três/);
    expect(cell()).not.toHaveTextContent('Cedo');
    expect(cell()).toHaveTextContent('+1 mais');
  });

  it('Dada linha sobrando, Então a cancelada entra na ordem do horário, com selo e título', () => {
    month([
      at(12, 'scheduled', 'Ativa Um'),
      at(11, 'cancelled', 'Cedo Cancelada'),
    ]);
    expect(cell()).toHaveTextContent(/Cedo Cancelada.*Ativa Um/);
    expect(
      within(cell() as HTMLElement).getByTitle(/Cedo Cancelada.*\(Cancelada\)/),
    ).toBeInTheDocument();
    expect(document.querySelectorAll('[data-cancelled-tag]')).toHaveLength(1);
  });

  it('Na semana, Então o bloco traz o selo e o rótulo, e a ativa do mesmo horário vem antes', () => {
    renderWithToast(
      <WeekView
        weekStart={new Date(2026, 9, 25)}
        appointments={[
          at(12, 'cancelled', 'Paciente Um'),
          at(12, 'confirmed', 'Paciente Dois'),
        ]}
        scheduleConfig={DEFAULT_SCHEDULE_CONFIG}
        closures={[]}
        professionalName={() => ''}
        showCancelled
        onDayClick={vi.fn()}
        onAppointmentClick={vi.fn()}
      />,
    );
    const blocks = screen.getAllByRole('button', { name: /Paciente/ });
    expect(blocks[0]).toHaveAccessibleName(/Dois/);
    expect(blocks[1]).toHaveAccessibleName(/Um — Curativo \(Cancelada\)/);
    expect(blocks[1].querySelector('[data-cancelled-tag]')).toBeInTheDocument();
  });

  it('No celular, Então o dia só com canceladas tem ponto e nome próprios, e tocar traz a lista à vista', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    month(
      [
        at(12, 'cancelled', 'Paciente Um'),
        {
          ...at(12, 'scheduled', 'Paciente Dois'),
          startsAt: '2026-10-29T12:00:00.000Z',
        },
      ],
      true,
    );
    expect(scroll).not.toHaveBeenCalled();
    const day = screen.getByRole('button', {
      name: '28, só com consultas canceladas',
    });
    fireEvent.click(day);
    expect(scroll).toHaveBeenCalledWith({
      block: 'nearest',
      behavior: 'smooth',
    });
    expect(
      screen.getByRole('button', { name: '29, com consultas' }),
    ).toBeInTheDocument();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });
});
