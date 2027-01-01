import type { AuditEvent } from '@/domain/audit/audit-event';
import type { Session } from '@/lib/auth/session';

/**
 * Ator de um evento de auditoria montado à mão (dentro de transação): papel e
 * id da conta, nunca o e-mail da sessão (ADR-112).
 */
export const sessionActor = (
  session: Pick<Session, 'role' | 'accountId'>,
): { actorRole: string; actorId: string } => ({
  actorRole: session.role,
  actorId: session.accountId,
});

/** Ids distintos dos atores de uma página da trilha, para resolver o e-mail em lote. */
export const actorIdsOf = (events: readonly AuditEvent[]): string[] => [
  ...new Set(events.map((event) => event.actorId)),
];
