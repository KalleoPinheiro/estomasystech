import { drizzle } from 'drizzle-orm/pglite';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ScheduleAppointment } from '@/application/appointments/schedule-appointment';
import { ScheduleRecurringAppointments } from '@/application/appointments/schedule-recurring-appointments';
import { Patient } from '@/domain/patient/patient';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleAppointmentRepository } from '@/infrastructure/persistence/drizzle/drizzle-appointment-repository';
import { DrizzlePatientRepository } from '@/infrastructure/persistence/drizzle/drizzle-patient-repository';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

/**
 * Regressão do contraexemplo achado pelo fast-check em
 * tests/propriedades/serie-semanal.test.ts, reproduzido com os repositórios
 * reais (Drizzle + Postgres via PGlite): com `APP_TIMEZONE` num fuso com
 * horário de verão, a série semanal somava 7 × 24 h por semana e as sessões
 * depois da troca de horário saíam uma hora antes ou depois, ou eram puladas
 * por cair fora da grade.
 */

const horaLocal = (instant: Date) =>
  new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/New_York',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instant);

describe('Regressão: série semanal atravessando o horário de verão', () => {
  let appointments: DrizzleAppointmentRepository;
  let patients: DrizzlePatientRepository;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let pacienteId: string;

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
  });

  beforeEach(async () => {
    vi.stubEnv('APP_TIMEZONE', 'America/New_York');
    vi.stubEnv('TZ', 'America/New_York');
    await db.delete(schema.appointments);
    await db.delete(schema.patients);
    const paciente = Patient.create({
      fullName: 'Maria da Silva',
      phone: '11999990000',
    });
    await patients.save(paciente);
    pacienteId = paciente.id;
  });

  afterEach(() => vi.unstubAllEnvs());

  const serie = (startsAt: string, endsAt: string) =>
    new ScheduleRecurringAppointments(
      new ScheduleAppointment(appointments, patients),
    ).execute({
      patientId: pacienteId,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      procedure: 'Curativo',
      priceCents: 15_000,
      occurrences: 3,
    });

  it('Dado sessões às segundas 09:00 a partir de 01/03/2027, Quando o horário de verão começa em 14/03, Então a terceira sessão segue às 09:00', async () => {
    // 09:00 em Nova York no horário padrão (UTC-5).
    const resultado = await serie(
      '2027-03-01T14:00:00Z',
      '2027-03-01T15:00:00Z',
    );

    expect(resultado.skipped).toEqual([]);
    expect(resultado.created.map((s) => horaLocal(s.slot.start))).toEqual([
      'seg., 01/03, 09:00',
      'seg., 08/03, 09:00',
      'seg., 15/03, 09:00',
    ]);
    const gravadas = await appointments.findInRange(
      new Date('2027-03-01T00:00:00Z'),
      new Date('2027-03-20T00:00:00Z'),
    );
    expect(gravadas.map((s) => horaLocal(s.slot.end)).sort()).toEqual([
      'seg., 01/03, 10:00',
      'seg., 08/03, 10:00',
      'seg., 15/03, 10:00',
    ]);
  });

  it('Dado sessões às segundas 08:00 a partir de 25/10/2027, Quando o horário de verão termina em 07/11, Então a sessão de 08/11 é criada às 08:00 em vez de pulada', async () => {
    // 08:00 em Nova York no horário de verão (UTC-4).
    const resultado = await serie(
      '2027-10-25T12:00:00Z',
      '2027-10-25T13:00:00Z',
    );

    expect(resultado.skipped).toEqual([]);
    expect(resultado.created.map((s) => horaLocal(s.slot.start))).toEqual([
      'seg., 25/10, 08:00',
      'seg., 01/11, 08:00',
      'seg., 08/11, 08:00',
    ]);
  });
});
