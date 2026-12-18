import { drizzle } from 'drizzle-orm/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RescheduleAppointment } from '@/application/appointments/reschedule-appointment';
import { Patient } from '@/domain/patient/patient';
import { Appointment } from '@/domain/scheduling/appointment';
import type { AppointmentRepository } from '@/domain/scheduling/appointment-repository';
import { AppointmentChangedError } from '@/domain/shared/errors';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleAppointmentRepository } from '@/infrastructure/persistence/drizzle/drizzle-appointment-repository';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

/**
 * DEV-238: trava otimista da consulta. A mesma bateria roda no repositório
 * real (Drizzle + PGlite) e no em memória, para os dois se comportarem igual.
 */

const ORIGINAL = TimeSlot.create(
  new Date('2027-03-01T10:00:00Z'),
  new Date('2027-03-01T11:00:00Z'),
);
const NOVO = TimeSlot.create(
  new Date('2027-03-03T14:00:00Z'),
  new Date('2027-03-03T15:00:00Z'),
);

let db: ReturnType<typeof drizzle<typeof schema>>;
let drizzleRepo: DrizzleAppointmentRepository;
let patients: DrizzlePatientRepository;
let pacienteId: string;

beforeAll(async () => {
  db = drizzle(await createPgliteFromTemplate(), { schema });
  const appDb = db as unknown as AppDb;
  drizzleRepo = new DrizzleAppointmentRepository(
    appDb,
    'legacy-clinic',
    TEST_CIPHER,
  );
  patients = new DrizzlePatientRepository(appDb, 'legacy-clinic', TEST_CIPHER);
});

beforeEach(async () => {
  await db.delete(schema.appointments);
  await db.delete(schema.patients);
  const paciente = Patient.create({
    fullName: 'Paciente Sintético',
    phone: '11999990000',
  });
  await patients.save(paciente);
  pacienteId = paciente.id;
});

function novaConsulta(): Appointment {
  return Appointment.create({
    patientId: pacienteId,
    slot: ORIGINAL,
    procedure: 'Troca de bolsa',
    price: Money.fromCents(10_000),
  });
}

describe.each<[string, () => AppointmentRepository]>([
  ['Drizzle', () => drizzleRepo],
  ['em memória', () => new InMemoryAppointmentRepository()],
])('Trava otimista da consulta (%s)', (_nome, repositorio) => {
  it('Dado uma consulta nova, Quando é gravada e lida, Então está na versão 0', async () => {
    const repo = repositorio();
    const consulta = novaConsulta();
    expect(consulta.version).toBeUndefined();
    await repo.save(consulta);
    expect((await repo.findById(consulta.id))?.version).toBe(0);
  });

  it('Dado a consulta lida, Quando a gravação segue a versão lida, Então grava e a versão sobe', async () => {
    const repo = repositorio();
    const consulta = novaConsulta();
    await repo.save(consulta);
    const lida = await repo.findById(consulta.id);
    await repo.save(lida?.confirm() as Appointment);
    const final = await repo.findById(consulta.id);
    expect(final?.status).toBe('confirmed');
    expect(final?.version).toBe(1);
  });

  it('Dado duas leituras da mesma versão, Quando as duas gravam, Então a segunda é recusada e a primeira fica', async () => {
    const repo = repositorio();
    const consulta = novaConsulta();
    await repo.save(consulta);
    const a = (await repo.findById(consulta.id)) as Appointment;
    const b = (await repo.findById(consulta.id)) as Appointment;
    await repo.save(a.reschedule(NOVO));
    await expect(repo.save(b.cancel())).rejects.toBeInstanceOf(
      AppointmentChangedError,
    );
    const final = await repo.findById(consulta.id);
    expect(final?.status).toBe('scheduled');
    expect(final?.slot.start).toEqual(NOVO.start);
  });

  it('Dado a consulta lida antes de o evento do Google ser ligado, Quando a recepção grava depois, Então é recusada e o evento segue ligado', async () => {
    const repo = repositorio();
    const consulta = novaConsulta();
    await repo.save(consulta);
    const lida = (await repo.findById(consulta.id)) as Appointment;
    const ligada = await repo.attachCalendarEvent(consulta.id, 'evt-1');
    expect(ligada?.version).toBe(1);
    await expect(repo.save(lida.reschedule(NOVO))).rejects.toBeInstanceOf(
      AppointmentChangedError,
    );
    expect((await repo.findById(consulta.id))?.googleEventId).toBe('evt-1');
  });

  it('Dado o evento ligado no meio, Quando a recepção remarca pelo caso de uso, Então ele relê e a remarcação mantém o evento', async () => {
    const base = repositorio();
    const consulta = novaConsulta();
    await base.save(consulta);
    // A primeira leitura do caso de uso acontece antes de o evento ser ligado.
    let primeiraLeitura = true;
    const repo = new Proxy(base, {
      get(target, prop, receiver) {
        if (prop === 'findById') {
          return async (id: string) => {
            const lida = await target.findById(id);
            if (primeiraLeitura) {
              primeiraLeitura = false;
              await target.attachCalendarEvent(id, 'evt-1');
            }
            return lida;
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const remarcada = await new RescheduleAppointment(repo).execute({
      id: consulta.id,
      startsAt: NOVO.start,
      endsAt: NOVO.end,
    });
    expect(remarcada.googleEventId).toBe('evt-1');
    const final = await base.findById(consulta.id);
    expect(final?.slot.start).toEqual(NOVO.start);
    expect(final?.googleEventId).toBe('evt-1');
    expect(final?.version).toBe(2);
  });

  it('Dado uma consulta sem versão (recém-criada) gravada de novo, Quando grava por cima, Então grava e a versão sobe', async () => {
    const repo = repositorio();
    const consulta = novaConsulta();
    await repo.save(consulta);
    await repo.save(consulta.confirm());
    const final = await repo.findById(consulta.id);
    expect(final?.status).toBe('confirmed');
    expect(final?.version).toBe(1);
  });

  it('Dado a consulta lida e depois apagada, Quando grava com a versão lida, Então é recusada', async () => {
    const repo = repositorio();
    const consulta = novaConsulta();
    await repo.save(consulta);
    const lida = (await repo.findById(consulta.id)) as Appointment;
    let vazio: AppointmentRepository = new InMemoryAppointmentRepository();
    if (repo instanceof DrizzleAppointmentRepository) {
      await db.delete(schema.appointments);
      vazio = repo;
    }
    await expect(vazio.save(lida.confirm())).rejects.toBeInstanceOf(
      AppointmentChangedError,
    );
  });
});
