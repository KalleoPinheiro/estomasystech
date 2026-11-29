import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AddDressingRecord,
  type AddDressingRecordRepos,
  FUTURE_APPOINTMENT_MESSAGE,
} from '@/application/clinical/add-dressing-record';
import { ValidationError } from '@/domain/shared/errors';

const PATIENT = 'pac-1';
/** Relógio fixo: 29/11/2026 12:00 em São Paulo. */
const NOW = new Date('2026-11-29T15:00:00Z');
/** Meia-noite de 30/11 em São Paulo (UTC-3), escrita à mão. */
const MIDNIGHT_SAO_PAULO = new Date('2026-11-30T03:00:00Z');
const HOST_ZONES = ['UTC', 'America/Sao_Paulo', 'Asia/Tokyo'] as const;

const originalTz = process.env.TZ;
const originalAppTz = process.env.APP_TIMEZONE;
const useZones = (host: string) => {
  process.env.TZ = host;
  process.env.APP_TIMEZONE = 'America/Sao_Paulo';
};
const restore = (key: 'TZ' | 'APP_TIMEZONE', value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};
afterEach(() => {
  restore('TZ', originalTz);
  restore('APP_TIMEZONE', originalAppTz);
});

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
  it.each(HOST_ZONES)(
    'Dado consulta à meia-noite de amanhã em São Paulo (host %s), Quando registra, Então recusa com a mensagem e nada grava',
    async (host) => {
      useZones(host);
      const { useCase, save } = setup(MIDNIGHT_SAO_PAULO);

      const error = await useCase.execute(input).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ValidationError);
      expect((error as Error).message).toBe(FUTURE_APPOINTMENT_MESSAGE);
      expect(FUTURE_APPOINTMENT_MESSAGE).toBe(
        'O curativo é registrado numa consulta de hoje ou já realizada',
      );
      expect(save).not.toHaveBeenCalled();
    },
  );

  it.each(HOST_ZONES)(
    'Dado consulta 1 ms antes da meia-noite em São Paulo (host %s), Quando registra, Então grava',
    async (host) => {
      useZones(host);
      const { useCase, save } = setup(
        new Date(MIDNIGHT_SAO_PAULO.getTime() - 1),
      );

      await useCase.execute(input);

      expect(save).toHaveBeenCalledTimes(1);
    },
  );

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
