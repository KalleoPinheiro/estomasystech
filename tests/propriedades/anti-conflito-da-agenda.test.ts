import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ChangeAppointmentStatus } from '@/application/appointments/change-appointment-status';
import { RescheduleAppointment } from '@/application/appointments/reschedule-appointment';
import { ScheduleAppointment } from '@/application/appointments/schedule-appointment';
import { Patient } from '@/domain/patient/patient';
import type { Appointment } from '@/domain/scheduling/appointment';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type ScheduleConfig,
  type ScheduleConfigRepository,
} from '@/domain/scheduling/schedule-config';
import { SchedulingConflictError } from '@/domain/shared/errors';
import { TimeSlot } from '@/domain/shared/time-slot';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';

/**
 * Anti-conflito da agenda (AGE: folga mínima entre consultas ativas do mesmo
 * profissional; consulta sem profissional conflita com todas). Sequências
 * aleatórias de agendar, remarcar, cancelar e confirmar passam pelos casos de
 * uso reais. Depois de cada passo:
 * 1. nenhum par de consultas ativas que disputam o mesmo profissional fica a
 *    menos da folga mínima;
 * 2. o caso de uso só recusa por conflito quando existe de fato uma consulta
 *    ativa que impede o horário (sem recusa falsa).
 */

// Segunda-feira 2027-03-01 00:00 UTC; a suíte roda com APP_TIMEZONE=UTC.
const SEGUNDA = Date.UTC(2027, 2, 1);
const MIN = 60_000;
const PROFISSIONAIS = [null, 'prof-a', 'prof-b'] as const;

type Comando =
  | {
      tipo: 'agendar';
      dia: number;
      inicio: number;
      duracao: number;
      prof: (typeof PROFISSIONAIS)[number];
    }
  | {
      tipo: 'remarcar';
      alvo: number;
      dia: number;
      inicio: number;
      duracao: number;
    }
  | { tipo: 'cancelar'; alvo: number }
  | { tipo: 'confirmar'; alvo: number };

/** Horário dentro da grade (seg a sex, 08h às 18h), em passos de 5 minutos. */
const horario = {
  dia: fc.integer({ min: 0, max: 4 }),
  inicio: fc.integer({ min: 8 * 12, max: 17 * 12 }).map((p) => p * 5),
  duracao: fc.integer({ min: 1, max: 12 }).map((p) => p * 5),
};

const comandoArb: fc.Arbitrary<Comando> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      tipo: fc.constant('agendar' as const),
      ...horario,
      prof: fc.constantFrom(...PROFISSIONAIS),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      tipo: fc.constant('remarcar' as const),
      alvo: fc.nat(),
      ...horario,
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      tipo: fc.constant('cancelar' as const),
      alvo: fc.nat(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      tipo: fc.constant('confirmar' as const),
      alvo: fc.nat(),
    }),
  },
);

function slotDe(dia: number, inicio: number, duracao: number): TimeSlot | null {
  if (inicio + duracao > 18 * 60) return null;
  const start = SEGUNDA + dia * 86_400_000 + inicio * MIN;
  return TimeSlot.create(new Date(start), new Date(start + duracao * MIN));
}

const disputamOMesmoProfissional = (
  a: string | null,
  b: string | null,
): boolean => a === null || b === null || a === b;

function bloqueia(
  existente: Appointment,
  slot: TimeSlot,
  prof: string | null,
  folga: number,
  ignorar?: string,
): boolean {
  return (
    existente.id !== ignorar &&
    existente.isActive &&
    disputamOMesmoProfissional(existente.professionalId, prof) &&
    existente.slot.overlaps(slot.expand(folga))
  );
}

describe('Propriedade: anti-conflito da agenda', () => {
  it('nenhuma sequência de ações deixa duas consultas ativas do mesmo profissional a menos da folga, e nenhuma recusa é falsa', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 15, max: 120 }),
        fc.array(comandoArb, { minLength: 1, maxLength: 25 }),
        async (folga, comandos) => {
          const config: ScheduleConfig = {
            ...DEFAULT_SCHEDULE_CONFIG,
            minGapMinutes: folga,
          };
          const scheduleConfig = {
            get: async () => config,
          } as unknown as ScheduleConfigRepository;
          const appointments = new InMemoryAppointmentRepository();
          const patients = new InMemoryPatientRepository();
          const paciente = Patient.create({
            fullName: 'Maria da Silva',
            phone: '11999990000',
          });
          await patients.save(paciente);
          const agendar = new ScheduleAppointment(
            appointments,
            patients,
            scheduleConfig,
          );
          const remarcar = new RescheduleAppointment(
            appointments,
            scheduleConfig,
          );
          const mudarStatus = new ChangeAppointmentStatus(appointments);
          const ids: string[] = [];

          for (const comando of comandos) {
            const todas = await appointments.findByPatientId(paciente.id);
            if (comando.tipo === 'agendar' || comando.tipo === 'remarcar') {
              const slot = slotDe(comando.dia, comando.inicio, comando.duracao);
              if (!slot) continue;
              const alvo =
                comando.tipo === 'remarcar' && ids.length > 0
                  ? todas.find((a) => a.id === ids[comando.alvo % ids.length])
                  : undefined;
              if (comando.tipo === 'remarcar' && !alvo?.isActive) continue;
              const prof =
                comando.tipo === 'agendar'
                  ? comando.prof
                  : (alvo?.professionalId ?? null);
              const impedida = todas.some((a) =>
                bloqueia(a, slot, prof, folga, alvo?.id),
              );
              try {
                if (comando.tipo === 'agendar') {
                  const nova = await agendar.execute({
                    patientId: paciente.id,
                    startsAt: slot.start,
                    endsAt: slot.end,
                    procedure: 'Curativo',
                    priceCents: 10_000,
                    professionalId: prof,
                  });
                  ids.push(nova.id);
                } else {
                  await remarcar.execute({
                    id: alvo?.id as string,
                    startsAt: slot.start,
                    endsAt: slot.end,
                  });
                }
                expect(impedida).toBe(false);
              } catch (error) {
                if (!(error instanceof SchedulingConflictError)) throw error;
                expect(impedida).toBe(true);
              }
            } else if (ids.length > 0) {
              const alvo = todas.find(
                (a) => a.id === ids[comando.alvo % ids.length],
              );
              const permitido =
                comando.tipo === 'cancelar'
                  ? alvo?.isActive
                  : alvo?.status === 'scheduled';
              if (!alvo || !permitido) continue;
              await mudarStatus.execute({
                id: alvo.id,
                action: comando.tipo === 'cancelar' ? 'cancel' : 'confirm',
              });
            }

            const ativas = (
              await appointments.findByPatientId(paciente.id)
            ).filter((a) => a.isActive);
            for (const a of ativas) {
              for (const b of ativas) {
                if (a.id >= b.id) continue;
                if (
                  disputamOMesmoProfissional(a.professionalId, b.professionalId)
                ) {
                  expect(a.slot.overlaps(b.slot.expand(folga))).toBe(false);
                }
              }
            }
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});
