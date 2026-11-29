import type { DressingContent } from '@/domain/clinical/dressing-record';
import { formatCivilDate } from '@/lib/format';

/**
 * Resumo de uma linha do curativo (#963, T7), mostrado junto da evolução da
 * mesma consulta: cobertura primária, laser quando houve e a próxima troca.
 * Conteúdo anonimizado devolve `null` e a linha não aparece.
 */
export function dressingSummaryText(
  content: DressingContent | null,
): string | null {
  if (!content) return null;
  const parts = [content.primaryCover];
  if (content.secondaryCover) parts.push(`+ ${content.secondaryCover}`);
  if (content.laser) parts.push('com laser');
  return `${parts.join(' ')} · próxima troca ${formatCivilDate(content.nextChangeOn)}`;
}

interface WithAppointment {
  appointmentId: string;
  content: DressingContent | null;
}

/** Resumos dos curativos de uma consulta, na ordem recebida. */
export function dressingSummariesFor(
  records: readonly WithAppointment[],
  appointmentId: string | null,
): string[] {
  if (!appointmentId) return [];
  return records
    .filter((record) => record.appointmentId === appointmentId)
    .map((record) => dressingSummaryText(record.content))
    .filter((text): text is string => text !== null);
}
