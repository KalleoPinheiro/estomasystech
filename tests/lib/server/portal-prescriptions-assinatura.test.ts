import { beforeAll, describe, expect, it } from 'vitest';
import { CarePlan } from '@/domain/clinical/care-plan';
import { NursingPrescription } from '@/domain/clinical/nursing-prescription';
import { getRepositories } from '@/infrastructure/container';
import type { PatientPortalSession } from '@/lib/auth/require-session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { buildPatient } from '../../support/builders';
import { ensureClinic } from '../../support/clinics';
import { linkPortalAccount } from '../../support/portal-account';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

/**
 * Receituário assinado no portal (#958, ADR-119): o paciente vê que foi
 * assinado e baixa o PDF com a assinatura ICP-Brasil, não um redesenho.
 */

const CLINIC = 'clinica-portal-receituario-assinado';
const SIGNED_PDF = new Uint8Array(Buffer.from('%PDF-1.7 assinado'));

let lib: typeof import('@/lib/server/portal-prescriptions');

async function seed() {
  const repos = await getRepositories(clinicScope(CLINIC));
  const patient = buildPatient({ fullName: 'Joana Portal' });
  await repos.patients.save(patient);
  await linkPortalAccount({
    role: 'patient',
    email: patient.email as string,
    recordId: patient.id,
    clinicId: CLINIC,
  });
  const plan = CarePlan.create({ patientId: patient.id });
  await repos.carePlans.save(plan);
  const prescription = NursingPrescription.create({
    carePlanId: plan.id,
    patientId: patient.id,
    issuedBy: 'ana@clinica.com',
    content: {
      issuer: {
        name: 'Clínica',
        document: null,
        registry: null,
        address: null,
      },
      city: null,
      patientName: 'Joana Portal',
      items: [{ label: 'Cuidados com lesões', frequency: 'diária' }],
      freeText: null,
      signer: { name: 'Enf. Ana', registry: null },
    },
  });
  await repos.nursingPrescriptions.save(prescription);
  const session: PatientPortalSession = {
    expiresAtMs: Date.now() + 3_600_000,
    subject: patient.email as string,
    accountId: 'conta-paciente',
    role: 'patient',
    clinicId: CLINIC,
    professionalId: null,
    actingPatientId: null,
  };
  return { session, prescription, repos };
}

beforeAll(async () => {
  lib = await import('@/lib/server/portal-prescriptions');
  await ensureClinic(CLINIC);
});

describe('Feature: receituário assinado no portal (#958)', () => {
  it('Dado receituário assinado, Quando lista e baixa, Então mostra a data da assinatura e entrega o PDF assinado', async () => {
    const { session, prescription, repos } = await seed();
    const signedAt = new Date('2026-12-05T12:00:00Z');
    await repos.prescriptionSignatures.save(
      {
        prescriptionId: prescription.id,
        signedBy: 'ana@clinica.com',
        signedPdfSha256: 'ab'.repeat(32),
        signerCertSubject: 'CN=ANA:52998224725',
        signerCertSerial: '01',
        signerCertIssuer: 'CN=AC',
        signaturePolicy: 'AD-RB',
        pscProvider: 'vidaas',
        signedAt,
        tsaTimestampAt: null,
      },
      SIGNED_PDF,
    );

    const listed = await lib.listPortalPrescriptions(session);
    const pdf = await lib.renderPortalPrescription(session, prescription.id);

    expect(listed).toEqual([
      {
        id: prescription.id,
        documentNumber: prescription.documentNumber,
        issuedAt: prescription.issuedAt.toISOString(),
        signedAt: signedAt.toISOString(),
      },
    ]);
    expect(pdf).toEqual({
      bytes: SIGNED_PDF,
      fileName: `receituario-${prescription.documentNumber}-assinado.pdf`,
    });
  });
});
