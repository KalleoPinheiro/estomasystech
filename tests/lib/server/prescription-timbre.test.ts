import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CarePlan } from '@/domain/clinical/care-plan';
import { CarePlanIntervention } from '@/domain/clinical/care-plan-intervention';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import type { PlanProposalDocument } from '@/lib/documents/plan-proposal-pdf';
import type { PrescriptionDocument } from '@/lib/documents/prescription-pdf';
import { buildPatient, buildProcedure } from '../../support/builders';
import { ensureClinic } from '../../support/clinics';
import { validCnpj } from '../../support/cnpj';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

/**
 * Timbre no receituário e na proposta (#1077): o receituário congela a cor e o
 * rodapé da emissão (ADR-116); a proposta usa o timbre do momento.
 */

const rendered: unknown[] = [];
vi.mock('@/lib/documents/prescription-pdf', async (original) => {
  const actual =
    await original<typeof import('@/lib/documents/prescription-pdf')>();
  return {
    ...actual,
    renderPrescriptionPdf: async (doc: PrescriptionDocument) => {
      rendered.push(doc);
      return new Uint8Array([1]);
    },
  };
});
vi.mock('@/lib/documents/plan-proposal-pdf', () => ({
  renderPlanProposalPdf: async (doc: PlanProposalDocument) => {
    rendered.push(doc);
    return new Uint8Array([2]);
  },
}));

const CLINIC = 'clinica-timbre-pdf';
const session: Session = {
  expiresAtMs: Date.now() + 3_600_000,
  subject: 'admin@clinica.com',
  accountId: 'conta-admin',
  role: 'company_admin',
  clinicId: CLINIC,
  professionalId: null,
};

let prescriptions: typeof import('@/lib/server/prescription');
let proposals: typeof import('@/lib/server/plan-proposal');

async function setLetterhead(color: string | null, footer: string | null) {
  const { clinics } = await getRepositories(clinicScope(CLINIC));
  const clinic = await clinics.findById(CLINIC);
  await clinics.saveLetterhead(
    (clinic as NonNullable<typeof clinic>).withLetterhead({ color, footer }),
  );
}

async function seedPlan() {
  const repos = await getRepositories(clinicScope(CLINIC));
  const patient = buildPatient({ fullName: 'Maria das Dores' });
  await repos.patients.save(patient);
  const plan = CarePlan.create({ patientId: patient.id });
  await repos.carePlans.save(plan);
  await repos.carePlanInterventions.save(
    CarePlanIntervention.create({
      carePlanId: plan.id,
      interventionCode: '990',
      frequency: 'diária',
      priority: 'media',
    }),
  );
  return { planId: plan.id, patientId: patient.id };
}

async function issueAndRender(planId: string) {
  const issued = await prescriptions.issuePrescriptionFor(
    session,
    planId,
    null,
  );
  await prescriptions.renderPrescriptionFor(session, planId, issued.id);
  return { issued, doc: rendered.at(-1) as PrescriptionDocument };
}

beforeAll(async () => {
  prescriptions = await import('@/lib/server/prescription');
  proposals = await import('@/lib/server/plan-proposal');
  await ensureClinic(CLINIC);
  const { clinics } = await getRepositories(clinicScope(CLINIC));
  const clinic = await clinics.findById(CLINIC);
  await clinics.update(
    (clinic as NonNullable<typeof clinic>).updateInfo({
      cnpj: validCnpj('778899000001'),
      city: 'Campinas',
      professionalName: 'Resp. Técnica',
      professionalRegistry: 'COREN-SP 999999',
    }),
  );
});

beforeEach(async () => {
  rendered.length = 0;
  await setLetterhead(null, null);
});

describe('Feature: timbre no receituário e na proposta em PDF (#1077)', () => {
  it('Dada clínica sem timbre, Quando emite o receituário, Então o conteúdo não ganha a chave do timbre', async () => {
    const { planId } = await seedPlan();

    const { doc } = await issueAndRender(planId);

    expect(doc).not.toHaveProperty('letterhead');
  });

  it('Dado timbre, Quando emite, Então a cor e o rodapé entram no congelado e trocar o timbre não muda o já emitido', async () => {
    const { planId } = await seedPlan();
    await setLetterhead('#1f7a8c', 'Tel. 11');

    const first = await issueAndRender(planId);
    await setLetterhead('#8b2252', 'Tel. 22');
    const again = await prescriptions.renderPrescriptionFor(
      session,
      planId,
      first.issued.id,
    );
    const second = await issueAndRender(planId);

    expect(again.fileName).toContain(first.issued.documentNumber);
    expect(first.doc.letterhead).toEqual({
      color: '#1f7a8c',
      footer: 'Tel. 11',
    });
    expect(rendered[1]).toMatchObject({
      letterhead: { color: '#1f7a8c', footer: 'Tel. 11' },
    });
    expect(second.issued.documentNumber).not.toBe(first.issued.documentNumber);
    expect(second.doc.letterhead).toEqual({
      color: '#8b2252',
      footer: 'Tel. 22',
    });
  });

  it('Dado timbre, Quando gera a proposta, Então o documento leva a cor e o rodapé de agora', async () => {
    const { patientId } = await seedPlan();
    const procedure = buildProcedure({
      name: 'Curativo timbre',
      priceCents: 30_000,
    });
    const repos = await getRepositories(clinicScope(CLINIC));
    await repos.procedures.save(procedure);
    await setLetterhead('#1f7a8c', null);

    await proposals.renderPlanProposalFor(session, {
      objective: 'Cicatrizar a lesão',
      totalSessions: 4,
      priceCents: 100_000,
      patientId,
      procedureId: procedure.id,
    });

    expect(rendered.at(-1)).toMatchObject({
      letterhead: { color: '#1f7a8c', footer: null },
    });
  });
});
