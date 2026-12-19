import {
  and,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { stripCpfFromCertSubject } from '@/domain/clinical/prescription-signature';
import {
  ANONYMIZED_CONDITION_TITLE,
  ANONYMIZED_INVOICE_DESCRIPTION,
  ANONYMIZED_MARKER,
  ANONYMIZED_PASSWORD_HASH,
  ANONYMIZED_PATIENT_NAME,
  anonymizedEmail,
} from '@/domain/retention/retention-policy';
import type {
  PendingCalendarEvent,
  PendingPhoto,
  RetentionRepository,
} from '@/domain/retention/retention-repository';
import { dataCipherFromEnv, type FieldCipher } from '@/lib/data-cipher';
import type { AppDb } from './db';
import {
  anamneses,
  appointments,
  auditEvents,
  authTokens,
  carePlanDiagnoses,
  carePlanInterventions,
  carePlanOutcomes,
  carePlans,
  clinicalConditions,
  conditionAssessments,
  conditionPhotos,
  consentRecords,
  dataSubjectRequests,
  dressingRecords,
  evolutionNotes,
  followUps,
  guardians,
  interventionRecords,
  invoicePayments,
  invoices,
  mfaRecoveryCodes,
  nursingPrescriptions,
  outcomeEvaluations,
  partnerShareConsents,
  patientLabExams,
  patients,
  prescriptionSignatures,
  userAccounts,
  userMfa,
  waitlistEntries,
} from './schema';

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];
type Db = AppDb | Tx;

/** Papéis cobertos pela regra de contas inativas (#294; parceiro desde a #311). */
const ACCOUNT_ROLES = [
  'company_admin',
  'atendente',
  'profissional',
  'patient',
  'partner',
  'guardian',
];
const RESOLVED_WAITLIST = ['scheduled', 'removed', 'expired'];

/** Nascimento reduzido ao 1º de janeiro do ano, cifrado; null quando não havia data. */
function birthYearOnly(
  cipher: FieldCipher,
  row: { birthDateEnc: string | null } | undefined,
): string | null {
  if (!row?.birthDateEnc) return null;
  const birth = new Date(cipher.decrypt(row.birthDateEnc));
  return cipher.encrypt(
    new Date(Date.UTC(birth.getUTCFullYear(), 0, 1)).toISOString(),
  );
}

export const RETENTION_NEEDS_CLINIC_SCOPE =
  'Retenção do prontuário, da fila e das contas exige escopo de clínica';

/**
 * Anonimização por prazo (#294). Única escrita permitida sobre a trilha de
 * auditoria, que fora daqui é append-only. Em escopo de sistema (`clinicId`
 * nulo) só a trilha de plataforma é tratada; os demais métodos recusam.
 */
export class DrizzleRetentionRepository implements RetentionRepository {
  constructor(
    private readonly db: AppDb,
    private readonly clinicId: string | null,
    private readonly cipher: FieldCipher = dataCipherFromEnv(),
  ) {}

  private clinic(): string {
    if (this.clinicId === null) {
      throw new Error(RETENTION_NEEDS_CLINIC_SCOPE);
    }
    return this.clinicId;
  }

  async findPatientsDue(cutoff: Date, limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ id: patients.id })
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, this.clinic()),
          isNull(patients.anonymizedAt),
          lt(patients.createdAt, cutoff),
          sql`not ${activitySince(this.db, cutoff)}`,
        ),
      )
      .limit(limit);
    return rows.map((row) => row.id);
  }

  async anonymizePatient(
    patientId: string,
    now: Date,
    cutoff: Date,
  ): Promise<number> {
    const clinicId = this.clinic();
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select({
          guardianId: patients.guardianId,
          birthDateEnc: patients.birthDateEnc,
        })
        .from(patients)
        .where(and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)))
        .limit(1);
      const done = await tx
        .update(patients)
        .set({
          guardianId: null,
          fullName: ANONYMIZED_PATIENT_NAME,
          email: anonymizedEmail(patientId),
          phone: '',
          cpf: null,
          // Só o ano do nascimento sobrevive (ADR-013/017); o nascimento está
          // cifrado, então decifra, trunca e recifra aqui (ADR-096).
          birthDateEnc: birthYearOnly(this.cipher, before),
          cpfHash: null,
          phoneHash: null,
          emailHash: null,
          notes: null,
          active: false,
          anonymizedAt: now,
        })
        .where(
          and(
            eq(patients.id, patientId),
            eq(patients.clinicId, clinicId),
            isNull(patients.anonymizedAt),
            // Reavaliado aqui: atividade nova entre a busca e a transação adia.
            lt(patients.createdAt, cutoff),
            sql`not ${activitySince(tx, cutoff)}`,
          ),
        )
        .returning({ id: patients.id });
      if (done.length === 0) return 0;
      await deleteOrphanGuardian(tx, clinicId, before?.guardianId ?? null);
      await clearClinicalText(tx, clinicId, patientId);
      await clearCarePlanText(tx, clinicId, patientId);
      await clearPrescriptionSignatures(tx, this.cipher, clinicId, patientId);
      await clearSchedulingText(tx, clinicId, patientId);
      await clearBillingText(tx, clinicId, patientId);
      const accounts = await tx
        .select({ id: userAccounts.id })
        .from(userAccounts)
        .where(
          and(
            eq(userAccounts.clinicId, clinicId),
            eq(userAccounts.patientId, patientId),
            isNull(userAccounts.anonymizedAt),
          ),
        );
      await anonymizeAccounts(
        tx,
        clinicId,
        accounts.map((row) => row.id),
        now,
      );
      return 1;
    });
  }

  async findPendingPhotos(limit: number): Promise<PendingPhoto[]> {
    return this.db
      .select({ id: conditionPhotos.id })
      .from(conditionPhotos)
      .innerJoin(
        clinicalConditions,
        eq(clinicalConditions.id, conditionPhotos.conditionId),
      )
      .innerJoin(patients, eq(patients.id, clinicalConditions.patientId))
      .where(
        and(
          eq(conditionPhotos.clinicId, this.clinic()),
          isNull(conditionPhotos.anonymizedAt),
          isNotNull(patients.anonymizedAt),
        ),
      )
      .limit(limit);
  }

  async markPhotoAnonymized(photoId: string, now: Date): Promise<void> {
    await this.db
      .update(conditionPhotos)
      .set({ anonymizedAt: now })
      .where(
        and(
          eq(conditionPhotos.id, photoId),
          eq(conditionPhotos.clinicId, this.clinic()),
        ),
      );
  }

  async findPendingCalendarEvents(
    limit: number,
  ): Promise<PendingCalendarEvent[]> {
    const rows = await this.db
      .select({
        appointmentId: appointments.id,
        googleEventId: appointments.googleEventId,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(
        and(
          eq(appointments.clinicId, this.clinic()),
          isNotNull(appointments.googleEventId),
          isNotNull(patients.anonymizedAt),
        ),
      )
      .limit(limit);
    // O filtro `isNotNull(googleEventId)` acima garante o id do evento.
    return rows.map((row) => ({
      appointmentId: row.appointmentId,
      googleEventId: row.googleEventId as string,
    }));
  }

  async markCalendarEventRemoved(appointmentId: string): Promise<void> {
    await this.db
      .update(appointments)
      // Sobe a versão (DEV-238): uma ação da recepção lida antes não regrava o id.
      .set({ googleEventId: null, version: sql`${appointments.version} + 1` })
      .where(
        and(
          eq(appointments.id, appointmentId),
          eq(appointments.clinicId, this.clinic()),
        ),
      );
  }

  async anonymizeAuditEvents(cutoff: Date): Promise<number> {
    const owner =
      this.clinicId === null
        ? isNull(auditEvents.clinicId)
        : eq(auditEvents.clinicId, this.clinicId);
    const rows = await this.db
      .update(auditEvents)
      .set({
        actorId: ANONYMIZED_MARKER,
        resourceId: ANONYMIZED_MARKER,
        patientId: null,
        detail: null,
      })
      .where(
        and(
          owner,
          lt(auditEvents.occurredAt, cutoff),
          ne(auditEvents.actorId, ANONYMIZED_MARKER),
        ),
      )
      .returning({ id: auditEvents.id });
    return rows.length;
  }

  async expireWaitlistEntries(today: string): Promise<number> {
    const rows = await this.db
      .update(waitlistEntries)
      .set({
        status: 'expired',
        // Fim do período: o instante em que o último dia acaba (UTC, como
        // `resolved_at` das demais resoluções).
        resolvedAt: sql`((${waitlistEntries.toDate} + 1)::timestamp at time zone 'UTC')`,
      })
      .where(
        and(
          eq(waitlistEntries.clinicId, this.clinic()),
          eq(waitlistEntries.status, 'waiting'),
          lt(waitlistEntries.toDate, today),
        ),
      )
      .returning({ id: waitlistEntries.id });
    return rows.length;
  }

  async anonymizeWaitlistEntries(cutoff: Date): Promise<number> {
    const rows = await this.db
      .update(waitlistEntries)
      .set({ patientId: null, notes: null })
      .where(
        and(
          eq(waitlistEntries.clinicId, this.clinic()),
          isNotNull(waitlistEntries.patientId),
          inArray(waitlistEntries.status, RESOLVED_WAITLIST),
          sql`coalesce(${waitlistEntries.resolvedAt}, ${waitlistEntries.createdAt}) < ${cutoff.toISOString()}::timestamptz`,
        ),
      )
      .returning({ id: waitlistEntries.id });
    return rows.length;
  }

  async findInactiveAvatarKeys(cutoff: Date): Promise<string[]> {
    const rows = await this.db
      .select({ key: userAccounts.avatarKey })
      .from(userAccounts)
      .where(
        and(
          eq(userAccounts.clinicId, this.clinic()),
          eq(userAccounts.active, false),
          isNull(userAccounts.anonymizedAt),
          lt(userAccounts.deactivatedAt, cutoff),
          inArray(userAccounts.role, ACCOUNT_ROLES),
          isNotNull(userAccounts.avatarKey),
        ),
      );
    return rows.map((row) => row.key as string); // isNotNull no filtro
  }

  async anonymizeInactiveAccounts(cutoff: Date, now: Date): Promise<number> {
    const clinicId = this.clinic();
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: userAccounts.id })
        .from(userAccounts)
        .where(
          and(
            eq(userAccounts.clinicId, clinicId),
            eq(userAccounts.active, false),
            isNull(userAccounts.anonymizedAt),
            lt(userAccounts.deactivatedAt, cutoff),
            inArray(userAccounts.role, ACCOUNT_ROLES),
          ),
        )
        .for('update');
      const ids = rows.map((row) => row.id);
      await anonymizeAccounts(tx, clinicId, ids, now);
      return ids.length;
    });
  }
}

/** Existe registro da atividade clínica do paciente a partir do corte? */
function activitySince(db: Db, cutoff: Date): SQL {
  const ofPatient = (column: PgColumn) => eq(column, patients.id);
  const since = (table: PgTable, patientColumn: PgColumn, at: PgColumn) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(table)
        .where(and(ofPatient(patientColumn), gte(at, cutoff))),
    );
  const viaCondition = (
    table: PgTable,
    conditionColumn: PgColumn,
    at: PgColumn,
  ) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(table)
        .innerJoin(
          clinicalConditions,
          eq(clinicalConditions.id, conditionColumn),
        )
        .where(and(ofPatient(clinicalConditions.patientId), gte(at, cutoff))),
    );
  const outcomeEvaluated = exists(
    db
      .select({ one: sql`1` })
      .from(outcomeEvaluations)
      .innerJoin(
        carePlanOutcomes,
        eq(carePlanOutcomes.id, outcomeEvaluations.outcomeId),
      )
      .innerJoin(carePlans, eq(carePlans.id, carePlanOutcomes.carePlanId))
      .where(
        and(
          ofPatient(carePlans.patientId),
          gte(outcomeEvaluations.evaluatedAt, cutoff),
        ),
      ),
  );
  const interventionPerformed = exists(
    db
      .select({ one: sql`1` })
      .from(interventionRecords)
      .innerJoin(
        carePlanInterventions,
        eq(carePlanInterventions.id, interventionRecords.interventionId),
      )
      .innerJoin(carePlans, eq(carePlans.id, carePlanInterventions.carePlanId))
      .where(
        and(
          ofPatient(carePlans.patientId),
          gte(interventionRecords.performedAt, cutoff),
        ),
      ),
  );
  return sql`(${or(
    since(appointments, appointments.patientId, appointments.endsAt),
    since(anamneses, anamneses.patientId, anamneses.updatedAt),
    since(evolutionNotes, evolutionNotes.patientId, evolutionNotes.createdAt),
    since(
      dressingRecords,
      dressingRecords.patientId,
      dressingRecords.createdAt,
    ),
    since(
      patientLabExams,
      patientLabExams.patientId,
      patientLabExams.createdAt,
    ),
    since(
      clinicalConditions,
      clinicalConditions.patientId,
      clinicalConditions.createdAt,
    ),
    since(carePlans, carePlans.patientId, carePlans.createdAt),
    viaCondition(
      conditionAssessments,
      conditionAssessments.conditionId,
      conditionAssessments.createdAt,
    ),
    viaCondition(
      conditionPhotos,
      conditionPhotos.conditionId,
      conditionPhotos.createdAt,
    ),
    outcomeEvaluated,
    interventionPerformed,
  )})`;
}

function conditionsOf(tx: Tx, clinicId: string, patientId: string) {
  return tx
    .select({ id: clinicalConditions.id })
    .from(clinicalConditions)
    .where(
      and(
        eq(clinicalConditions.clinicId, clinicId),
        eq(clinicalConditions.patientId, patientId),
      ),
    );
}

/** Anamnese, SOAP, curativo, condições, avaliações e observação das fotos. */
async function clearClinicalText(tx: Tx, clinicId: string, patientId: string) {
  const ofPatient = <T extends { clinicId: PgColumn; patientId: PgColumn }>(
    table: T,
  ) => and(eq(table.clinicId, clinicId), eq(table.patientId, patientId));
  await tx
    .update(anamneses)
    .set({
      comorbidities: '',
      allergies: '',
      medications: '',
      surgicalHistory: '',
      notes: '',
      structured: null,
    })
    .where(ofPatient(anamneses));
  await tx
    .update(evolutionNotes)
    .set({ subjective: '', objective: '', assessment: '', plan: '' })
    .where(ofPatient(evolutionNotes));
  // Curativo em etapas (#963): o registro e a data ficam, as etapas saem.
  await tx
    .update(dressingRecords)
    .set({ content: null })
    .where(ofPatient(dressingRecords));
  // Exames laboratoriais (#967): a data fica, o conteúdo sai.
  await tx
    .update(patientLabExams)
    .set({ content: null })
    .where(ofPatient(patientLabExams));
  await tx
    .update(clinicalConditions)
    .set({ title: ANONYMIZED_CONDITION_TITLE, notes: null })
    .where(ofPatient(clinicalConditions));
  const conditions = conditionsOf(tx, clinicId, patientId);
  await tx
    .update(conditionAssessments)
    .set({ notes: null, skinCondition: null, complications: null })
    .where(inArray(conditionAssessments.conditionId, conditions));
  await tx
    .update(conditionPhotos)
    .set({ patientNote: null })
    .where(inArray(conditionPhotos.conditionId, conditions));
}

/** Texto livre do plano de cuidados (SAE). */
async function clearCarePlanText(tx: Tx, clinicId: string, patientId: string) {
  const plans = tx
    .select({ id: carePlans.id })
    .from(carePlans)
    .where(
      and(eq(carePlans.clinicId, clinicId), eq(carePlans.patientId, patientId)),
    );
  await tx
    .update(carePlans)
    .set({ goals: null })
    .where(
      and(eq(carePlans.clinicId, clinicId), eq(carePlans.patientId, patientId)),
    );
  await tx
    .update(carePlanDiagnoses)
    .set({
      relatedFactors: null,
      definingCharacteristics: null,
      familyCare: null,
    })
    .where(inArray(carePlanDiagnoses.carePlanId, plans));
  await tx
    .update(outcomeEvaluations)
    .set({ notes: null })
    .where(
      inArray(
        outcomeEvaluations.outcomeId,
        tx
          .select({ id: carePlanOutcomes.id })
          .from(carePlanOutcomes)
          .where(inArray(carePlanOutcomes.carePlanId, plans)),
      ),
    );
  await tx
    .update(interventionRecords)
    .set({ notes: null })
    .where(
      inArray(
        interventionRecords.interventionId,
        tx
          .select({ id: carePlanInterventions.id })
          .from(carePlanInterventions)
          .where(inArray(carePlanInterventions.carePlanId, plans)),
      ),
    );
  // Receituário emitido (ADR-116): o número e a data ficam, o conteúdo sai.
  await tx
    .update(nursingPrescriptions)
    .set({ content: null })
    .where(
      and(
        eq(nursingPrescriptions.clinicId, clinicId),
        eq(nursingPrescriptions.patientId, patientId),
      ),
    );
}

/**
 * Assinatura ICP-Brasil dos receituários do paciente (#958, ADR-119): o PDF
 * assinado sai (tem o nome e a prescrição) e o CPF sai do Subject do
 * certificado; nome e conselho da profissional ficam (EQP-RN-08), com número,
 * datas e hashes. O Subject está cifrado: decifra, limpa e recifra.
 */
async function clearPrescriptionSignatures(
  tx: Tx,
  cipher: FieldCipher,
  clinicId: string,
  patientId: string,
) {
  const rows = await tx
    .select({
      prescriptionId: prescriptionSignatures.prescriptionId,
      subject: prescriptionSignatures.signerCertSubject,
    })
    .from(prescriptionSignatures)
    .innerJoin(
      nursingPrescriptions,
      eq(nursingPrescriptions.id, prescriptionSignatures.prescriptionId),
    )
    .where(
      and(
        eq(prescriptionSignatures.clinicId, clinicId),
        eq(nursingPrescriptions.patientId, patientId),
      ),
    );
  for (const row of rows) {
    await tx
      .update(prescriptionSignatures)
      .set({
        signedPdf: null,
        signerCertSubject: cipher.encrypt(
          stripCpfFromCertSubject(cipher.decrypt(row.subject)),
        ),
      })
      .where(
        and(
          eq(prescriptionSignatures.clinicId, clinicId),
          eq(prescriptionSignatures.prescriptionId, row.prescriptionId),
        ),
      );
  }
}

/**
 * Observações da agenda, motivo do retorno, IP dos consentimentos e o texto
 * dos pedidos do titular (#293).
 */
async function clearSchedulingText(
  tx: Tx,
  clinicId: string,
  patientId: string,
) {
  const ofPatient = <T extends { clinicId: PgColumn; patientId: PgColumn }>(
    table: T,
  ) => and(eq(table.clinicId, clinicId), eq(table.patientId, patientId));
  await tx
    .update(appointments)
    // Sobe a versão (DEV-238): uma ação da recepção lida antes não regrava o texto.
    .set({
      notes: null,
      cancelReason: null,
      version: sql`${appointments.version} + 1`,
    })
    .where(ofPatient(appointments));
  await tx.update(followUps).set({ reason: '' }).where(ofPatient(followUps));
  await tx
    .update(consentRecords)
    .set({ ipAddress: null })
    .where(ofPatient(consentRecords));
  await tx
    .update(partnerShareConsents)
    .set({ ipAddress: null })
    .where(ofPatient(partnerShareConsents));
  await tx
    .update(dataSubjectRequests)
    .set({ details: null, resolution: null })
    .where(ofPatient(dataSubjectRequests));
}

/**
 * Descrição e motivo do desconto das faturas; valores, datas e status ficam.
 * Nome e CPF de quem pagou no lugar do paciente saem dos recebimentos (ADR-025).
 */
async function clearBillingText(tx: Tx, clinicId: string, patientId: string) {
  await tx
    .update(invoicePayments)
    .set({ payerName: null, payerCpf: null })
    .where(
      and(
        eq(invoicePayments.clinicId, clinicId),
        inArray(
          invoicePayments.invoiceId,
          tx
            .select({ id: invoices.id })
            .from(invoices)
            .where(
              and(
                eq(invoices.clinicId, clinicId),
                eq(invoices.patientId, patientId),
              ),
            ),
        ),
      ),
    );
  await tx
    .update(invoices)
    .set({
      description: ANONYMIZED_INVOICE_DESCRIPTION,
      discountReason: null,
    })
    .where(
      and(eq(invoices.clinicId, clinicId), eq(invoices.patientId, patientId)),
    );
}

/**
 * O responsável é dado de terceiro (#329): sai junto com o último paciente
 * ligado a ele. Enquanto outro paciente da família o usa, ele fica.
 */
async function deleteOrphanGuardian(
  tx: Tx,
  clinicId: string,
  guardianId: string | null,
) {
  if (guardianId === null) return;
  const stillLinked = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(eq(patients.guardianId, guardianId))
    .limit(1);
  if (stillLinked.length > 0) return;
  // O acesso ao portal do responsável (ADR-027) cai junto com o cadastro.
  const accounts = await tx
    .select({ id: userAccounts.id })
    .from(userAccounts)
    .where(
      and(
        eq(userAccounts.clinicId, clinicId),
        eq(userAccounts.guardianId, guardianId),
        isNull(userAccounts.anonymizedAt),
      ),
    );
  await anonymizeAccounts(
    tx,
    clinicId,
    accounts.map((row) => row.id),
    new Date(),
  );
  await tx
    .delete(guardians)
    .where(and(eq(guardians.id, guardianId), eq(guardians.clinicId, clinicId)));
}

/** Tira e-mail e senha, derruba sessões e apaga tokens e segundo fator. */
async function anonymizeAccounts(
  tx: Tx,
  clinicId: string,
  ids: string[],
  now: Date,
) {
  if (ids.length === 0) return;
  await tx
    .update(userAccounts)
    .set({
      email: sql`'anonimizado+' || ${userAccounts.id} || '@anonimizado.invalid'`,
      // Sem hash: a conta anonimizada deixa de ser achada pelo login (ADR-111).
      emailHash: null,
      passwordHash: ANONYMIZED_PASSWORD_HASH,
      active: false,
      sessionVersion: sql`${userAccounts.sessionVersion} + 1`,
      deactivatedAt: sql`coalesce(${userAccounts.deactivatedAt}, ${now.toISOString()}::timestamptz)`,
      // Conta de parceiro solta o cadastro: sem isso o convite novo do mesmo
      // parceiro bateria no vínculo único (#311).
      partnerId: null,
      // Idem para o responsável (ADR-027): solta o cadastro, que pode ser
      // apagado quando nenhum paciente o usa.
      guardianId: null,
      // Avatar (#427): foto de rosto é dado pessoal; a conta anonimizada
      // deixa de apontar para ela e o arquivo some do alcance da API.
      avatarKey: null,
      anonymizedAt: now,
    })
    .where(
      and(eq(userAccounts.clinicId, clinicId), inArray(userAccounts.id, ids)),
    );
  await tx.delete(authTokens).where(inArray(authTokens.accountId, ids));
  await tx
    .delete(mfaRecoveryCodes)
    .where(inArray(mfaRecoveryCodes.accountId, ids));
  await tx.delete(userMfa).where(inArray(userMfa.accountId, ids));
}
