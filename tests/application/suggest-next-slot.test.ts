import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SuggestNextSlot } from '@/application/appointments/suggest-next-slot';
import { DEFAULT_SCHEDULE_CONFIG } from '@/domain/scheduling/schedule-config';

const EVENING = new Date('2026-10-28T22:00:00Z');

const setup = (over: {
  config?: typeof DEFAULT_SCHEDULE_CONFIG | null;
  closures?: unknown[];
  windows?: unknown[];
}) => {
  const listClosures = vi.fn().mockResolvedValue(over.closures ?? []);
  const getProfessionalHours = vi.fn().mockResolvedValue(over.windows ?? []);
  const useCase = new SuggestNextSlot(
    { get: async () => over.config ?? null },
    { listClosures, getProfessionalHours },
  );
  return { useCase, listClosures, getProfessionalHours };
};

const input = {
  day: '2026-10-28',
  durationMinutes: 60,
  professionalId: null,
  advance: true,
  now: EVENING,
};

describe('Feature: sugestão de horário da nova consulta (AGE-RN-33)', () => {
  beforeEach(() => vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo'));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('Dado hoje encerrado, Quando pode avançar, Então lê os bloqueios do período e sugere amanhã', async () => {
    const { useCase, listClosures, getProfessionalHours } = setup({});
    const slot = await useCase.execute(input);

    expect(slot?.start.toISOString()).toBe('2026-10-29T11:00:00.000Z');
    expect(slot?.durationMinutes).toBe(60);
    expect(listClosures).toHaveBeenCalledWith({
      from: '2026-10-28',
      to: '2026-12-27',
    });
    expect(getProfessionalHours).not.toHaveBeenCalled();
  });

  it('Dado o dia escolhido, Quando não pode avançar, Então fica nele', async () => {
    const { useCase, listClosures } = setup({});
    expect(await useCase.execute({ ...input, advance: false })).toBeNull();
    expect(listClosures).toHaveBeenCalledWith({
      from: '2026-10-28',
      to: '2026-10-28',
    });
  });

  it('Dados grade própria, profissional e ausência, Então todos valem', async () => {
    const { useCase, getProfessionalHours } = setup({
      config: { ...DEFAULT_SCHEDULE_CONFIG, startHour: 7 },
      closures: [
        {
          id: 'c',
          professionalId: 'prof-1',
          startsOn: '2026-10-29',
          endsOn: '2026-10-29',
          reason: 'Congresso',
          createdAt: EVENING,
        },
      ],
      windows: [
        { weekday: 4, startMinute: 420, endMinute: 600 },
        { weekday: 5, startMinute: 420, endMinute: 600 },
      ],
    });
    const slot = await useCase.execute({ ...input, professionalId: 'prof-1' });

    expect(getProfessionalHours).toHaveBeenCalledWith('prof-1');
    expect(slot?.start.toISOString()).toBe('2026-10-30T10:00:00.000Z');
  });

  it('Sem `now`, Então vale o relógio do servidor', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-28T12:50:00Z'));
    const slot = await setup({}).useCase.execute({ ...input, now: undefined });
    expect(slot?.start.toISOString()).toBe('2026-10-28T13:00:00.000Z');
  });
});
