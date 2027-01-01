import Link from 'next/link';
import type { AppointmentDto } from '@/lib/dto';
import { newEvolutionHref, takesClinicalRecord } from '@/lib/evolution-link';

/**
 * Da consulta direto para a evolução dela (DEV-267). Some quando o papel não
 * acessa evoluções ou a consulta é futura, cancelada ou falta. Não muda o status
 * da consulta; a autoria continua vindo da sessão no servidor.
 */
export function RecordEvolutionLink({
  appointment,
  canRecord,
  label,
}: {
  appointment: AppointmentDto;
  /** Papel com acesso às evoluções, pela matriz da API (`EVOLUTIONS_API`). */
  canRecord: boolean;
  /** Nome acessível quando a tela repete o link, um por consulta. */
  label?: string;
}) {
  if (!canRecord || !takesClinicalRecord(appointment, new Date())) return null;
  return (
    <Link
      href={newEvolutionHref(appointment)}
      aria-label={label}
      className="inline-flex min-h-11 shrink-0 items-center font-medium text-accent-ink text-sm hover:underline"
    >
      Registrar evolução
    </Link>
  );
}
