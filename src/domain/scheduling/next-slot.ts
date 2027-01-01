import { ValidationError } from '../shared/errors';
import { TimeSlot } from '../shared/time-slot';
import { zonedInstant } from '../shared/time-zone';
import { assertWithinBusinessHours } from './business-hours';
import {
  assertNotClosed,
  assertWithinProfessionalHours,
  type ScheduleClosure,
  type WeeklyWindow,
} from './schedule-availability';
import type { ScheduleConfig } from './schedule-config';

/** Passo entre os inícios sugeridos no formulário da equipe. */
const STEP_MINUTES = 15;
const MINUTE_MS = 60_000;

/** Até quantos dias à frente procurar quando o dia de hoje já acabou. */
export const NEXT_SLOT_LOOKAHEAD_DAYS = 60;

/** As regras de atendimento já existentes, sem os conflitos com outras consultas. */
export interface AttendanceRules {
  config: ScheduleConfig;
  closures: readonly ScheduleClosure[];
  professionalId: string | null;
  /** Janelas semanais do profissional; vazio = só a grade da clínica. */
  windows: readonly WeeklyWindow[];
}

export interface NextSlotInput {
  /** Dia da clínica, `AAAA-MM-DD`. */
  day: string;
  now: Date;
  durationMinutes: number;
  rules: AttendanceRules;
  /** Dias seguintes a tentar quando o dia pedido não tem horário; 0 = só ele. */
  lookaheadDays?: number;
}

/**
 * Primeiro horário de atendimento ainda por vir a partir de `day` (AGE-RN-33):
 * é a sugestão do formulário da equipe, não uma reserva. As regras são as do
 * agendamento (grade, almoço, feriado, ausência, horário do profissional);
 * conflito com outra consulta continua conferido só ao gravar.
 */
export function nextAttendanceSlot(input: NextSlotInput): TimeSlot | null {
  const [year, month, day] = input.day.split('-').map(Number);
  const minutes = candidateMinutes(input.rules);
  for (let ahead = 0; ahead <= (input.lookaheadDays ?? 0); ahead += 1) {
    for (const minute of minutes) {
      const start = zonedInstant(year, month, day + ahead, 0, minute);
      const slot = TimeSlot.create(
        start,
        new Date(start.getTime() + input.durationMinutes * MINUTE_MS),
      );
      if (start > input.now && isAttended(slot, input.rules)) {
        return slot;
      }
    }
  }
  return null;
}

/** Passos da grade mais os inícios que podem cair fora do passo (volta do almoço e janelas). */
function candidateMinutes({ config, windows }: AttendanceRules): number[] {
  const minutes = new Set(windows.map((window) => window.startMinute));
  if (config.lunchBreak) {
    minutes.add(config.lunchBreak.endMinute);
  }
  for (
    let minute = config.startHour * 60;
    minute < config.endHour * 60;
    minute += STEP_MINUTES
  ) {
    minutes.add(minute);
  }
  return [...minutes].sort((a, b) => a - b);
}

function isAttended(slot: TimeSlot, rules: AttendanceRules): boolean {
  try {
    assertWithinBusinessHours(slot, rules.config);
    assertNotClosed(slot, rules.closures, rules.professionalId);
    assertWithinProfessionalHours(slot, rules.windows);
    return true;
  } catch (error) {
    if (error instanceof ValidationError) {
      return false;
    }
    throw error;
  }
}
