import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type AttendanceRules,
  NEXT_SLOT_LOOKAHEAD_DAYS,
  nextAttendanceSlot,
} from '@/domain/scheduling/next-slot';
import type { ScheduleClosure } from '@/domain/scheduling/schedule-availability';
import { DEFAULT_SCHEDULE_CONFIG } from '@/domain/scheduling/schedule-config';
import { formatDateTime } from '@/lib/format';

// 2026-10-28 é quarta-feira; a clínica está em São Paulo (UTC−3).
const WEDNESDAY = '2026-10-28';
const at = (clock: string, day = WEDNESDAY) =>
  new Date(`${day}T${clock}:00-03:00`);

const closure = (over: Partial<ScheduleClosure>): ScheduleClosure => ({
  id: 'c',
  professionalId: null,
  startsOn: WEDNESDAY,
  endsOn: WEDNESDAY,
  reason: 'Feriado',
  createdAt: at('08:00'),
  ...over,
});

const suggest = (
  now: Date,
  {
    day = WEDNESDAY,
    durationMinutes = 60,
    lookaheadDays,
    ...rules
  }: Partial<AttendanceRules> & {
    day?: string;
    durationMinutes?: number;
    lookaheadDays?: number;
  } = {},
) => {
  const slot = nextAttendanceSlot({
    day,
    now,
    durationMinutes,
    lookaheadDays,
    rules: {
      config: DEFAULT_SCHEDULE_CONFIG,
      closures: [],
      professionalId: null,
      windows: [],
      ...rules,
    },
  });
  return slot && formatDateTime(slot.start.toISOString());
};

describe('Feature: próximo horário de atendimento (AGE-RN-33)', () => {
  beforeEach(() => vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo'));
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['antes de abrir', '06:00', '28/10/2026 08:00'],
    ['na hora exata de abrir', '08:00', '28/10/2026 08:15'],
    ['no meio do expediente', '14:07', '28/10/2026 14:15'],
    ['no último horário que cabe', '16:59', '28/10/2026 17:00'],
  ])(
    'Dado agora %s, Então sugere o primeiro horário ainda por vir',
    (_when, clock, expected) => {
      expect(suggest(at(clock))).toBe(expected);
    },
  );

  it('Dado o expediente encerrado, Quando fica só no dia, Então não há sugestão', () => {
    expect(suggest(at('17:00'))).toBeNull();
  });

  it('Dado o expediente encerrado, Quando pode avançar, Então vai para a abertura do dia seguinte', () => {
    expect(suggest(at('17:00'), { lookaheadDays: 1 })).toBe('29/10/2026 08:00');
  });

  it('Dada a sexta encerrada, Quando avança, Então pula o fim de semana', () => {
    expect(
      suggest(at('19:00', '2026-10-30'), {
        day: '2026-10-30',
        lookaheadDays: 3,
      }),
    ).toBe('02/11/2026 08:00');
  });

  it('Dado que o próximo dia útil está além do limite, Então não há sugestão', () => {
    expect(
      suggest(at('19:00', '2026-10-30'), {
        day: '2026-10-30',
        lookaheadDays: 2,
      }),
    ).toBeNull();
  });

  it('Dado o almoço, Então a consulta que o invadiria passa para a volta, mesmo fora do passo de 15 min', () => {
    const config = {
      ...DEFAULT_SCHEDULE_CONFIG,
      lunchBreak: { startMinute: 12 * 60, endMinute: 13 * 60 + 10 },
    };
    expect(suggest(at('11:00'), { config })).toBe('28/10/2026 13:10');
    expect(suggest(at('11:00'), { config, durationMinutes: 30 })).toBe(
      '28/10/2026 11:15',
    );
  });

  it('Dada a clínica fechada no dia, Então só sugere se puder avançar', () => {
    const closures = [closure({})];
    expect(suggest(at('07:00'), { closures })).toBeNull();
    expect(suggest(at('07:00'), { closures, lookaheadDays: 1 })).toBe(
      '29/10/2026 08:00',
    );
  });

  it('Dada a ausência de um profissional, Então só atrapalha a consulta dele', () => {
    const closures = [closure({ professionalId: 'prof-1' })];
    expect(
      suggest(at('07:00'), { closures, professionalId: 'prof-1' }),
    ).toBeNull();
    expect(suggest(at('07:00'), { closures, professionalId: 'prof-2' })).toBe(
      '28/10/2026 08:00',
    );
  });

  it('Dado o horário do profissional, Então começa na janela dele, mesmo fora do passo de 15 min', () => {
    const windows = [
      { weekday: 3, startMinute: 14 * 60 + 20, endMinute: 16 * 60 },
      { weekday: 3, startMinute: 9 * 60 + 5, endMinute: 10 * 60 + 5 },
    ];
    expect(suggest(at('07:00'), { windows })).toBe('28/10/2026 09:05');
    expect(suggest(at('09:30'), { windows })).toBe('28/10/2026 14:20');
  });

  it('Dada a data escolhida à frente, Então sugere a abertura dela', () => {
    expect(suggest(at('15:00'), { day: '2026-10-30' })).toBe(
      '30/10/2026 08:00',
    );
  });

  it('Dada falha que não é regra de atendimento, Então ela não é engolida', () => {
    const closures = [null as unknown as ScheduleClosure];
    expect(() => suggest(at('07:00'), { closures })).toThrow(TypeError);
  });

  it('O limite de busca é de 60 dias', () => {
    expect(NEXT_SLOT_LOOKAHEAD_DAYS).toBe(60);
  });
});
