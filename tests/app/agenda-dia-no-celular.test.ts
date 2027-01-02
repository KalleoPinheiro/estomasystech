import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  agendaHref,
  parseAgendaQuery,
} from '@/app/(staff)/agenda/agenda-range';

const view = (params: Record<string, string>, phone: boolean) =>
  parseAgendaQuery(params, phone).query.view;

describe('Feature: a Agenda abre no Dia no celular (AGE-RN-35)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 15, 9));
  });
  afterEach(() => vi.useRealTimers());

  it('Sem visão na URL, o celular abre o dia de hoje e o computador, o mês', () => {
    expect(parseAgendaQuery({}, true).query).toMatchObject({
      view: 'day',
      anchor: '2026-10-15',
    });
    expect(view({}, false)).toBe('month');
    expect(view({ nova: '1' }, true)).toBe('day');
  });

  it.each([
    ['mes', 'month'],
    ['semana', 'week'],
    ['dia', 'day'],
  ])(
    'A visão «%s» da URL vale no celular e no computador',
    (visao, expected) => {
      expect(view({ visao }, true)).toBe(expected);
      expect(view({ visao }, false)).toBe(expected);
    },
  );

  it('O link só com o dia, que nasce no mês, segue abrindo o mês no celular', () => {
    expect(view({ dia: '2026-11-01' }, true)).toBe('month');
  });

  it.each(['month', 'week', 'day'] as const)(
    'No celular o link da visão %s volta à mesma visão, em qualquer aparelho',
    (chosen) => {
      const { query } = parseAgendaQuery({}, true);
      for (const anchor of ['2026-10-15', '2026-12-09']) {
        const href = agendaHref({ ...query, view: chosen, anchor });
        const params = Object.fromEntries(
          new URL(href, 'http://x').searchParams,
        );
        expect(view(params, true)).toBe(chosen);
        expect(view(params, false)).toBe(chosen);
      }
    },
  );
});
