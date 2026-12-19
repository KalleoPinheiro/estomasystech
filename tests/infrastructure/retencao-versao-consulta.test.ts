import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Patient } from '@/domain/patient/patient';
import { Appointment } from '@/domain/scheduling/appointment';
import { AppointmentChangedError } from '@/domain/shared/errors';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleAppointmentRepository } from '@/infrastructure/persistence/drizzle/drizzle-appointment-repository';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import { DrizzleRetentionRepository } from '@/infrastructure/persistence/drizzle/drizzle-retention-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

/**
 * DEV-238: as gravações da retenção em `appointments` sobem a versão, para uma
 * ação da recepção lida antes do job não regravar o que ele limpou.
 */

const SLOT = TimeSlot.create(
  new Date('2027-03-01T10:00:00Z'),
  new Date('2027-03-01T11:00:00Z'),
);
const NOW = new Date('2026-12-19T12:00:00Z');
const CUTOFF = new Date('2030-01-01T00:00:00Z');

let db: ReturnType<typeof drizzle<typeof schema>>;
let consultas: DrizzleAppointmentRepository;
let pacientes: DrizzlePatientRepository;
let retencao: DrizzleRetentionRepository;
let pacienteId: string;

beforeAll(async () => {
  db = drizzle(await createPgliteFromTemplate(), { schema });
  const appDb = db as unknown as AppDb;
  consultas = new DrizzleAppointmentRepository(
    appDb,
    'legacy-clinic',
    TEST_CIPHER,
  );
  pacientes = new DrizzlePatientRepository(appDb, 'legacy-clinic', TEST_CIPHER);
  retencao = new DrizzleRetentionRepository(
    appDb,
    'legacy-clinic',
    TEST_CIPHER,
  );
});

beforeEach(async () => {
  await db.delete(schema.appointments);
  await db.delete(schema.patients);
  const paciente = Patient.create({
    fullName: 'Paciente Sintético',
    phone: '11999990000',
  });
  await pacientes.save(paciente);
  pacienteId = paciente.id;
});

async function linha(id: string) {
  const [row] = await db
    .select()
    .from(schema.appointments)
    .where(eq(schema.appointments.id, id));
  return row;
}

describe('Retenção e versão da consulta (DEV-238)', () => {
  it('Dado a consulta lida antes de o job apagar o evento do Google, Quando a recepção grava depois, Então é recusada e o evento segue apagado', async () => {
    const consulta = Appointment.create({
      patientId: pacienteId,
      slot: SLOT,
      procedure: 'Troca de bolsa',
      price: Money.fromCents(10_000),
    });
    await consultas.save(consulta);
    await consultas.attachCalendarEvent(consulta.id, 'evt-1');
    const lida = (await consultas.findById(consulta.id)) as Appointment;

    await retencao.markCalendarEventRemoved(consulta.id);

    expect((await linha(consulta.id)).version).toBe(
      (lida.version as number) + 1,
    );
    await expect(consultas.save(lida.confirm())).rejects.toBeInstanceOf(
      AppointmentChangedError,
    );
    expect((await linha(consulta.id)).googleEventId).toBeNull();
  });

  it('Dado a consulta lida antes da anonimização, Quando a recepção grava depois, Então é recusada e a observação segue apagada', async () => {
    const consulta = Appointment.create({
      patientId: pacienteId,
      slot: SLOT,
      procedure: 'Troca de bolsa',
      price: Money.fromCents(10_000),
      notes: 'observação sintética',
    });
    await consultas.save(consulta);
    const lida = (await consultas.findById(consulta.id)) as Appointment;

    expect(await retencao.anonymizePatient(pacienteId, NOW, CUTOFF)).toBe(1);

    expect((await linha(consulta.id)).version).toBe(
      (lida.version as number) + 1,
    );
    await expect(consultas.save(lida.confirm())).rejects.toBeInstanceOf(
      AppointmentChangedError,
    );
    expect((await linha(consulta.id)).notes).toBeNull();
  });
});
