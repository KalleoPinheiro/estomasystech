import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth/session';
import { sessionScope, writeScope } from '@/lib/auth/tenant-scope';

const getRepositories = vi.fn();
const suggest = vi.fn();
const list = vi.fn();
const built = vi.fn();

vi.mock('@/infrastructure/container', () => ({
  getRepositories: (...args: unknown[]) => getRepositories(...args),
}));
vi.mock('@/application/appointments/suggest-next-slot', () => ({
  SuggestNextSlot: class {
    constructor(...deps: unknown[]) {
      built(...deps);
    }
    execute = suggest;
  },
}));
vi.mock('@/application/appointments/list-patient-appointments', () => ({
  ListPatientAppointments: class {
    constructor(...deps: unknown[]) {
      built(...deps);
    }
    execute = list;
  },
}));

import {
  listPatientAppointmentsFor,
  suggestNextSlotFor,
} from '@/lib/server/data/agenda-lookup';

const REPOS = {
  scheduleConfig: 'grade',
  scheduleAvailability: 'disponibilidade',
  appointments: 'consultas',
  patients: 'pacientes',
};

const sessionOf = (
  role: Session['role'],
  professionalId: string | null = null,
) =>
  ({
    role,
    email: `${role}@example.com`,
    clinicId: 'clinica-a',
    professionalId,
  }) as unknown as Session;

const ADMIN = sessionOf('company_admin');
const INPUT = { day: '2035-10-24', durationMinutes: 60, advance: true };

const found = (id: string) => ({
  appointment: {
    id,
    patientId: 'p1',
    slot: {
      start: new Date('2035-10-24T13:00:00Z'),
      end: new Date('2035-10-24T13:30:00Z'),
    },
    procedure: 'Troca de bolsa',
    price: { cents: 15000 },
    notes: null,
    status: 'cancelled',
    professionalId: null,
    cancellation: null,
  },
  patientName: 'Paciente Sintético',
  patientBirthDate: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  getRepositories.mockResolvedValue(REPOS);
  suggest.mockResolvedValue({ start: new Date('2035-10-24T13:00:00Z') });
  list.mockResolvedValue({ upcoming: [], recent: [] });
});

describe('Feature: horário sugerido no escopo da sessão (AGE-RN-33)', () => {
  it('Dado o admin com profissional escolhido, Quando sugerir, Então repassa o pedido e devolve o início em ISO', async () => {
    await expect(
      suggestNextSlotFor(ADMIN, { ...INPUT, professionalId: 'ana' }),
    ).resolves.toEqual({ startsAt: '2035-10-24T13:00:00.000Z' });

    expect(getRepositories).toHaveBeenCalledWith(writeScope(ADMIN));
    expect(built).toHaveBeenCalledWith('grade', 'disponibilidade');
    expect(suggest).toHaveBeenCalledWith({ ...INPUT, professionalId: 'ana' });
  });

  it('Dado o admin sem profissional e sem horário livre, Quando sugerir, Então pede a grade da clínica e devolve nulo', async () => {
    suggest.mockResolvedValue(null);

    await expect(suggestNextSlotFor(ADMIN, INPUT)).resolves.toEqual({
      startsAt: null,
    });
    expect(suggest).toHaveBeenCalledWith({ ...INPUT, professionalId: null });
  });

  it('Dado o Profissional, Quando sugerir, Então vale o próprio vínculo, e sem vínculo a grade da clínica', async () => {
    await suggestNextSlotFor(sessionOf('profissional', 'ana'), {
      ...INPUT,
      professionalId: 'bruno',
    });
    await suggestNextSlotFor(sessionOf('profissional'), INPUT);

    expect(suggest.mock.calls.map(([input]) => input.professionalId)).toEqual([
      'ana',
      null,
    ]);
  });
});

describe('Feature: consultas do paciente no escopo da sessão (AGE-RN-34)', () => {
  it('Dado o admin, Quando buscar, Então lê na empresa da sessão e converte próximas e recentes', async () => {
    list.mockResolvedValue({
      upcoming: [found('proxima')],
      recent: [found('recente')],
    });

    const result = await listPatientAppointmentsFor(ADMIN, 'p1');

    expect(getRepositories).toHaveBeenCalledWith(sessionScope(ADMIN));
    expect(built).toHaveBeenCalledWith('consultas', 'pacientes');
    expect(list).toHaveBeenCalledWith({
      patientId: 'p1',
      professionalId: undefined,
    });
    expect(result.upcoming).toEqual([
      expect.objectContaining({
        id: 'proxima',
        patientName: 'Paciente Sintético',
      }),
    ]);
    expect(result.recent).toEqual([expect.objectContaining({ id: 'recente' })]);
  });

  it('Dado o Profissional sem vínculo, Quando buscar, Então recebe vazio sem tocar no banco', async () => {
    await expect(
      listPatientAppointmentsFor(sessionOf('profissional'), 'p1'),
    ).resolves.toEqual({ upcoming: [], recent: [] });
    expect(getRepositories).not.toHaveBeenCalled();
  });

  it('Dado o Profissional com vínculo, Quando buscar, Então só as próprias', async () => {
    await listPatientAppointmentsFor(sessionOf('profissional', 'ana'), 'p1');

    expect(list).toHaveBeenCalledWith({
      patientId: 'p1',
      professionalId: 'ana',
    });
  });
});
