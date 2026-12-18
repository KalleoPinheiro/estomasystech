import { drizzle } from 'drizzle-orm/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Patient } from '@/domain/patient/patient';
import { Appointment } from '@/domain/scheduling/appointment';
import type { AppointmentRepository } from '@/domain/scheduling/appointment-repository';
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
 * AGE-RN-29: ligar o evento recém-criado no Google à consulta grava só o id do
 * evento, e só enquanto a consulta segue ativa ou concluída e sem evento. Os dois
 * repositórios (Postgres e memória) respondem igual.
 */

const SLOT = TimeSlot.create(
  new Date('2027-03-01T10:00:00Z'),
  new Date('2027-03-01T11:00:00Z'),
);

const novaConsulta = (patientId: string) =>
  Appointment.create({
    patientId,
    slot: SLOT,
    procedure: 'Curativo',
    price: Money.fromCents(15_000),
  });

type Montagem = () => Promise<{
  appointments: AppointmentRepository;
  patientId: string;
}>;

const drizzleMontagem = (() => {
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let appointments: DrizzleAppointmentRepository;
  let patients: DrizzlePatientRepository;
  return {
    async preparar() {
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
    },
    montar: (async () => {
      await db.delete(schema.appointments);
      await db.delete(schema.patients);
      const paciente = Patient.create({
        fullName: 'Maria da Silva',
        phone: '11999990000',
      });
      await patients.save(paciente);
      return { appointments, patientId: paciente.id };
    }) satisfies Montagem,
  };
})();

const memoriaMontagem: Montagem = async () => ({
  appointments: new InMemoryAppointmentRepository(),
  patientId: 'paciente-1',
});

beforeAll(() => drizzleMontagem.preparar());

describe.each([
  ['Postgres (Drizzle)', drizzleMontagem.montar],
  ['memória', memoriaMontagem],
] as const)('Ligar evento do Google à consulta — %s', (_nome, montar) => {
  let appointments: AppointmentRepository;
  let patientId: string;

  beforeEach(async () => {
    ({ appointments, patientId } = await montar());
  });

  it('Dada consulta agendada sem evento, Quando liga o evento, Então grava só o id e devolve a consulta', async () => {
    const consulta = novaConsulta(patientId);
    await appointments.save(consulta);

    const ligada = await appointments.attachCalendarEvent(consulta.id, 'evt-1');

    expect(ligada?.googleEventId).toBe('evt-1');
    expect(ligada?.status).toBe('scheduled');
    expect((await appointments.findById(consulta.id))?.googleEventId).toBe(
      'evt-1',
    );
  });

  it.each([
    ['confirmada', 'confirmed', (c: Appointment) => c.confirm()],
    ['concluída', 'completed', (c: Appointment) => c.complete()],
  ] as const)(
    'Dada consulta %s sem evento, Quando liga o evento, Então liga',
    async (_estado, status, mudar) => {
      const consulta = mudar(novaConsulta(patientId));
      await appointments.save(consulta);

      const ligada = await appointments.attachCalendarEvent(
        consulta.id,
        'evt-1',
      );

      expect(ligada?.status).toBe(status);
      expect(ligada?.googleEventId).toBe('evt-1');
    },
  );

  it('Dada consulta que já tem evento, Quando liga outro, Então não troca e devolve null', async () => {
    const consulta = novaConsulta(patientId);
    await appointments.save(consulta);
    await appointments.attachCalendarEvent(consulta.id, 'evt-1');

    const segunda = await appointments.attachCalendarEvent(
      consulta.id,
      'evt-2',
    );

    expect(segunda).toBeNull();
    expect((await appointments.findById(consulta.id))?.googleEventId).toBe(
      'evt-1',
    );
  });

  it.each([
    ['cancelada', (c: Appointment) => c.cancel()],
    ['com falta', (c: Appointment) => c.markNoShow()],
  ] as const)(
    'Dada consulta %s, Quando liga o evento, Então não liga e devolve null',
    async (_estado, mudar) => {
      const consulta = mudar(novaConsulta(patientId));
      await appointments.save(consulta);

      const ligada = await appointments.attachCalendarEvent(
        consulta.id,
        'evt-1',
      );

      expect(ligada).toBeNull();
      expect(
        (await appointments.findById(consulta.id))?.googleEventId,
      ).toBeNull();
    },
  );

  it('Dada consulta inexistente, Quando liga o evento, Então devolve null', async () => {
    expect(
      await appointments.attachCalendarEvent('nao-existe', 'evt-1'),
    ).toBeNull();
  });
});

describe('Ligar evento do Google à consulta — papel de sistema', () => {
  it('Dado papel de sistema, Quando ligar evento a uma consulta, Então recusa', async () => {
    const semBanco = {} as AppDb;
    await expect(
      new DrizzleAppointmentRepository(
        semBanco,
        null,
        TEST_CIPHER,
      ).attachCalendarEvent('consulta-1', 'evt-1'),
    ).rejects.toThrow('Papel de sistema não pode alterar consulta');
  });
});
