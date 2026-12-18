import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreatePatient } from '@/application/patients/create-patient';
import type {
  EmailGateway,
  EmailMessage,
} from '@/application/ports/email-gateway';
import { SendReminders } from '@/application/reminders/send-reminders';
import { FollowUp } from '@/domain/followup/follow-up';
import { RECALL_ATTEMPT_DAYS } from '@/domain/messaging/recall-cadence';
import { Appointment } from '@/domain/scheduling/appointment';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';
import { InMemoryGuardianRepository } from '@/infrastructure/persistence/in-memory/in-memory-guardian-repository';
import { InMemoryFollowUpRepository } from '@/infrastructure/persistence/in-memory/in-memory-inventory-repositories';
import { InMemoryPatientRepository } from '@/infrastructure/persistence/in-memory/in-memory-patient-repository';
import { InMemoryReminderLogRepository } from '@/infrastructure/persistence/in-memory/in-memory-reminder-log-repository';

/**
 * Propriedades dos lembretes por e-mail (confirmação D-1 e recall D+1/D+7/D+30)
 * sob execuções em horários aleatórios, várias por dia ou com dias pulados, e
 * em fusos com e sem horário de verão. O oráculo calcula o dia civil com o
 * `Intl` diretamente, sem os helpers de `time-zone.ts`.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const BASE = Date.UTC(2027, 0, 1, 12);
const CLINIC = { id: 'clinic-a', name: 'Clínica Alfa' };

const ZONAS = [
  'America/Sao_Paulo',
  'America/New_York',
  'America/Santiago',
  'UTC',
] as const;

class EmailQueGuarda implements EmailGateway {
  readonly sent: EmailMessage[] = [];
  async isEnabled(): Promise<boolean> {
    return true;
  }
  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

/** Dia civil `AAAA-MM-DD` de `instant` no fuso, direto do `Intl`. */
const diaCivil = (instant: Date, zona: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);

const numeroDoDia = (dia: string): number => {
  const [ano, mes, d] = dia.split('-').map(Number);
  return Date.UTC(ano, mes - 1, d) / DAY;
};

const diasEntre = (de: Date, ate: Date, zona: string): number =>
  numeroDoDia(diaCivil(ate, zona)) - numeroDoDia(diaCivil(de, zona));

const novaClinica = async () => {
  const email = new EmailQueGuarda();
  const services = {
    email,
    appointments: new InMemoryAppointmentRepository(),
    followUps: new InMemoryFollowUpRepository(),
    guardians: new InMemoryGuardianRepository(),
    patients: new InMemoryPatientRepository(),
    reminderLog: new InMemoryReminderLogRepository(),
  };
  const paciente = await new CreatePatient(services.patients).execute({
    fullName: 'Maria da Silva',
    email: 'maria@example.com',
    phone: '11999990000',
  });
  const rodar = (agora: Date) =>
    new SendReminders([CLINIC], async () => services).execute(agora);
  return { services, email, paciente, rodar };
};

const usarFuso = (zona: string) => {
  vi.stubEnv('APP_TIMEZONE', zona);
  vi.stubEnv('TZ', zona);
  vi.stubEnv('APP_URL', 'https://estomasystech.example.com');
};

/** Execuções em ordem: deslocamentos em minutos a partir de `inicio`. */
const execucoes = (maxMinutos: number) =>
  fc
    .array(fc.integer({ min: 0, max: maxMinutos }), {
      minLength: 1,
      maxLength: 60,
    })
    .map((minutos) => [...minutos].sort((a, b) => a - b));

describe('Propriedade: recall de retorno D+1, D+7, D+30', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('em qualquer sequência de execuções, as tentativas sobem uma a uma até 3, só a mais alta cabível sai e nunca duas no mesmo dia', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ZONAS),
        fc.integer({ min: 0, max: 364 * 24 * 60 }),
        execucoes(45 * 24 * 60),
        async (zona, vencimentoMin, minutos) => {
          usarFuso(zona);
          const { services, paciente, rodar } = await novaClinica();
          const vencimento = new Date(BASE + vencimentoMin * MINUTE);
          const retorno = FollowUp.create({
            patientId: paciente.id,
            appointmentId: null,
            dueDate: vencimento,
            reason: 'Retorno',
          });
          await services.followUps.save(retorno);

          let ultima = 0;
          const esperado: { dia: string; tentativa: number }[] = [];
          for (const m of minutos) {
            const agora = new Date(vencimento.getTime() + m * MINUTE);
            await rodar(agora);
            const decorridos = diasEntre(vencimento, agora, zona);
            const cabivel = RECALL_ATTEMPT_DAYS.filter(
              (d) => decorridos >= d,
            ).length;
            if (cabivel > ultima) {
              esperado.push({ dia: diaCivil(agora, zona), tentativa: cabivel });
              ultima = cabivel;
            }
          }

          const enviados = services.reminderLog.items
            .filter((log) => log.kind === 'recall')
            .map((log) => ({ dia: log.sentOn, tentativa: log.attempt }));
          expect(enviados).toEqual(esperado);
          vi.unstubAllEnvs();
        },
      ),
      { numRuns: 300 },
    );
  });

  it('rodando uma vez por dia civil, saem exatamente as três tentativas, nos dias 1, 7 e 30', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ZONAS),
        fc.integer({ min: 0, max: 364 * 24 * 60 }),
        fc.array(fc.integer({ min: 0, max: 23 * 60 + 59 }), {
          minLength: 33,
          maxLength: 33,
        }),
        async (zona, vencimentoMin, horaDoDia) => {
          usarFuso(zona);
          const { services, email, paciente, rodar } = await novaClinica();
          const vencimento = new Date(BASE + vencimentoMin * MINUTE);
          await services.followUps.save(
            FollowUp.create({
              patientId: paciente.id,
              appointmentId: null,
              dueDate: vencimento,
              reason: 'Retorno',
            }),
          );

          const diasComEnvio: number[] = [];
          for (let dia = 0; dia <= 32; dia += 1) {
            // Entre 06:00 e 24:00 UTC do dia: cai uma vez em cada dia civil
            // dos fusos testados (UTC-5 a UTC±0).
            const meiaNoite = new Date(
              (numeroDoDia(diaCivil(vencimento, zona)) + dia) * DAY,
            );
            const agora = new Date(
              meiaNoite.getTime() +
                6 * HOUR +
                horaDoDia[dia] * MINUTE * (3 / 4),
            );
            const antes = email.sent.length;
            await rodar(agora);
            if (email.sent.length > antes) {
              diasComEnvio.push(diasEntre(vencimento, agora, zona));
            }
          }

          expect(diasComEnvio).toEqual([...RECALL_ATTEMPT_DAYS]);
          vi.unstubAllEnvs();
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('Propriedade: confirmação D-1', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('sai no máximo uma por dia, só na véspera civil da consulta e só enquanto ela está agendada; rodando na véspera, sai', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ZONAS),
        fc.integer({ min: 0, max: 364 * 24 * 60 }),
        fc.integer({ min: 15, max: 60 }),
        execucoes(6 * 24 * 60),
        fc.option(
          fc.record({
            quando: fc.integer({ min: 0, max: 6 * 24 * 60 }),
            acao: fc.constantFrom('confirm', 'cancel', 'no_show'),
          }),
        ),
        async (zona, inicioMin, duracao, minutos, mudanca) => {
          usarFuso(zona);
          const { services, paciente, rodar } = await novaClinica();

          // Consulta num instante qualquer do ano, sem passar da meia-noite
          // local (a grade da agenda termina no máximo às 24:00).
          const inicio = new Date(BASE + inicioMin * MINUTE);
          const fim = new Date(inicio.getTime() + duracao * MINUTE);
          if (
            diaCivil(inicio, zona) !==
            diaCivil(new Date(fim.getTime() - 1), zona)
          ) {
            vi.unstubAllEnvs();
            return;
          }
          let consulta = Appointment.create({
            patientId: paciente.id,
            slot: TimeSlot.create(inicio, fim),
            procedure: 'Troca de bolsa',
            price: Money.fromCents(25000),
          });
          await services.appointments.save(consulta);

          const janela = inicio.getTime() - 4 * DAY;
          const vespera = numeroDoDia(diaCivil(inicio, zona)) - 1;
          const diasEnviados = new Set<string>();
          const esperado: string[] = [];
          let mudou = false;
          for (const m of minutos) {
            const agora = new Date(janela + m * MINUTE);
            if (mudanca && !mudou && mudanca.quando <= m) {
              consulta =
                mudanca.acao === 'confirm'
                  ? consulta.confirm()
                  : mudanca.acao === 'cancel'
                    ? consulta.cancel()
                    : consulta.markNoShow();
              await services.appointments.save(consulta);
              mudou = true;
            }
            await rodar(agora);
            const hoje = diaCivil(agora, zona);
            if (
              consulta.status === 'scheduled' &&
              numeroDoDia(hoje) === vespera &&
              !diasEnviados.has(hoje)
            ) {
              esperado.push(hoje);
              diasEnviados.add(hoje);
            }
          }

          const enviados = services.reminderLog.items
            .filter((log) => log.kind === 'confirmation')
            .map((log) => log.sentOn);
          expect(enviados).toEqual(esperado);
          vi.unstubAllEnvs();
        },
      ),
      { numRuns: 300 },
    );
  });
});
