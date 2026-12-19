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
import type { AppointmentRepository } from '@/domain/scheduling/appointment-repository';
import { DomainError } from '@/domain/shared/errors';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';
import { InMemoryInvoiceRepository } from '@/infrastructure/persistence/in-memory/in-memory-invoice-repository';

/**
 * DEV-238: toda ação da recepção lê a consulta, muda e grava. Entre a leitura
 * e a gravação o banco responde a outras requisições, então outra ação (ou a
 * sincronização com o Google Agenda) pode gravar a mesma consulta no meio. O
 * repositório daqui abre essa janela: cada leitura e cada gravação passa pelo
 * agendador do fast-check, que embaralha a ordem em que o banco responde.
 *
 * Invariantes:
 * 1. ações que responderam sucesso equivalem a rodá-las uma depois da outra,
 *    em alguma ordem (nenhuma é desfeita sem aviso);
 * 2. com o Google, consulta com agenda tem o evento ligado e no horário dela,
 *    e consulta cancelada ou com falta não deixa evento.
 */

const ORIGINAL = TimeSlot.create(
  new Date('2027-03-01T10:00:00Z'),
  new Date('2027-03-01T11:00:00Z'),
);
const NOVO = TimeSlot.create(
  new Date('2027-03-03T14:00:00Z'),
  new Date('2027-03-03T15:00:00Z'),
);

type Acao = 'cancel' | 'no_show' | 'reschedule' | 'confirm' | 'complete';
const ACOES: Acao[] = [
  'cancel',
  'no_show',
  'reschedule',
  'confirm',
  'complete',
];

/** Banco com latência: leitura e gravação respondem na ordem do agendador. */
function comJanela(
  inner: InMemoryAppointmentRepository,
  s: fc.Scheduler,
): AppointmentRepository {
  return new Proxy(inner, {
    get(target, prop, receiver) {
      const original = Reflect.get(target, prop, receiver);
      if (typeof original !== 'function') {
        return original;
      }
      return (...args: unknown[]) =>
        s
          .schedule(Promise.resolve(), `banco: ${String(prop)}`)
          .then(() => original.apply(target, args));
    },
  }) as unknown as AppointmentRepository;
}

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

function novaConsulta(): Appointment {
  return Appointment.create({
    patientId: 'paciente-1',
    slot: ORIGINAL,
    procedure: 'Troca de bolsa',
    price: Money.fromCents(10_000),
  });
}

/** O que a rota faz: muda a consulta e, com o Google, agenda a sincronização. */
async function executar(
  acao: Acao,
  id: string,
  appointments: AppointmentRepository,
  sync?: SyncAppointmentCalendar,
): Promise<void> {
  if (acao === 'complete') {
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
    await sync?.rescheduled(remarcada.id);
    return;
  }
  const mudada = await new ChangeAppointmentStatus(appointments).execute({
    id,
    action: acao,
  });
  const eventId = mudada.googleEventId;
  if (sync && eventId && acao !== 'confirm') {
    await sync.removed(eventId);
  }
}

/** Resultado esperado se as ações tivessem rodado uma depois da outra. */
async function emSerie(
  ordem: Acao[],
): Promise<{ status: string; inicio: number } | null> {
  const repo = new InMemoryAppointmentRepository();
  const consulta = novaConsulta();
  await repo.save(consulta);
  for (const acao of ordem) {
    try {
      await executar(acao, consulta.id, repo);
    } catch {
      return null; // em série essa ordem não daria certo
    }
  }
  const final = await repo.findById(consulta.id);
  return final
    ? { status: final.status, inicio: final.slot.start.getTime() }
    : null;
}

function permutacoes<T>(itens: T[]): T[][] {
  if (itens.length <= 1) {
    return [itens];
  }
  return itens.flatMap((item, i) =>
    permutacoes([...itens.slice(0, i), ...itens.slice(i + 1)]).map((resto) => [
      item,
      ...resto,
    ]),
  );
}

async function correr(
  acao: Acao,
  id: string,
  appointments: AppointmentRepository,
  sync?: SyncAppointmentCalendar,
): Promise<boolean> {
  try {
    await executar(acao, id, appointments, sync);
    return true;
  } catch (error) {
    // Recusar a ação é aceitável (transição inválida, conflito), mas só com
    // erro de domínio, que vira mensagem para a recepção.
    expect(error).toBeInstanceOf(DomainError);
    return false;
  }
}

describe('Propriedade: duas gravações na mesma consulta ao mesmo tempo (DEV-238)', () => {
  it('duas ações da recepção que responderam sucesso equivalem a rodá-las uma depois da outra', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.scheduler(),
        fc.constantFrom(...ACOES),
        fc.constantFrom(...ACOES),
        async (s, a, b) => {
          const banco = new InMemoryAppointmentRepository();
          const consulta = novaConsulta();
          await banco.save(consulta);
          const appointments = comJanela(banco, s);

          const [okA, okB] = await s.waitFor(
            Promise.all([
              correr(a, consulta.id, appointments),
              correr(b, consulta.id, appointments),
            ]),
          );
          await s.waitIdle();

          const sucesso = [okA ? a : null, okB ? b : null].filter(
            (acao): acao is Acao => acao !== null,
          );
          const final = await banco.findById(consulta.id);
          const observado = {
            status: final?.status,
            inicio: final?.slot.start.getTime(),
          };
          const possiveis = await Promise.all(
            permutacoes(sucesso).map((ordem) => emSerie(ordem)),
          );
          expect(possiveis).toContainEqual(observado);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('a ação lida antes de o evento do Google ser ligado e gravada depois não perde o evento', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.scheduler(),
        fc.constantFrom(...ACOES),
        async (s, acao) => {
          const banco = new InMemoryAppointmentRepository();
          const consulta = novaConsulta();
          await banco.save(consulta);
          const appointments = comJanela(banco, s);
          const calendar = new FakeGoogleCalendar(s);
          const sync = new SyncAppointmentCalendar(
            appointments,
            semPacientes,
            calendar,
          );

          const criacao = sync.created(consulta.id);
          const daRecepcao = correr(acao, consulta.id, appointments, sync);
          const [, ok] = await s.waitFor(Promise.all([criacao, daRecepcao]));
          await s.waitIdle();

          const final = await banco.findById(consulta.id);
          if (ok) {
            const esperado = await emSerie([acao]);
            expect({
              status: final?.status,
              inicio: final?.slot.start.getTime(),
            }).toEqual(esperado);
          }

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
      { numRuns: 300 },
    );
  });
});
