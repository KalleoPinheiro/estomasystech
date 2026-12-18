import { describe, expect, it, vi } from 'vitest';
import type { ScheduleAppointment } from '@/application/appointments/schedule-appointment';
import { ScheduleRecurringAppointments } from '@/application/appointments/schedule-recurring-appointments';
import { SyncAppointmentCalendar } from '@/application/appointments/sync-appointment-calendar';
import type {
  CalendarEventInput,
  CalendarGateway,
} from '@/application/ports/calendar-gateway';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import { Appointment } from '@/domain/scheduling/appointment';
import { ValidationError } from '@/domain/shared/errors';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';

/**
 * EST-217: cada ramo de `SyncAppointmentCalendar.created` e do horário da série
 * semanal, com o que a recepção faz enquanto o Google responde. As propriedades
 * em tests/propriedades cobrem as combinações; aqui cada ramo tem o seu caso,
 * na suíte que a mutação roda.
 */

const ORIGINAL = TimeSlot.create(
  new Date('2027-03-01T10:00:00Z'),
  new Date('2027-03-01T11:00:00Z'),
);

class GoogleFalso implements CalendarGateway {
  created: CalendarEventInput[] = [];
  updated: Array<{ eventId: string; input: CalendarEventInput }> = [];
  deleted: string[] = [];

  constructor(
    private readonly resposta: string | null,
    private readonly enquantoCria: () => Promise<void> = async () => {},
  ) {}

  async createEvent(input: CalendarEventInput): Promise<string | null> {
    this.created.push(input);
    await this.enquantoCria();
    return this.resposta;
  }

  async updateEvent(eventId: string, input: CalendarEventInput): Promise<void> {
    this.updated.push({ eventId, input });
  }

  async deleteEvent(eventId: string): Promise<void> {
    this.deleted.push(eventId);
  }

  async rewriteEvent(): Promise<void> {}

  async purgeEvent(): Promise<void> {}
}

const semPacientes = {
  findById: async () => null,
} as unknown as PatientRepository;

async function cenario(
  resposta: string | null,
  enquantoCria: (
    appointments: InMemoryAppointmentRepository,
    id: string,
  ) => Promise<void> = async () => {},
) {
  const appointments = new InMemoryAppointmentRepository();
  const consulta = Appointment.create({
    patientId: 'paciente-1',
    slot: ORIGINAL,
    procedure: 'Troca de bolsa',
    price: Money.fromCents(10_000),
  });
  await appointments.save(consulta);
  const google = new GoogleFalso(resposta, () =>
    enquantoCria(appointments, consulta.id),
  );
  const ligar = vi.spyOn(appointments, 'attachCalendarEvent');
  const marcar = vi.spyOn(appointments, 'markCalendarEventMinimized');
  await new SyncAppointmentCalendar(appointments, semPacientes, google).created(
    consulta.id,
  );
  return {
    google,
    ligar,
    marcar,
    final: await appointments.findById(consulta.id),
  };
}

async function mudarHorario(
  appointments: InMemoryAppointmentRepository,
  id: string,
  slot: TimeSlot,
): Promise<void> {
  const atual = await appointments.findById(id);
  if (atual) {
    await appointments.save(atual.reschedule(slot));
  }
}

describe('Sincronização com o Google Agenda: criação do evento', () => {
  it('Dado o Google sem resposta de evento, Quando sincroniza, Então não liga nada nem marca o evento', async () => {
    const { ligar, marcar, final } = await cenario(null);

    expect(ligar).not.toHaveBeenCalled();
    expect(marcar).not.toHaveBeenCalled();
    expect(final?.googleEventId).toBeNull();
  });

  it('Dada a consulta no mesmo horário, Quando o evento volta, Então liga o evento sem atualizá-lo', async () => {
    const { google, marcar, final } = await cenario('evt-1');

    expect(final?.googleEventId).toBe('evt-1');
    expect(google.updated).toEqual([]);
    expect(google.deleted).toEqual([]);
    expect(marcar).toHaveBeenCalledTimes(1);
  });

  it('Dada a consulta cancelada enquanto o Google cria, Quando o evento volta, Então apaga o evento e não marca nada', async () => {
    const { google, marcar, final } = await cenario(
      'evt-1',
      async (appointments, id) => {
        const atual = await appointments.findById(id);
        if (atual) {
          await appointments.save(atual.cancel());
        }
      },
    );

    expect(final?.status).toBe('cancelled');
    expect(google.deleted).toEqual(['evt-1']);
    expect(google.updated).toEqual([]);
    expect(marcar).not.toHaveBeenCalled();
  });

  it.each([
    [
      'o início e o fim',
      TimeSlot.create(
        new Date('2027-03-03T14:00:00Z'),
        new Date('2027-03-03T15:00:00Z'),
      ),
    ],
    [
      'só o fim',
      TimeSlot.create(ORIGINAL.start, new Date('2027-03-01T11:30:00Z')),
    ],
    [
      'só o início',
      TimeSlot.create(new Date('2027-03-01T09:30:00Z'), ORIGINAL.end),
    ],
  ] as const)(
    'Dada a consulta remarcada (%s) enquanto o Google cria, Quando o evento volta, Então atualiza o evento para o horário novo',
    async (_mudanca, novo) => {
      const { google, final } = await cenario('evt-1', (appointments, id) =>
        mudarHorario(appointments, id, novo),
      );

      expect(final?.googleEventId).toBe('evt-1');
      expect(google.updated).toHaveLength(1);
      expect(google.updated[0].eventId).toBe('evt-1');
      expect(google.updated[0].input.startsAt).toEqual(novo.start);
      expect(google.updated[0].input.endsAt).toEqual(novo.end);
    },
  );
});

describe('Série semanal: horário das ocorrências', () => {
  function serie(
    startsAt: Date,
    endsAt: Date,
    extra: { occurrences?: number; weeksInterval?: number } = {},
  ) {
    const execute = vi.fn(async (input: { startsAt: Date; endsAt: Date }) =>
      Appointment.create({
        patientId: 'paciente-1',
        slot: TimeSlot.create(input.startsAt, input.endsAt),
        procedure: 'Curativo',
        price: Money.fromCents(10_000),
      }),
    );
    const agendar = {
      execute,
      assertPatient: async () => {},
      assertProfessional: async () => {},
    } as unknown as ScheduleAppointment;
    const resultado = new ScheduleRecurringAppointments(agendar).execute({
      patientId: 'paciente-1',
      startsAt,
      endsAt,
      procedure: 'Curativo',
      priceCents: 10_000,
      occurrences: extra.occurrences ?? 2,
      weeksInterval: extra.weeksInterval,
    });
    return { resultado, execute };
  }

  it('Dado início com segundos, Quando cria a série, Então cada sessão mantém os mesmos segundos', async () => {
    const { resultado } = serie(
      new Date('2027-03-01T10:00:30.250Z'),
      new Date('2027-03-01T11:00:30.250Z'),
    );

    const { created } = await resultado;

    expect(created.map((c) => c.slot.start.toISOString())).toEqual([
      '2027-03-01T10:00:30.250Z',
      '2027-03-08T10:00:30.250Z',
    ]);
  });

  it('Dada série com o máximo de 24 sessões, Quando cria, Então aceita', async () => {
    const { resultado, execute } = serie(
      new Date('2027-03-01T10:00:00Z'),
      new Date('2027-03-01T11:00:00Z'),
      { occurrences: 24 },
    );

    await resultado;

    expect(execute).toHaveBeenCalledTimes(24);
  });

  it.each([
    [{ occurrences: 25 }, 'Série deve ter de 2 a 24 ocorrências'],
    [{ weeksInterval: 9 }, 'Intervalo deve ser de 1 a 8 semanas'],
  ] as const)(
    'Dada série fora dos limites %o, Quando cria, Então recusa com a mensagem certa',
    async (extra, mensagem) => {
      const { resultado } = serie(
        new Date('2027-03-01T10:00:00Z'),
        new Date('2027-03-01T11:00:00Z'),
        extra,
      );

      await expect(resultado).rejects.toThrow(ValidationError);
      await expect(resultado).rejects.toThrow(mensagem);
    },
  );
});
