import { and, eq, isNull, like, type SQL, sql } from 'drizzle-orm';
import { AuditEvent } from '@/domain/audit/audit-event';
import type { FieldCipher } from '@/lib/data-cipher';
import type { AppDb } from './db';
import { DrizzleAuditEventRepository } from './drizzle-audit-event-repository';
import { auditEvents, userAccounts } from './schema';

/** Ator do evento que registra a própria conversão. */
export const AUDIT_ACTOR_IDS_JOB = 'audit-actor-ids-job';

/** Contagem de valores (não de pessoas) na trilha; nunca leva o e-mail. */
export interface AuditActorIdsSummary {
  /** `actor_id` e `resource_id` de sessão com e-mail de uma conta conhecida. */
  convertible: number;
  /** E-mail sem conta correspondente, ou de mais de uma: fica como está. */
  unmatched: number;
}

interface KnownAccount {
  id: string;
  clinicId: string | null;
  email: string;
}

type EmailColumn = typeof auditEvents.actorId | typeof auditEvents.resourceId;

interface EmailGroup {
  clinicId: string | null;
  actorRole: string;
  value: string;
  total: number;
}

/**
 * A conta do e-mail: a da empresa do evento; no evento do super_admin, a de
 * sistema; no evento de plataforma, a única conta com esse e-mail. Duas contas
 * possíveis não viram palpite (o mesmo e-mail pode existir em duas empresas).
 */
function accountIdFor(
  accounts: readonly KnownAccount[],
  group: EmailGroup,
): string | null {
  const email = group.value.trim().toLowerCase();
  const sameEmail = accounts.filter((account) => account.email === email);
  const owner = group.actorRole === 'super_admin' ? null : group.clinicId;
  const inOwner = sameEmail.filter((account) => account.clinicId === owner);
  if (inOwner.length === 1) return inOwner[0].id;
  return group.clinicId === null && sameEmail.length === 1
    ? sameEmail[0].id
    : null;
}

async function emailGroups(
  db: AppDb,
  column: EmailColumn,
  scope: SQL | undefined,
): Promise<EmailGroup[]> {
  return db
    .select({
      clinicId: auditEvents.clinicId,
      actorRole: auditEvents.actorRole,
      value: column,
      total: sql<number>`count(*)::int`,
    })
    .from(auditEvents)
    .where(and(like(column, '%@%'), scope))
    .groupBy(auditEvents.clinicId, auditEvents.actorRole, column);
}

async function convertColumn(
  db: AppDb,
  accounts: readonly KnownAccount[],
  name: 'actorId' | 'resourceId',
  apply: boolean,
): Promise<AuditActorIdsSummary> {
  const column = auditEvents[name];
  // No recurso, só a sessão (login e logout antigos) guardava o e-mail da conta.
  const scope =
    name === 'resourceId' ? eq(auditEvents.resourceType, 'session') : undefined;
  const summary = { convertible: 0, unmatched: 0 };
  for (const group of await emailGroups(db, column, scope)) {
    const id = accountIdFor(accounts, group);
    if (id === null) {
      summary.unmatched += group.total;
      continue;
    }
    summary.convertible += group.total;
    if (!apply) continue;
    await db
      .update(auditEvents)
      .set({ [name]: id })
      .where(
        and(
          eq(column, group.value),
          eq(auditEvents.actorRole, group.actorRole),
          group.clinicId === null
            ? isNull(auditEvents.clinicId)
            : eq(auditEvents.clinicId, group.clinicId),
          scope,
        ),
      );
  }
  return summary;
}

/**
 * Troca, nos eventos antigos da trilha, o e-mail pelo id da conta (DEV-262,
 * ADR-112). Única exceção ao "só acréscimo" além da retenção: muda o
 * identificador do ator, nunca quando, o quê ou em quem. Sem `apply` só conta.
 * Com `apply`, tudo numa transação, com o evento que registra a conversão.
 * Exige conexão de sistema: percorre todas as empresas. Idempotente.
 */
export async function convertAuditActorIds(
  db: AppDb,
  cipher: FieldCipher,
  { apply }: { apply: boolean },
): Promise<AuditActorIdsSummary> {
  return db.transaction(async (transaction) => {
    const tx = transaction as unknown as AppDb;
    const rows = await tx
      .select({
        id: userAccounts.id,
        clinicId: userAccounts.clinicId,
        email: userAccounts.email,
      })
      .from(userAccounts)
      .where(isNull(userAccounts.anonymizedAt));
    const accounts = rows.map((row) => ({
      ...row,
      email: cipher.decrypt(row.email),
    }));
    const actors = await convertColumn(tx, accounts, 'actorId', apply);
    const sessions = await convertColumn(tx, accounts, 'resourceId', apply);
    const summary = {
      convertible: actors.convertible + sessions.convertible,
      unmatched: actors.unmatched + sessions.unmatched,
    };
    if (apply && summary.convertible > 0) {
      await new DrizzleAuditEventRepository(tx, null).save(
        AuditEvent.create({
          clinicId: null,
          actorRole: 'system',
          actorId: AUDIT_ACTOR_IDS_JOB,
          action: 'update',
          resourceType: 'audit-trail',
          resourceId: 'actor-ids',
          detail: `convertidos=${summary.convertible};sem_conta=${summary.unmatched}`,
        }),
      );
    }
    return summary;
  });
}
