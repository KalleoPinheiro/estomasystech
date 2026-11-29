import { describe, expect, it, vi } from 'vitest';
import {
  AddDressingRecord,
  type AddDressingRecordRepos,
  FUTURE_APPOINTMENT_MESSAGE,
} from '@/application/clinical/add-dressing-record';
import { ValidationError } from '@/domain/shared/errors';
import { startOfZonedDayAfter } from '@/domain/shared/time-zone';

const PATIENT = 'pac-1';
/** Relógio fixo: o "hoje" da clínica é o dia desta hora. */
const NOW = new Date('2026-11-29T15:00:00Z');
const END_OF_TODAY = startOfZonedDayAfter(NOW);

const setup = (start: Date) => {
  const save = vi.fn(async () => undefined);
  const repos = {
    dressingRecords: { save },
    patients: { findById: vi.fn(async (id: string) => ({ id })) },
    appointments: {
      findById: vi.fn(async (id: string) => ({
        id,
        patientId: PATIENT,
        slot: { start },
      })),
    },
    conditions: { findById: vi.fn() },
    supplies: { findById: vi.fn() },
  };
  return {
    save,
    useCase: new AddDressingRecord(
      repos as unknown as AddDressingRecordRepos,
      () => NOW,
    ),
  };
};

const input = {
  patientId: PATIENT,
  appointmentId: 'apt-1',
  content: {
    painBefore: null,
    removal: null,
    cleansingMethod: null,
    cleansingSolution: null,
    debridementType: null,
    debridementResult: null,
    adjuvantTherapy: null,
    periwoundProtection: null,
    primaryCover: 'Alginato',
    secondaryCover: null,
    fixation: null,
    guidance: null,
    painAfter: null,
    nextChangeOn: '2026-12-02',
  },
  items: [],
};

describe('Feature: servidor recusa curativo em consulta futura (#1026)', () => {
  it('Dado consulta a partir da meia-noite de amanhã no fuso da clínica, Quando registra, Então recusa com a mensagem e nada grava', async () => {
    const { useCase, save } = setup(END_OF_TODAY);

    const error = await useCase.execute(input).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as Error).message).toBe(FUTURE_APPOINTMENT_MESSAGE);
    expect(FUTURE_APPOINTMENT_MESSAGE).toBe(
      'O curativo é registrado numa consulta de hoje ou já realizada',
    );
    expect(save).not.toHaveBeenCalled();
  });

  it('Dado consulta mais tarde hoje, Quando registra, Então grava', async () => {
    const { useCase, save } = setup(new Date(END_OF_TODAY.getTime() - 1));

    await useCase.execute(input);

    expect(save).toHaveBeenCalledTimes(1);
  });

  it('Dado o relógio padrão, Quando registra numa consulta passada, Então grava', async () => {
    const save = vi.fn(async () => undefined);
    const useCase = new AddDressingRecord({
      dressingRecords: { save },
      patients: { findById: async (id: string) => ({ id }) },
      appointments: {
        findById: async (id: string) => ({
          id,
          patientId: PATIENT,
          slot: { start: new Date('2020-01-01T12:00:00Z') },
        }),
      },
      conditions: { findById: vi.fn() },
      supplies: { findById: vi.fn() },
    } as unknown as AddDressingRecordRepos);

    await useCase.execute(input);

    expect(save).toHaveBeenCalledTimes(1);
  });
});
