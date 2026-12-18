import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScheduleAppointment } from '@/application/appointments/schedule-appointment';
import { ScheduleRecurringAppointments } from '@/application/appointments/schedule-recurring-appointments';
import { CreatePatient } from '@/application/patients/create-patient';
import { DEFAULT_SCHEDULE_CONFIG } from '@/domain/scheduling/schedule-config';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';

/**
 * Série semanal: toda sessão criada repete o dia da semana e o horário de
 * parede da primeira, no fuso da aplicação, mesmo quando a série atravessa
 * uma troca de horário de verão. O oráculo lê o relógio com o `Intl`.
 * Inícios entre 00:00 e 02:59 locais ficam de fora: é ali que as trocas de
 * horário dos fusos testados criam ou repetem horas, e um horário que não
 * existe naquele dia não tem "mesmo horário de parede" para comparar.
 */

const MINUTE = 60_000;
const BASE = Date.UTC(2027, 0, 1);
const ZONAS = [
  'America/Sao_Paulo',
  'America/New_York',
  'America/Santiago',
  'UTC',
] as const;

const relogio = (instant: Date, zona: string) => {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value;
  return `${valor('weekday')} ${valor('hour')}:${valor('minute')}`;
};

describe('Propriedade: série semanal mantém dia e horário de parede', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('cada sessão criada cai no mesmo dia da semana e no mesmo horário local da primeira', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ZONAS),
        fc.integer({ min: 0, max: 364 * 24 * 4 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 2, max: 24 }),
        fc.integer({ min: 1, max: 4 }),
        async (zona, quartoDeHora, duracaoQuartos, ocorrencias, intervalo) => {
          vi.stubEnv('APP_TIMEZONE', zona);
          vi.stubEnv('TZ', zona);
          const pacientes = new InMemoryPatientRepository();
          const consultas = new InMemoryAppointmentRepository();
          // Grade aberta todos os dias, 24 h: só o fuso decide o horário.
          const config = {
            ...DEFAULT_SCHEDULE_CONFIG,
            weekdays: [0, 1, 2, 3, 4, 5, 6],
            startHour: 0,
            endHour: 24,
          };
          const maria = await new CreatePatient(pacientes).execute({
            fullName: 'Maria da Silva',
            email: 'maria@example.com',
            phone: '11999990000',
          });
          const inicio = new Date(BASE + quartoDeHora * 15 * MINUTE);
          const horaLocal = Number(relogio(inicio, zona).slice(4, 6));
          if (horaLocal < 3) {
            vi.unstubAllEnvs();
            return;
          }
          const fim = new Date(inicio.getTime() + duracaoQuartos * 15 * MINUTE);

          const serie = await new ScheduleRecurringAppointments(
            new ScheduleAppointment(consultas, pacientes, {
              get: async () => config,
              save: async () => {},
            }),
          ).execute({
            patientId: maria.id,
            startsAt: inicio,
            endsAt: fim,
            procedure: 'Curativo',
            priceCents: 15000,
            occurrences: ocorrencias,
            weeksInterval: intervalo,
          });

          const esperado = relogio(inicio, zona);
          const duracao = fim.getTime() - inicio.getTime();
          for (const sessao of serie.created) {
            expect(relogio(sessao.slot.start, zona)).toBe(esperado);
            expect(
              sessao.slot.end.getTime() - sessao.slot.start.getTime(),
            ).toBe(duracao);
          }
          vi.unstubAllEnvs();
        },
      ),
      { numRuns: 300 },
    );
  });
});
