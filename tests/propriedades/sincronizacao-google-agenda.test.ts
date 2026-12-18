import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ChangeAppointmentStatus } from '@/application/appointments/change-appointment-status';
import { CompleteAppointment } from '@/application/appointments/complete-appointment';
import { RescheduleAppointment } from '@/application/appointments/reschedule-appointment';
import { SyncAppointmentCalendar } from '@/application/appointments/sync-appointment-calendar';
import type {
  CalendarEventInput,
  CalendarGateway,
} from '@/application/ports/calendar-gateway';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import { Appointment } from '@/domain/scheduling/appointment';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';
import { InMemoryInvoiceRepository } from '@/infrastructure/persistence/in-memory/in-memory-invoice-repository';

/**
 * Máquina de estado da sincronização com o Google Agenda (AGE-RN-18): a
 * criação do evento roda depois da resposta (after()) e a recepção pode
 * cancelar ou remarcar a consulta enquanto o Google ainda responde. O
 * agendador do fast-check embaralha a ordem em que as respostas do Google
 * chegam e em que a ação da recepção começa.
 *
 * Invariantes, depois de tudo assentar:
 * 1. a ação da recepção nunca é desfeita (status e horário finais são os dela);
 * 2. consulta ativa tem exatamente um evento, o dela, no horário dela;
 * 3. consulta cancelada ou com falta não deixa evento no Google.
 */

// Segunda-feira, dentro da grade padrão (08h–18h) com a suíte em UTC.
const ORIGINAL = TimeSlot.create(
  new Date('2027-03-01T10:00:00Z'),
  new Date('2027-03-01T11:00:00Z'),
);
const NOVO = TimeSlot.create(
  new Date('2027-03-03T14:00:00Z'),
  new Date('2027-03-03T15:00:00Z'),
);

class FakeGoogleCalendar implements CalendarGateway {
  readonly events = new Map<string, { startsAt: Date; endsAt: Date }>();
  private next = 0;

  constructor(private readonly s: fc.Scheduler) {}

  createEvent(input: CalendarEventInput): Promise<string | null> {
    return this.s
      .schedule(Promise.resolve(), 'google: createEvent')
      .then(() => {
        this.next += 1;
        const id = `evt-${this.next}`;
        this.events.set(id, { startsAt: input.startsAt, endsAt: input.endsAt });
        return id;
      });
  }

  updateEvent(eventId: string, input: CalendarEventInput): Promise<void> {
    return this.s
      .schedule(Promise.resolve(), 'google: updateEvent')
      .then(() => {
        if (this.events.has(eventId)) {
          this.events.set(eventId, {
            startsAt: input.startsAt,
            endsAt: input.endsAt,
          });
        }
      });
  }

  deleteEvent(eventId: string): Promise<void> {
    return this.s
      .schedule(Promise.resolve(), 'google: deleteEvent')
      .then(() => {
        this.events.delete(eventId);
      });
  }

  async rewriteEvent(): Promise<void> {}

  async purgeEvent(): Promise<void> {}
}

const semPacientes = {
  findById: async () => null,
} as unknown as PatientRepository;

type AcaoDaRecepcao =
  | 'cancel'
  | 'no_show'
  | 'reschedule'
  | 'confirm'
  | 'complete';

/** O que a rota faz: muda a consulta e agenda a sincronização correspondente. */
async function executarAcao(
  acao: AcaoDaRecepcao,
  id: string,
  appointments: InMemoryAppointmentRepository,
  sync: SyncAppointmentCalendar,
): Promise<void> {
  if (acao === 'complete') {
    // Concluir não mexe no evento (só cancelar e falta o removem).
    await new CompleteAppointment(
      appointments,
      new InMemoryInvoiceRepository(),
    ).execute({ id });
    return;
  }
  if (acao === 'reschedule') {
    const remarcada = await new RescheduleAppointment(appointments).execute({
      id,
      startsAt: NOVO.start,
      endsAt: NOVO.end,
    });
    await sync.rescheduled(remarcada.id);
    return;
  }
  const mudada = await new ChangeAppointmentStatus(appointments).execute({
    id,
    action: acao,
  });
  const eventId = mudada.googleEventId;
  if (eventId && acao !== 'confirm') {
    await sync.removed(eventId);
  }
}

const esperado: Record<
  AcaoDaRecepcao,
  { status: Appointment['status']; slot: TimeSlot }
> = {
  cancel: { status: 'cancelled', slot: ORIGINAL },
  no_show: { status: 'no_show', slot: ORIGINAL },
  reschedule: { status: 'scheduled', slot: NOVO },
  confirm: { status: 'confirmed', slot: ORIGINAL },
  complete: { status: 'completed', slot: ORIGINAL },
};

describe('Propriedade: sincronização com o Google Agenda sob concorrência', () => {
  it('a ação da recepção feita durante a criação do evento nunca é desfeita e o Google termina igual à consulta', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.scheduler(),
        fc.constantFrom<AcaoDaRecepcao>(
          'cancel',
          'no_show',
          'reschedule',
          'confirm',
          'complete',
        ),
        async (s, acao) => {
          const appointments = new InMemoryAppointmentRepository();
          const calendar = new FakeGoogleCalendar(s);
          const sync = new SyncAppointmentCalendar(
            appointments,
            semPacientes,
            calendar,
          );
          const consulta = Appointment.create({
            patientId: 'paciente-1',
            slot: ORIGINAL,
            procedure: 'Troca de bolsa',
            price: Money.fromCents(10_000),
          });
          await appointments.save(consulta);

          // after() da criação e a ação da recepção correm juntos.
          const criacao = sync.created(consulta.id);
          const acaoDaRecepcao = s
            .schedule(Promise.resolve(), `recepção: ${acao}`)
            .then(() => executarAcao(acao, consulta.id, appointments, sync));
          await s.waitFor(Promise.all([criacao, acaoDaRecepcao]));
          await s.waitIdle();

          const final = await appointments.findById(consulta.id);
          expect(final?.status).toBe(esperado[acao].status);
          expect(final?.slot.start).toEqual(esperado[acao].slot.start);

          const eventos = [...calendar.events.entries()];
          if (final?.isActive || final?.status === 'completed') {
            expect(eventos).toHaveLength(1);
            const [eventId, evento] = eventos[0];
            expect(final.googleEventId).toBe(eventId);
            expect(evento.startsAt).toEqual(final.slot.start);
            expect(evento.endsAt).toEqual(final.slot.end);
          } else {
            expect(eventos).toEqual([]);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
