import { and, asc, eq, gt } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { FieldCipher } from '@/lib/data-cipher';
import type { AppDb } from './db';
import {
  accessRequests,
  anamneses,
  appointments,
  carePlanDiagnoses,
  carePlans,
  clinicalConditions,
  clinicChannels,
  conditionAssessments,
  conditionPhotos,
  dataSubjectRequests,
  dressingRecords,
  evolutionNotes,
  googleAccounts,
  interventionRecords,
  invoicePayments,
  nursingPrescriptions,
  outcomeEvaluations,
  patientLabExams,
  patients,
  prescriptionSignatures,
  userMfa,
  waitlistEntries,
} from './schema';

interface CipheredTable {
  name: string;
  table: PgTable;
  key: AnyPgColumn;
  columns: Record<string, AnyPgColumn>;
}

/**
 * Texto clínico (#195, ADR-006) e segredos de integração e de segundo fator (DEV-261) cifrados em repouso: a
 * mesma lista dos repositórios. Coluna esquecida aqui é acusada por `findStaleCipherColumns` no fim da recifra.
 */
export const CIPHERED_TABLES: readonly CipheredTable[] = [
  {
    name: 'evolution_notes',
    table: evolutionNotes,
    key: evolutionNotes.id,
    columns: {
      subjective: evolutionNotes.subjective,
      objective: evolutionNotes.objective,
      assessment: evolutionNotes.assessment,
      plan: evolutionNotes.plan,
    },
  },
  {
    name: 'clinical_conditions',
    table: clinicalConditions,
    key: clinicalConditions.id,
    columns: { notes: clinicalConditions.notes },
  },
  {
    name: 'condition_assessments',
    table: conditionAssessments,
    key: conditionAssessments.id,
    columns: {
      notes: conditionAssessments.notes,
      skinCondition: conditionAssessments.skinCondition,
      complications: conditionAssessments.complications,
    },
  },
  {
    name: 'anamneses',
    table: anamneses,
    key: anamneses.patientId,
    columns: {
      comorbidities: anamneses.comorbidities,
      allergies: anamneses.allergies,
      medications: anamneses.medications,
      surgicalHistory: anamneses.surgicalHistory,
      notes: anamneses.notes,
      structured: anamneses.structured,
    },
  },
  {
    name: 'patients',
    table: patients,
    key: patients.id,
    columns: { notes: patients.notes, cpf: patients.cpf },
  },
  {
    name: 'appointments',
    table: appointments,
    key: appointments.id,
    columns: { notes: appointments.notes },
  },
  {
    name: 'waitlist_entries',
    table: waitlistEntries,
    key: waitlistEntries.id,
    columns: { notes: waitlistEntries.notes },
  },
  {
    name: 'data_subject_requests',
    table: dataSubjectRequests,
    key: dataSubjectRequests.id,
    columns: {
      details: dataSubjectRequests.details,
      resolution: dataSubjectRequests.resolution,
    },
  },
  {
    name: 'condition_photos',
    table: conditionPhotos,
    key: conditionPhotos.id,
    columns: { patientNote: conditionPhotos.patientNote },
  },
  {
    name: 'care_plans',
    table: carePlans,
    key: carePlans.id,
    columns: { goals: carePlans.goals },
  },
  {
    name: 'care_plan_diagnoses',
    table: carePlanDiagnoses,
    key: carePlanDiagnoses.id,
    columns: {
      diagnosisLabel: carePlanDiagnoses.diagnosisLabel,
      relatedFactors: carePlanDiagnoses.relatedFactors,
      definingCharacteristics: carePlanDiagnoses.definingCharacteristics,
      familyCare: carePlanDiagnoses.familyCare,
    },
  },
  {
    name: 'outcome_evaluations',
    table: outcomeEvaluations,
    key: outcomeEvaluations.id,
    columns: { notes: outcomeEvaluations.notes },
  },
  {
    name: 'intervention_records',
    table: interventionRecords,
    key: interventionRecords.id,
    columns: { notes: interventionRecords.notes },
  },
  {
    name: 'dressing_records',
    table: dressingRecords,
    key: dressingRecords.id,
    columns: { content: dressingRecords.content },
  },
  {
    name: 'nursing_prescriptions',
    table: nursingPrescriptions,
    key: nursingPrescriptions.id,
    columns: { content: nursingPrescriptions.content },
  },
  {
    // PDF assinado (Base64) e Subject com o CPF da signatária (#958, ADR-119).
    name: 'prescription_signatures',
    table: prescriptionSignatures,
    key: prescriptionSignatures.prescriptionId,
    columns: {
      signedPdf: prescriptionSignatures.signedPdf,
      signerCertSubject: prescriptionSignatures.signerCertSubject,
    },
  },
  {
    name: 'invoice_payments',
    table: invoicePayments,
    key: invoicePayments.id,
    columns: { payerCpf: invoicePayments.payerCpf },
  },
  {
    name: 'patient_lab_exams',
    table: patientLabExams,
    key: patientLabExams.id,
    columns: { content: patientLabExams.content },
  },
  {
    // Segredo do segundo fator: sem a recifra, tirar a chave anterior tranca o login (DEV-261).
    name: 'user_mfa',
    table: userMfa,
    key: userMfa.accountId,
    columns: { totpSecret: userMfa.totpSecret },
  },
  {
    // Chave do provedor de e-mail da clínica (ADR-011).
    name: 'clinic_channels',
    table: clinicChannels,
    key: clinicChannels.id,
    columns: { encryptedSecret: clinicChannels.encryptedSecret },
  },
  {
    // Refresh token do Google Agenda.
    name: 'google_accounts',
    table: googleAccounts,
    key: googleAccounts.id,
    columns: { encryptedRefreshToken: googleAccounts.encryptedRefreshToken },
  },
  {
    // Pedido de acesso de quem ainda não é cliente (DEV-274).
    name: 'access_requests',
    table: accessRequests,
    key: accessRequests.id,
    columns: {
      email: accessRequests.email,
      cpf: accessRequests.cpf,
      phone: accessRequests.phone,
      refusalNote: accessRequests.refusalNote,
    },
  },
];

const BATCH_SIZE = 200;

/** Valor que precisa ser regravado: em claro, formato legado ou chave anterior. */
function rewrite(cipher: FieldCipher, value: unknown): string | null {
  if (typeof value !== 'string' || value === '' || cipher.isCurrent(value)) {
    return null;
  }
  return cipher.encrypt(cipher.decrypt(value));
}

function pendingChanges(
  cipher: FieldCipher,
  row: Record<string, unknown>,
  columns: readonly string[],
): Record<string, string> {
  const changes: Record<string, string> = {};
  for (const column of columns) {
    const next = rewrite(cipher, row[column]);
    if (next !== null) changes[column] = next;
  }
  return changes;
}

async function reencryptTable(
  db: AppDb,
  cipher: FieldCipher,
  target: CipheredTable,
): Promise<number> {
  const names = Object.keys(target.columns);
  let updated = 0;
  let after = '';
  for (;;) {
    // Paginação por chave (não OFFSET): a linha regravada não muda de posição.
    const rows = (await db
      .select({ key: target.key, ...target.columns })
      .from(target.table)
      .where(gt(target.key, after))
      .orderBy(asc(target.key))
      .limit(BATCH_SIZE)) as Record<string, unknown>[];
    if (rows.length === 0) return updated;
    for (const row of rows) {
      const changes = pendingChanges(cipher, row, names);
      if (Object.keys(changes).length > 0) {
        // Só regrava se o valor ainda é o lido: o que a retenção apagou no
        // meio do caminho não volta, e a linha não conta como regravada.
        const written = await db
          .update(target.table)
          .set(changes)
          .where(
            and(
              eq(target.key, row.key as string),
              ...Object.keys(changes).map((name) =>
                eq(target.columns[name], row[name] as string),
              ),
            ),
          )
          .returning({ key: target.key });
        updated += written.length;
      }
    }
    after = rows[rows.length - 1].key as string;
  }
}

/**
 * Regrava com a chave atual todo texto clínico em claro, no formato legado
 * (`AUTH_SECRET`) ou cifrado com uma chave anterior (#195). Idempotente:
 * valor já cifrado com a chave atual é pulado, então pode ser interrompido e
 * rodado de novo. Devolve quantas linhas mudaram por tabela.
 */
export async function reencryptClinicalData(
  db: AppDb,
  cipher: FieldCipher,
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const target of CIPHERED_TABLES) {
    result[target.name] = await reencryptTable(db, cipher, target);
  }
  return result;
}
