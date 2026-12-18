import { drizzle } from 'drizzle-orm/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ChangeAppointmentStatus } from '@/application/appointments/change-appointment-status';
import { CompleteAppointment } from '@/application/appointments/complete-appointment';
import { RescheduleAppointment } from '@/application/appointments/reschedule-appointment';
import { SyncAppointmentCalendar } from '@/application/appointments/sync-appointment-calendar';
import type {
  CalendarEventInput,
  CalendarGateway,
} from '@/application/ports/calendar-gateway';
import { Patient } from '@/domain/patient/patient';
import { Appointment } from '@/domain/scheduling/appointment';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleAppointmentRepository } from '@/infrastructure/persistence/drizzle/drizzle-appointment-repository';
import { DrizzleInvoiceRepository } from '@/infrastructure/persistence/drizzle/drizzle-invoice-repository';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

/**
 * Regressão do contraexemplo mínimo achado pelo fast-check em
 * tests/propriedades/sincronizacao-google-agenda.test.ts, reproduzido com o
 * repositório real (Drizzle + Postgres via PGlite): a recepção cancela ou
 * remarca a consulta enquanto o Google ainda cria o evento do agendamento.
 * A conclusão no mesmo meio-tempo veio da revisão do PR #1143.
 */

const ORIGINAL = TimeSlot.create(
  new Date('2027-03-01T10:00:00Z'),
  new Date('2027-03-01T11:00:00Z'),
);
const NOVO = TimeSlot.create(
  new Date('2027-03-03T14:00:00Z'),
  new Date('2027-03-03T15:00:00Z'),
);

/** Google lento: o evento só é criado quando o teste solta a resposta. */
class GoogleComRespostaPresa implements CalendarGateway {
  readonly events = new Map<string, { startsAt: Date; endsAt: Date }>();
  private soltar: (() => void) | null = null;
  private readonly chamado: Promise<void>;
  private avisarChamada: () => void = () => {};

  constructor() {
    this.chamado = new Promise((resolve) => {
      this.avisarChamada = resolve;
    });
  }

  /** Resolve quando o createEvent já está em andamento. */
  esperarCriacaoEmAndamento(): Promise<void> {
    return this.chamado;
  }

  responder(): void {
    this.soltar?.();
  }

  async createEvent(input: CalendarEventInput): Promise<string | null> {
    await new Promise<void>((resolve) => {
      this.soltar = resolve;
      this.avisarChamada();
    });
    this.events.set('evt-1', {
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    });
    return 'evt-1';
  }

  async updateEvent(eventId: string, input: CalendarEventInput): Promise<void> {
    if (this.events.has(eventId)) {
      this.events.set(eventId, {
        startsAt: input.startsAt,
        endsAt: input.endsAt,
      });
    }
  }

  async deleteEvent(eventId: string): Promise<void> {
    this.events.delete(eventId);
  }

  async rewriteEvent(): Promise<void> {}

  async purgeEvent(): Promise<void> {}
}

describe('Regressão: ação da recepção durante a criação do evento no Google Agenda', () => {
  let appointments: DrizzleAppointmentRepository;
  let patients: DrizzlePatientRepository;
  let invoices: DrizzleInvoiceRepository;
  let db: ReturnType<typeof drizzle<typeof schema>>;

  beforeAll(async () => {
    const client = await createPgliteFromTemplate();
    db = drizzle(client, { schema });
    const appDb = db as unknown as AppDb;
    appointments = new DrizzleAppointmentRepository(
      appDb,
      'legacy-clinic',
      TEST_CIPHER,
    );
    patients = new DrizzlePatientRepository(
      appDb,
      'legacy-clinic',
      TEST_CIPHER,
    );
    invoices = new DrizzleInvoiceRepository(
      appDb,
      'legacy-clinic',
      TEST_CIPHER,
    );
  });

  beforeEach(async () => {
    await db.delete(schema.invoices);
    await db.delete(schema.appointments);
    await db.delete(schema.patients);
  });

  async function consultaAgendada(): Promise<Appointment> {
    const paciente = Patient.create({
      fullName: 'Maria da Silva',
      phone: '11999990000',
    });
    await patients.save(paciente);
    const consulta = Appointment.create({
      patientId: paciente.id,
      slot: ORIGINAL,
      procedure: 'Troca de bolsa',
      price: Money.fromCents(10_000),
    });
    await appointments.save(consulta);
    return consulta;
  }

  it('Dado o Google ainda criando o evento, Quando a recepção cancela, Então a consulta segue cancelada e não sobra evento', async () => {
    const consulta = await consultaAgendada();
    const google = new GoogleComRespostaPresa();
    const sync = new SyncAppointmentCalendar(appointments, patients, google);

    const criacao = sync.created(consulta.id);
    await google.esperarCriacaoEmAndamento();
    const cancelada = await new ChangeAppointmentStatus(appointments).execute({
      id: consulta.id,
      action: 'cancel',
    });
    // A rota só agenda a remoção se já houver id do evento; ainda não há.
    expect(cancelada.googleEventId).toBeNull();
    google.responder();
    await criacao;

    const final = await appointments.findById(consulta.id);
    expect(final?.status).toBe('cancelled');
    expect(final?.cancellation?.by).toBe('clinic');
    expect([...google.events.keys()]).toEqual([]);
  });

  it('Dado o Google ainda criando o evento, Quando a recepção remarca, Então a consulta fica no horário novo e o evento também', async () => {
    const consulta = await consultaAgendada();
    const google = new GoogleComRespostaPresa();
    const sync = new SyncAppointmentCalendar(appointments, patients, google);

    const criacao = sync.created(consulta.id);
    await google.esperarCriacaoEmAndamento();
    const remarcada = await new RescheduleAppointment(appointments).execute({
      id: consulta.id,
      startsAt: NOVO.start,
      endsAt: NOVO.end,
    });
    await sync.rescheduled(remarcada.id);
    google.responder();
    await criacao;

    const final = await appointments.findById(consulta.id);
    expect(final?.slot.start).toEqual(NOVO.start);
    expect(final?.googleEventId).toBe('evt-1');
    expect(google.events.get('evt-1')?.startsAt).toEqual(NOVO.start);
  });

  it('Dado o Google ainda criando o evento, Quando a enfermeira conclui a consulta, Então ela segue concluída e o evento fica ligado', async () => {
    const consulta = await consultaAgendada();
    const google = new GoogleComRespostaPresa();
    const sync = new SyncAppointmentCalendar(appointments, patients, google);

    const criacao = sync.created(consulta.id);
    await google.esperarCriacaoEmAndamento();
    await new CompleteAppointment(appointments, invoices).execute({
      id: consulta.id,
    });
    google.responder();
    await criacao;

    const final = await appointments.findById(consulta.id);
    expect(final?.status).toBe('completed');
    expect(final?.googleEventId).toBe('evt-1');
    expect([...google.events.keys()]).toEqual(['evt-1']);
  });
});
