import {
  NEXT_SLOT_LOOKAHEAD_DAYS,
  nextAttendanceSlot,
} from '@/domain/scheduling/next-slot';
import {
  localDateKey,
  type ScheduleAvailabilityRepository,
} from '@/domain/scheduling/schedule-availability';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type ScheduleConfigRepository,
} from '@/domain/scheduling/schedule-config';
import type { TimeSlot } from '@/domain/shared/time-slot';
import { zonedInstant } from '@/domain/shared/time-zone';

export interface SuggestNextSlotInput {
  /** Dia da clínica, `AAAA-MM-DD`. */
  day: string;
  durationMinutes: number;
  professionalId: string | null;
  /** Procura nos dias seguintes quando o dia pedido não tem mais horário. */
  advance: boolean;
  now?: Date;
}

/**
 * Horário com que o formulário de nova consulta abre (AGE-RN-33). Só sugere:
 * quem decide se o horário pode ser gravado segue sendo `ScheduleAppointment`.
 */
export class SuggestNextSlot {
  constructor(
    private readonly scheduleConfig: Pick<ScheduleConfigRepository, 'get'>,
    private readonly availability: Pick<
      ScheduleAvailabilityRepository,
      'listClosures' | 'getProfessionalHours'
    >,
  ) {}

  async execute(input: SuggestNextSlotInput): Promise<TimeSlot | null> {
    const lookaheadDays = input.advance ? NEXT_SLOT_LOOKAHEAD_DAYS : 0;
    const [year, month, day] = input.day.split('-').map(Number);
    const lastDay = localDateKey(
      zonedInstant(year, month, day + lookaheadDays),
    );
    const [config, closures, windows] = await Promise.all([
      this.scheduleConfig.get(),
      this.availability.listClosures({ from: input.day, to: lastDay }),
      input.professionalId
        ? this.availability.getProfessionalHours(input.professionalId)
        : [],
    ]);
    return nextAttendanceSlot({
      day: input.day,
      now: input.now ?? new Date(),
      durationMinutes: input.durationMinutes,
      lookaheadDays,
      rules: {
        config: config ?? DEFAULT_SCHEDULE_CONFIG,
        closures,
        professionalId: input.professionalId,
        windows,
      },
    });
  }
}
