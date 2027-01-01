import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ListPatientAppointments,
  PATIENT_RECENT_LIMIT,
  PATIENT_UPCOMING_LIMIT,
} from '@/application/appointments/list-patient-appointments';
import type { Patient } from '@/domain/patient/patient';
import { Appointment } from '@/domain/scheduling/appointment';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';

const NOW = new Date('2026-10-28T12:00:00Z');
const HOUR = 3_600_000;

const appointment = (startsInHours: number, professionalId = 'prof-1') => {
  const start = new Date(NOW.getTime() + startsInHours * HOUR);
  return Appointment.create({
    patientId: 'pat-1',
    slot: TimeSlot.create(start, new Date(start.getTime() + HOUR)),
    procedure: `h${startsInHours}`,
    price: Money.fromCents(100),
    professionalId,
  });
};

const PATIENT = {
  id: 'pat-1',
  fullName: 'Paciente Sintético',
  birthDate: null,
} as Patient;

const setup = (stored: Appointment[], patient: Patient | null = PATIENT) => {
  const findByPatientId = vi.fn().mockResolvedValue(stored);
  const useCase = new ListPatientAppointments(
    { findByPatientId },
    { findById: vi.fn().mockResolvedValue(patient) },
  );
  return { useCase, findByPatientId };
};

const procedures = (rows: { appointment: Appointment }[]) =>
  rows.map((row) => row.appointment.procedure);

describe('Feature: busca por paciente na Agenda (AGE-RN-34)', () => {
  afterEach(() => vi.useRealTimers());

  it('Dadas consultas de antes e depois, Então próximas em ordem crescente e recentes em decrescente', async () => {
    const { useCase, findByPatientId } = setup([
      appointment(48),
      appointment(-48),
      appointment(2),
      appointment(-3),
    ]);
    const result = await useCase.execute({ patientId: 'pat-1', now: NOW });

    expect(procedures(result.upcoming)).toEqual(['h2', 'h48']);
    expect(procedures(result.recent)).toEqual(['h-3', 'h-48']);
    expect(result.upcoming[0]).toMatchObject({
      patientName: 'Paciente Sintético',
      patientBirthDate: null,
    });
    expect(findByPatientId).toHaveBeenCalledWith('pat-1');
  });

  it('Dada a consulta em andamento, Então é próxima; a que acaba de terminar é recente', async () => {
    const { useCase } = setup([appointment(-0.5), appointment(-1)]);
    const result = await useCase.execute({ patientId: 'pat-1', now: NOW });

    expect(procedures(result.upcoming)).toEqual(['h-0.5']);
    expect(procedures(result.recent)).toEqual(['h-1']);
  });

  it('Dada a cancelada, Então aparece como as demais', async () => {
    const { useCase } = setup([
      appointment(2).cancel({ by: 'clinic', reason: null }),
    ]);
    const { upcoming } = await useCase.execute({
      patientId: 'pat-1',
      now: NOW,
    });
    expect(upcoming[0].appointment.status).toBe('cancelled');
  });

  it('Dado o recorte do profissional, Então só as consultas dele', async () => {
    const { useCase } = setup([
      appointment(2, 'prof-1'),
      appointment(3, 'prof-2'),
    ]);
    const { upcoming } = await useCase.execute({
      patientId: 'pat-1',
      professionalId: 'prof-2',
      now: NOW,
    });
    expect(procedures(upcoming)).toEqual(['h3']);
  });

  it('Dado histórico longo, Então cada lista tem teto e fica com as mais perto de agora', async () => {
    const many = Array.from({ length: 30 }, (_, i) => [
      appointment(i + 1),
      appointment(-(i + 1)),
    ]).flat();
    const result = await setup(many).useCase.execute({
      patientId: 'pat-1',
      now: NOW,
    });
    expect([PATIENT_UPCOMING_LIMIT, PATIENT_RECENT_LIMIT]).toEqual([20, 10]);
    expect(result.upcoming).toHaveLength(20);
    expect(result.recent).toHaveLength(10);
    expect(procedures(result.upcoming)[0]).toBe('h1');
    expect(procedures(result.recent)[0]).toBe('h-1');
  });

  it('Dado paciente fora do escopo, Então listas vazias e nenhuma leitura de consulta', async () => {
    const { useCase, findByPatientId } = setup([appointment(2)], null);
    expect(await useCase.execute({ patientId: 'x' })).toEqual({
      upcoming: [],
      recent: [],
    });
    expect(findByPatientId).not.toHaveBeenCalled();
  });

  it('Sem `now`, Então vale o relógio do servidor', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW.getTime() + 10 * HOUR));
    const { recent } = await setup([appointment(2)]).useCase.execute({
      patientId: 'pat-1',
    });
    expect(procedures(recent)).toEqual(['h2']);
  });
});
