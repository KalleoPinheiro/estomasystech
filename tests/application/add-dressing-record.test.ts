import { describe, expect, it, vi } from 'vitest';
import {
  AddDressingRecord,
  type AddDressingRecordInput,
  type AddDressingRecordRepos,
} from '@/application/clinical/add-dressing-record';
import { NotFoundError } from '@/domain/shared/errors';

const PATIENT = 'pac-1';

/** Paciente, consulta, ferida e insumos que existem; o resto devolve vazio. */
const setup = (
  overrides: {
    appointmentPatient?: string | null;
    conditionPatient?: string | null;
    supplies?: string[];
  } = {},
) => {
  const save = vi.fn(async () => undefined);
  const appointmentPatient =
    overrides.appointmentPatient === undefined
      ? PATIENT
      : overrides.appointmentPatient;
  const conditionPatient =
    overrides.conditionPatient === undefined
      ? PATIENT
      : overrides.conditionPatient;
  const supplies = new Set(overrides.supplies ?? ['ins-1']);
  const repos = {
    dressingRecords: { save },
    patients: {
      findById: vi.fn(async (id: string) => (id === PATIENT ? { id } : null)),
    },
    appointments: {
      findById: vi.fn(async (id: string) =>
        appointmentPatient
          ? {
              id,
              patientId: appointmentPatient,
              slot: { start: new Date('2020-01-01T12:00:00Z') },
            }
          : null,
      ),
    },
    conditions: {
      findById: vi.fn(async (id: string) =>
        conditionPatient ? { id, patientId: conditionPatient } : null,
      ),
    },
    supplies: {
      findById: vi.fn(async (id: string) => (supplies.has(id) ? { id } : null)),
    },
  };
  return {
    repos,
    save,
    useCase: new AddDressingRecord(repos as unknown as AddDressingRecordRepos),
  };
};

const input = (
  extra: Partial<AddDressingRecordInput> = {},
): AddDressingRecordInput => ({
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
    primaryCover: 'Hidrocoloide',
    secondaryCover: null,
    fixation: null,
    guidance: null,
    painAfter: null,
    nextChangeOn: '2031-01-05',
  },
  items: [],
  ...extra,
});

const notFound = async (
  attempt: Promise<unknown>,
  save: ReturnType<typeof vi.fn>,
  message: RegExp,
) => {
  const error = await attempt.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(NotFoundError);
  expect((error as Error).message).toMatch(message);
  expect(save).not.toHaveBeenCalled();
};

describe('Feature: Registrar curativo em etapas (#963, T4)', () => {
  it('Dado paciente inexistente, Quando registra, Então responde não encontrado e nada grava', async () => {
    const { useCase, save } = setup();
    await notFound(
      useCase.execute(input({ patientId: 'pac-x' })),
      save,
      /Paciente/,
    );
  });

  it.each([
    ['inexistente', null],
    ['de outro paciente', 'pac-2'],
  ])(
    'Dada consulta %s, Quando registra, Então responde não encontrado e nada grava',
    async (_, owner) => {
      const { useCase, save, repos } = setup({ appointmentPatient: owner });
      await notFound(useCase.execute(input()), save, /Consulta/);
      expect(repos.appointments.findById).toHaveBeenCalledWith('apt-1');
    },
  );

  it.each([
    ['inexistente', null],
    ['de outro paciente', 'pac-2'],
  ])(
    'Dada ferida %s, Quando registra ligado a ela, Então responde não encontrado e nada grava',
    async (_, owner) => {
      const { useCase, save, repos } = setup({ conditionPatient: owner });
      await notFound(
        useCase.execute(input({ conditionId: 'cond-1' })),
        save,
        /Condição/,
      );
      expect(repos.conditions.findById).toHaveBeenCalledWith('cond-1');
    },
  );

  it('Dado curativo sem ferida, Quando registra, Então nem consulta a ferida', async () => {
    const { useCase, repos, save } = setup({ conditionPatient: null });

    await useCase.execute(input({ conditionId: null }));

    expect(repos.conditions.findById).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('Dado insumo inexistente, Quando registra, Então responde não encontrado e nada grava', async () => {
    const { useCase, save } = setup({ supplies: ['ins-1'] });
    await notFound(
      useCase.execute(
        input({
          items: [
            { role: 'solucao', supplyId: 'ins-1', quantity: 1 },
            { role: 'fixacao', supplyId: 'sumiu', quantity: 1 },
          ],
        }),
      ),
      save,
      /Insumo/,
    );
  });

  it('Dado o mesmo insumo em etapas e com espaço, Quando registra, Então confere o insumo uma vez, sem o espaço, e grava', async () => {
    const { useCase, repos, save } = setup({ supplies: ['ins-1'] });

    const record = await useCase.execute(
      input({
        conditionId: 'cond-1',
        professionalId: 'prof-1',
        items: [
          { role: 'solucao', supplyId: ' ins-1 ', quantity: 1 },
          { role: 'fixacao', supplyId: 'ins-1', quantity: 2 },
        ],
      }),
    );

    expect(repos.supplies.findById).toHaveBeenCalledTimes(1);
    expect(repos.supplies.findById).toHaveBeenCalledWith('ins-1');
    expect(save).toHaveBeenCalledWith(record);
    expect(record).toMatchObject({
      patientId: PATIENT,
      appointmentId: 'apt-1',
      conditionId: 'cond-1',
      professionalId: 'prof-1',
    });
    expect(record.items.map((item) => item.quantity)).toEqual([1, 2]);
  });
});
