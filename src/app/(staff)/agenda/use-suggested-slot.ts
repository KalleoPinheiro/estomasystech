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
}: SuggestedSlotInput): SuggestedSlot {
  // "Agora" da abertura do formulário: a sugestão não anda sozinha na tela.
  const [now] = useState(() => new Date());
  const advance = !dayChosen && day === instantDayKey(now);
  const active = enabled && day !== '';

  const params = new URLSearchParams({
    date: day,
    durationMinutes: String(durationMinutes),
  });
  if (professionalId) params.set('professionalId', professionalId);
  if (advance) params.set('advance', '1');
  const { data } = useApiQuery<NextSlotDto>(
    active ? `/api/appointments/next-slot?${params}` : null,
  );

  if (data?.startsAt) {
    return toSlot(data.startsAt);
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
  return local
    ? toSlot(local.start)
    : {
        date: day,
        startTime: `${String(scheduleConfig.startHour).padStart(2, '0')}:00`,
      };
}
