'use client';

import { useState } from 'react';
import {
  NEXT_SLOT_LOOKAHEAD_DAYS,
  nextAttendanceSlot,
} from '@/domain/scheduling/next-slot';
import type { ScheduleConfig } from '@/domain/scheduling/schedule-config';
import { instantDayKey } from '@/lib/clinic-calendar';
import type { NextSlotDto } from '@/lib/dto';
import { formatTime } from '@/lib/format';
import { useApiQuery } from '@/lib/use-api-query';

export interface SuggestedSlot {
  date: string;
  startTime: string;
}

interface Suggestion {
  slot: SuggestedSlot;
  /** O servidor respondeu que o dia não tem horário de atendimento. */
  unavailable: boolean;
}

interface SuggestedSlotInput {
  day: string;
  /** O dia foi escolhido no formulário: a sugestão não sai dele. */
  dayChosen: boolean;
  durationMinutes: number;
  professionalId: string;
  scheduleConfig: ScheduleConfig;
  /** Falso quando quem agenda já escolheu a hora. */
  enabled: boolean;
}

const toSlot = (instant: string | Date): SuggestedSlot => {
  const iso = new Date(instant).toISOString();
  return { date: instantDayKey(iso), startTime: formatTime(iso) };
};

function nextSlotUrl(input: {
  day: string;
  durationMinutes: number;
  professionalId: string;
  advance: boolean;
}): string {
  const params = new URLSearchParams({
    date: input.day,
    durationMinutes: String(input.durationMinutes),
  });
  if (input.professionalId) params.set('professionalId', input.professionalId);
  if (input.advance) params.set('advance', '1');
  return `/api/appointments/next-slot?${params}`;
}

const openingSlot = (day: string, config: ScheduleConfig): SuggestedSlot => ({
  date: day,
  startTime: `${String(config.startHour).padStart(2, '0')}:00`,
});

/**
 * Próximo horário de atendimento para abrir a nova consulta (AGE-RN-33). A
 * grade da clínica responde na hora; feriado, ausência e horário do profissional
 * vêm do servidor e refinam a sugestão. Se a rota falhar, fica a da grade: o
 * horário é conferido de novo ao gravar.
 */
export function useSuggestedSlot({
  day,
  dayChosen,
  durationMinutes,
  professionalId,
  scheduleConfig,
  enabled,
}: SuggestedSlotInput): Suggestion {
  // "Agora" da abertura do formulário: a sugestão não anda sozinha na tela.
  const [now] = useState(() => new Date());
  const advance = !dayChosen && day === instantDayKey(now);
  const active = enabled && day !== '';

  const { data } = useApiQuery<NextSlotDto>(
    active
      ? nextSlotUrl({ day, durationMinutes, professionalId, advance })
      : null,
  );

  if (data?.startsAt) {
    return { slot: toSlot(data.startsAt), unavailable: false };
  }
  // Nulo é resposta (fechamento, ausência, dia sem grade), não falta dela: a
  // grade da clínica não conhece esses casos e sugeriria uma hora recusada.
  if (data?.startsAt === null) {
    return { slot: { date: day, startTime: '' }, unavailable: true };
  }
  const local = active
    ? nextAttendanceSlot({
        day,
        now,
        durationMinutes,
        lookaheadDays: advance ? NEXT_SLOT_LOOKAHEAD_DAYS : 0,
        rules: {
          config: scheduleConfig,
          closures: [],
          professionalId: null,
          windows: [],
        },
      })
    : null;
  return {
    slot: local ? toSlot(local.start) : openingSlot(day, scheduleConfig),
    unavailable: false,
  };
}
