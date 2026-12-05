import { eq } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  NursingPrescription,
  type PrescriptionContent,
} from '@/domain/clinical/nursing-prescription';
import type { PrescriptionSignatureMetadata } from '@/domain/clinical/prescription-signature';
import type { AppDb } from '@/infrastructure/persistence/drizzle/db';
import { DrizzleNursingPrescriptionRepository } from '@/infrastructure/persistence/drizzle/drizzle-nursing-prescription-repository';
import { DrizzlePrescriptionSignatureRepository } from '@/infrastructure/persistence/drizzle/drizzle-prescription-signature-repository';
import { DrizzleRetentionRepository } from '@/infrastructure/persistence/drizzle/drizzle-retention-repository';
import { reencryptClinicalData } from '@/infrastructure/persistence/drizzle/reencrypt-clinical-data';
import * as schema from '@/infrastructure/persistence/drizzle/schema';
import { InMemoryPrescriptionSignatureRepository } from '@/infrastructure/persistence/in-memory/in-memory-care-plan-repositories';
import { DataCipher } from '@/lib/data-cipher';
import { TEST_CIPHER } from '../support/cipher';
import { createPgliteFromTemplate } from '../support/pglite-template';

/**
 * Prova da assinatura ICP-Brasil do receituário (#958, ADR-119): PDF assinado
 * e Subject (com o CPF) cifrados em repouso, uma por receituário, no escopo da
 * empresa, na recifra e limpos pela retenção de 20 anos (EQP-RN-08).
 */

const CLINIC = 'legacy-clinic';
const OLD = new Date('2000-01-01T12:00:00Z');
const NOW = new Date('2026-10-11T12:00:00Z');
const CUTOFF_20 = new Date('2006-10-11T12:00:00Z');
const SUBJECT =
  'C=BR\nO=ICP-Brasil\nCN=JEICIELE SILVA:52998224725\nserialNumber=52998224725';
const PDF = new Uint8Array(Buffer.from('%PDF-1.7 Maria Sigilosa assinado'));

let db: PgliteDatabase<typeof schema>;
let appDb: AppDb;
let sequence = 0;
const nextId = (prefix: string) => {
  sequence += 1;
  return `${prefix}-sig-${sequence}`;
};

const content: PrescriptionContent = {
  issuer: { name: 'Jeiciele', document: null, registry: null, address: null },
  city: null,
  patientName: 'Maria Sigilosa',
  items: [{ label: 'Curativo', frequency: 'diária' }],
  freeText: null,
  signer: { name: 'Jeiciele', registry: 'COREN-SP 1' },
};

const metadataFor = (
  prescriptionId: string,
): PrescriptionSignatureMetadata => ({
  prescriptionId,
  signedBy: 'jeiciele@autonoma.com',
  signedPdfSha256: 'ab'.repeat(32),
  signerCertSubject: SUBJECT,
  signerCertSerial: '0A1B',
  signerCertIssuer: 'CN=AC VALID RFB v5',
  signaturePolicy: 'AD-RB',
  pscProvider: 'vidaas',
  signedAt: new Date('2026-12-05T12:00:00Z'),
  tsaTimestampAt: null,
});

async function seedPrescription(): Promise<{
  prescriptionId: string;
  patientId: string;
}> {
  const patientId = nextId('pat');
  await db.insert(schema.patients).values({
    id: patientId,
    clinicId: CLINIC,
    fullName: 'Maria Sigilosa',
    email: `${patientId}@x.com`,
    phone: '11999990000',
    createdAt: OLD,
  });
  const planId = nextId('plan');
  await db.insert(schema.carePlans).values({
    id: planId,
    clinicId: CLINIC,
    patientId,
    status: 'active',
    createdAt: OLD,
  });
  const prescription = NursingPrescription.create({
    carePlanId: planId,
    patientId,
    issuedBy: 'jeiciele@autonoma.com',
    content,
  });
  await new DrizzleNursingPrescriptionRepository(
    appDb,
    CLINIC,
    TEST_CIPHER,
  ).save(prescription);
  return { prescriptionId: prescription.id, patientId };
}

const repoOf = (clinicId: string | null, cipher = TEST_CIPHER) =>
  new DrizzlePrescriptionSignatureRepository(appDb, clinicId, cipher);

const rowOf = async (prescriptionId: string) => {
  const [row] = await db
    .select()
    .from(schema.prescriptionSignatures)
    .where(eq(schema.prescriptionSignatures.prescriptionId, prescriptionId));
  return row;
};

beforeAll(async () => {
  db = drizzle(await createPgliteFromTemplate(), { schema });
  appDb = db as unknown as AppDb;
});

describe('Feature: prova da assinatura do receituário (#958, ADR-119)', () => {
  it('Dado assinatura salva, Quando lê, Então volta igual e o banco guarda PDF e Subject só cifrados', async () => {
    const { prescriptionId } = await seedPrescription();
    const repo = repoOf(CLINIC);

    await repo.save(metadataFor(prescriptionId), PDF);

    expect(await repo.findByPrescriptionId(prescriptionId)).toEqual(
      metadataFor(prescriptionId),
    );
    expect(await repo.readSignedPdf(prescriptionId)).toEqual(PDF);
    const row = await rowOf(prescriptionId);
    expect(row?.clinicId).toBe(CLINIC);
    expect(TEST_CIPHER.isCurrent(row?.signedPdf ?? '')).toBe(true);
    expect(TEST_CIPHER.isCurrent(row?.signerCertSubject ?? '')).toBe(true);
    expect(row?.signerCertSubject).not.toContain('52998224725');
    expect(await repo.findByPrescriptionId('inexistente')).toBeNull();
    expect(await repo.readSignedPdf('inexistente')).toBeNull();
  });

  it('Dado assinatura já gravada, Quando grava de novo, Então o banco recusa (uma por receituário)', async () => {
    const { prescriptionId } = await seedPrescription();
    const repo = repoOf(CLINIC);
    await repo.save(metadataFor(prescriptionId), PDF);

    await expect(repo.save(metadataFor(prescriptionId), PDF)).rejects.toThrow();
  });

  it('Dado várias assinaturas, Quando busca por lista, Então só as da empresa voltam; lista vazia não consulta', async () => {
    const a = await seedPrescription();
    const b = await seedPrescription();
    const repo = repoOf(CLINIC);
    await repo.save(metadataFor(a.prescriptionId), PDF);

    const found = await repo.findByPrescriptionIds([
      a.prescriptionId,
      b.prescriptionId,
    ]);

    expect(found.map((item) => item.prescriptionId)).toEqual([
      a.prescriptionId,
    ]);
    expect(await repo.findByPrescriptionIds([])).toEqual([]);
    const other = repoOf('outra-clinica');
    expect(await other.findByPrescriptionIds([a.prescriptionId])).toEqual([]);
    expect(await other.findByPrescriptionId(a.prescriptionId)).toBeNull();
    expect(await other.readSignedPdf(a.prescriptionId)).toBeNull();
  });

  it('Dado escopo de sistema, Quando salva, Então recusa', async () => {
    await expect(repoOf(null).save(metadataFor('x'), PDF)).rejects.toThrow(
      'Papel de sistema não pode salvar assinatura de receituário (somente leitura cross-empresa)',
    );
  });

  it('Dado paciente anonimizado pela retenção de 20 anos, Quando lê, Então o PDF sai e o CPF sai do Subject; nome e hashes ficam', async () => {
    const { prescriptionId, patientId } = await seedPrescription();
    const kept = await seedPrescription();
    const repo = repoOf(CLINIC);
    await repo.save(metadataFor(prescriptionId), PDF);
    await repo.save(metadataFor(kept.prescriptionId), PDF);

    await new DrizzleRetentionRepository(
      appDb,
      CLINIC,
      TEST_CIPHER,
    ).anonymizePatient(patientId, NOW, CUTOFF_20);

    expect(await repo.readSignedPdf(prescriptionId)).toBeNull();
    expect(await repo.findByPrescriptionId(prescriptionId)).toEqual({
      ...metadataFor(prescriptionId),
      signerCertSubject: 'C=BR\nO=ICP-Brasil\nCN=JEICIELE SILVA',
    });
    expect(
      TEST_CIPHER.isCurrent(
        (await rowOf(prescriptionId))?.signerCertSubject ?? '',
      ),
    ).toBe(true);
    expect(await repo.readSignedPdf(kept.prescriptionId)).toEqual(PDF);
  });

  it('Dado paciente já anonimizado (a retenção venceu a espera no provedor), Quando grava, Então recusa e nada fica', async () => {
    const { prescriptionId, patientId } = await seedPrescription();
    await new DrizzleRetentionRepository(
      appDb,
      CLINIC,
      TEST_CIPHER,
    ).anonymizePatient(patientId, NOW, CUTOFF_20);

    await expect(
      repoOf(CLINIC).save(metadataFor(prescriptionId), PDF),
    ).rejects.toThrow(
      'Receituário anonimizado pela retenção não pode ser assinado',
    );
    expect(await rowOf(prescriptionId)).toBeUndefined();
    await expect(
      repoOf(CLINIC).save(metadataFor('receituario-inexistente'), PDF),
    ).rejects.toThrow(
      'Receituário anonimizado pela retenção não pode ser assinado',
    );
  });

  it('Dado receituário de outra empresa, Quando a linha aponta para ele, Então a chave composta recusa', async () => {
    const { prescriptionId } = await seedPrescription();
    // As duas empresas existem: só a chave composta pode recusar.
    await db
      .insert(schema.clinics)
      .values({
        id: 'outra-clinica-fk',
        name: 'Outra',
        createdAt: NOW,
        createdBy: 'test-fixture',
      })
      .onConflictDoNothing();

    await expect(
      db.insert(schema.prescriptionSignatures).values({
        prescriptionId,
        clinicId: 'outra-clinica-fk',
        signedBy: 'x@y.com',
        signedPdf: null,
        signedPdfSha256: 'ab'.repeat(32),
        signerCertSubject: 'CN=X',
        signerCertSerial: '01',
        signerCertIssuer: 'CN=AC',
        signaturePolicy: 'AD-RB',
        pscProvider: 'vidaas',
        signedAt: NOW,
      }),
    ).rejects.toMatchObject({
      cause: {
        constraint: 'fk_prescription_signatures_prescription_clinic',
      },
    });
  });

  it('Dada chave trocada, Quando recifra, Então PDF e Subject passam para a chave nova', async () => {
    const oldKey = 'chave-antiga-da-assinatura-0000000000958';
    const newKey = 'chave-nova-da-assinatura-00000000000000958';
    const { prescriptionId } = await seedPrescription();
    await repoOf(CLINIC, new DataCipher({ current: oldKey })).save(
      metadataFor(prescriptionId),
      PDF,
    );
    const rotated = new DataCipher({
      current: newKey,
      // As outras linhas desta base foram gravadas com a chave fixa da suíte.
      previous: [oldKey, 'chave-de-dados-somente-para-testes-0001'],
    });

    const counts = await reencryptClinicalData(appDb, rotated);

    expect(counts.prescription_signatures).toBeGreaterThanOrEqual(1);
    const onlyNew = new DataCipher({ current: newKey });
    const row = await rowOf(prescriptionId);
    expect(onlyNew.isCurrent(row?.signedPdf ?? '')).toBe(true);
    expect(onlyNew.isCurrent(row?.signerCertSubject ?? '')).toBe(true);
    expect(await repoOf(CLINIC, onlyNew).readSignedPdf(prescriptionId)).toEqual(
      PDF,
    );
  });

  it('Dado o repositório em memória, Quando salva e lê, Então espelha o do banco', async () => {
    const repo = new InMemoryPrescriptionSignatureRepository();
    await repo.save(metadataFor('r-1'), PDF);

    await expect(repo.save(metadataFor('r-1'), PDF)).rejects.toThrow(
      'Receituário já assinado',
    );
    expect(await repo.findByPrescriptionId('r-1')).toEqual(metadataFor('r-1'));
    expect(await repo.findByPrescriptionId('r-2')).toBeNull();
    expect(await repo.findByPrescriptionIds(['r-1', 'r-2'])).toEqual([
      metadataFor('r-1'),
    ]);
    expect(await repo.readSignedPdf('r-1')).toEqual(PDF);
    expect(await repo.readSignedPdf('r-2')).toBeNull();
  });
});
