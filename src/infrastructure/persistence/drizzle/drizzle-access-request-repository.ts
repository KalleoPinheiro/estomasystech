import { and, asc, count, eq, gt, lt, ne, or, sql } from 'drizzle-orm';
import {
  AccessRequest,
  type AccessRequestStatus,
} from '@/domain/access-request/access-request';
import type { AccessRequestRepository } from '@/domain/access-request/access-request-repository';
import { type BlindIndex, blindIndexFromEnv } from '@/lib/blind-index';
import { dataCipherFromEnv, type FieldCipher } from '@/lib/data-cipher';
import type { AppDb } from './db';
import { accessRequests } from './schema';

type Row = typeof accessRequests.$inferSelect;

/** "Empresa" do hash: quem pede acesso ainda não tem nenhuma. */
export const ACCESS_REQUEST_INDEX_SCOPE = 'access-request';

/** Trava da fila: contar e confirmar não se misturam com outra confirmação. */
const QUEUE_LOCK = 'access-requests-queue';

/**
 * Dado da plataforma (DEV-274, ADR-126): o `clinic_id` nasce nulo e só recebe a
 * empresa criada na aprovação. Só o escopo de sistema lê pelo repositório.
 */
export class DrizzleAccessRequestRepository implements AccessRequestRepository {
  constructor(
    private readonly db: AppDb,
    private readonly cipherSource: () => FieldCipher = dataCipherFromEnv,
    private readonly blindIndexSource: () => BlindIndex = blindIndexFromEnv,
  ) {}

  async create(request: AccessRequest): Promise<void> {
    await this.db.insert(accessRequests).values(this.toRow(request));
  }

  async replacePending(request: AccessRequest): Promise<boolean> {
    const row = this.toRow(request);
    return this.db.transaction(async (tx) => {
      await tx
        .delete(accessRequests)
        .where(
          and(
            eq(accessRequests.emailHash, row.emailHash),
            eq(accessRequests.status, 'pending'),
          ),
        );
      const written = await tx
        .insert(accessRequests)
        .values(row)
        .onConflictDoNothing()
        .returning({ id: accessRequests.id });
      return written.length > 0;
    });
  }

  async findPendingByConfirmation(
    confirmationHash: string,
    now: Date,
  ): Promise<AccessRequest | null> {
    const [row] = await this.db
      .select()
      .from(accessRequests)
      .where(
        and(
          eq(accessRequests.confirmationHash, confirmationHash),
          eq(accessRequests.status, 'pending'),
          gt(accessRequests.confirmationExpiresAt, now),
        ),
      );
    return row ? this.toRequest(row) : null;
  }

  async findById(id: string): Promise<AccessRequest | null> {
    const [row] = await this.db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.id, id));
    return row ? this.toRequest(row) : null;
  }

  async findVisible(): Promise<AccessRequest[]> {
    const rows = await this.db
      .select()
      .from(accessRequests)
      .where(ne(accessRequests.status, 'pending'))
      .orderBy(asc(accessRequests.confirmedAt), asc(accessRequests.id));
    return rows.map((row) => this.toRequest(row));
  }

  async countConfirmed(): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(accessRequests)
      .where(eq(accessRequests.status, 'confirmed'));
    return row.total;
  }

  async saveTransition(
    request: AccessRequest,
    from: 'pending' | 'confirmed',
  ): Promise<boolean> {
    const { id, ...values } = this.toRow(request);
    const written = await this.db
      .update(accessRequests)
      .set(values)
      .where(and(eq(accessRequests.id, id), eq(accessRequests.status, from)))
      .returning({ id: accessRequests.id });
    return written.length > 0;
  }

  async exclusively<T>(
    work: (requests: AccessRequestRepository) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${QUEUE_LOCK}, 0))`,
      );
      return work(
        new DrizzleAccessRequestRepository(
          tx as unknown as AppDb,
          this.cipherSource,
          this.blindIndexSource,
        ),
      );
    });
  }

  /** O CPF é cifrado e a fila tem teto: compara em memória, sem índice novo. */
  async hasOtherConfirmedWithSameCpf(request: AccessRequest): Promise<boolean> {
    const { cpf } = request.confirmedContact();
    const rows = await this.db
      .select({ cpf: accessRequests.cpf })
      .from(accessRequests)
      .where(
        and(
          eq(accessRequests.status, 'confirmed'),
          ne(accessRequests.id, request.id),
        ),
      );
    const cipher = this.cipherSource();
    return rows.some((row) => cipher.decryptNullable(row.cpf) === cpf);
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(accessRequests).where(eq(accessRequests.id, id));
  }

  async deleteExpired(cutoffs: {
    pending: Date;
    settled: Date;
  }): Promise<number> {
    const lastChange = sql`coalesce(${accessRequests.decidedAt}, ${accessRequests.confirmedAt})`;
    const deleted = await this.db
      .delete(accessRequests)
      .where(
        or(
          and(
            eq(accessRequests.status, 'pending'),
            lt(accessRequests.createdAt, cutoffs.pending),
          ),
          and(
            ne(accessRequests.status, 'pending'),
            sql`${lastChange} < ${cutoffs.settled.toISOString()}::timestamptz`,
          ),
        ),
      )
      .returning({ id: accessRequests.id });
    return deleted.length;
  }

  private toRow(request: AccessRequest): Row {
    const { createdClinicId, confirmation, ...state } = request.toState();
    const cipher = this.cipherSource();
    const emailHash = this.blindIndexSource().hash(
      ACCESS_REQUEST_INDEX_SCOPE,
      'email',
      state.email,
    );
    return {
      ...state,
      clinicId: createdClinicId,
      confirmationHash: confirmation?.hash ?? null,
      confirmationExpiresAt: confirmation?.expiresAt ?? null,
      email: cipher.encrypt(state.email),
      emailHash: emailHash as string,
      cpf: cipher.encryptNullable(state.cpf),
      phone: cipher.encryptNullable(state.phone),
      refusalNote: cipher.encryptNullable(state.refusalNote),
    };
  }

  private toRequest({
    emailHash: _emailHash,
    clinicId,
    confirmationHash: hash,
    confirmationExpiresAt: expiresAt,
    ...row
  }: Row): AccessRequest {
    const cipher = this.cipherSource();
    return AccessRequest.restore({
      ...row,
      createdClinicId: clinicId,
      confirmation: hash && expiresAt ? { hash, expiresAt } : undefined,
      status: row.status as AccessRequestStatus,
      email: cipher.decrypt(row.email),
      cpf: cipher.decryptNullable(row.cpf),
      phone: cipher.decryptNullable(row.phone),
      refusalNote: cipher.decryptNullable(row.refusalNote),
    });
  }
}
