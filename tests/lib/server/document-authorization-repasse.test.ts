import { beforeAll, describe, expect, it } from 'vitest';
import { CommissionPayout } from '@/domain/billing/commission-payout';
import { ForbiddenError, NotFoundError } from '@/domain/shared/errors';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope, writeScope } from '@/lib/auth/tenant-scope';
import {
  authorizeDocumentIssuance,
  PAYOUT_RECEIPT_ROLES,
} from '@/lib/server/document-authorization';
import { issueDocumentFor } from '@/lib/server/document-issuance';
import { buildProfessional } from '../../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

/**
 * #1049: o comprovante de repasse segue a matriz da leitura
 * (`getPayoutReceiptFor`). O Atendente não gera número nem grava evento de
 * emissão de repasse, pela rota ou pela Server Action (mesma regra). O 404 do
 * recurso continua antes para todos os papéis (#674).
 */

const atendente = {
  role: 'atendente',
  subject: 'atendente@clinica.com',
  clinicId: CLINIC_A_ID,
  professionalId: null,
} as unknown as Session;

let seq = 0;

async function seedPayout(): Promise<string> {
  seq += 1;
  const repos = await getRepositories(clinicScope(CLINIC_A_ID));
  const professional = buildProfessional();
  await repos.professionals.save(professional);
  const payout = CommissionPayout.create({
    professionalId: professional.id,
    period: '2027-03',
    paidAt: new Date('2027-04-05T12:00:00'),
    paymentMethod: 'pix',
    createdBy: 'admin@clinica.com',
    rule: { kind: 'percentage', pct: 40 },
    items: [
      {
        appointmentId: `consulta-1049-${seq}`,
        kind: 'session',
        procedure: 'Curativo',
        sessionDate: new Date('2027-03-10T12:00:00'),
        baseCents: 15_000,
        commissionCents: 6_000,
      },
    ],
  });
  await repos.commissionPayouts.save(payout);
  return payout.id;
}

beforeAll(async () => {
  await ensureTestClinics();
});

describe('Feature: comprovante de repasse fechado ao Atendente na emissão (#1049)', () => {
  it('Dado os papéis do comprovante, Então são Admin e Profissional', () => {
    expect([...PAYOUT_RECEIPT_ROLES].sort()).toEqual([
      'company_admin',
      'profissional',
    ]);
  });

  it('Dado repasse existente, Quando o Atendente emite, Então 403', async () => {
    const resourceId = await seedPayout();

    const err = await authorizeDocumentIssuance(
      atendente,
      clinicScope(CLINIC_A_ID),
      'repasse',
      { resourceId },
    ).catch((e) => e);

    expect(err).toBeInstanceOf(ForbiddenError);
    expect(err.message).toBe(
      'Comprovante de repasse: o seu papel não tem acesso',
    );
  });

  it('Dado repasse inexistente, Quando o Atendente emite, Então segue 404 (#674)', async () => {
    const err = await authorizeDocumentIssuance(
      atendente,
      clinicScope(CLINIC_A_ID),
      'repasse',
      { resourceId: 'repasse-inexistente' },
    ).catch((e) => e);

    expect(err).toBeInstanceOf(NotFoundError);
  });

  it('Dado Atendente, Quando a emissão do repasse é negada pela regra única, Então nenhum evento é gravado', async () => {
    const resourceId = await seedPayout();

    await expect(
      issueDocumentFor(atendente, { documentType: 'repasse', resourceId }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const { auditEvents } = await getRepositories(writeScope(atendente));
    expect(await auditEvents.findAll({ resourceId })).toHaveLength(0);
  });
});
