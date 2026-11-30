import { beforeAll, describe, expect, it } from 'vitest';
import { CarePlan } from '@/domain/clinical/care-plan';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import { ForbiddenError, NotFoundError } from '@/domain/shared/errors';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope, writeScope } from '@/lib/auth/tenant-scope';
import {
  authorizeDocumentIssuance,
  CLINICAL_DOCUMENT_TYPES,
} from '@/lib/server/document-authorization';
import { issueDocumentFor } from '@/lib/server/document-issuance';
import { buildPatient } from '../../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

/**
 * #1045 (ACE-RN-69): relatório de evolução e plano de cuidados trazem conteúdo
 * clínico. O Atendente não emite nenhum dos dois (403, sem gravar evento),
 * pela Server Action e pela rota, que usam a mesma regra.
 */

const atendente = {
  role: 'atendente',
  subject: 'atendente@clinica.com',
  clinicId: CLINIC_A_ID,
  professionalId: null,
} as unknown as Session;

async function seedClinical() {
  const repos = await getRepositories(clinicScope(CLINIC_A_ID));
  const patient = buildPatient();
  await repos.patients.save(patient);
  const condition = ClinicalCondition.create({
    patientId: patient.id,
    kind: 'wound',
    title: 'Ferida sacral',
  });
  await repos.conditions.save(condition);
  const carePlan = CarePlan.create({ patientId: patient.id });
  await repos.carePlans.save(carePlan);
  return { relatorio: condition.id, 'plano-cuidados': carePlan.id } as const;
}

beforeAll(async () => {
  await ensureTestClinics();
});

describe('Feature: documento clínico fechado ao Atendente (#1045)', () => {
  it('Dado a lista de documentos clínicos, Então são o relatório e o plano de cuidados', () => {
    expect([...CLINICAL_DOCUMENT_TYPES].sort()).toEqual([
      'plano-cuidados',
      'relatorio',
    ]);
  });

  it.each(['relatorio', 'plano-cuidados'] as const)(
    'Dado recurso válido, Quando o Atendente emite «%s», Então 403',
    async (type) => {
      const ids = await seedClinical();

      const err = await authorizeDocumentIssuance(
        atendente,
        clinicScope(CLINIC_A_ID),
        type,
        { resourceId: ids[type] },
      ).catch((e) => e);

      expect(err).toBeInstanceOf(ForbiddenError);
    },
  );

  it.each(['relatorio', 'plano-cuidados'] as const)(
    'Dado recurso inexistente, Quando o Atendente emite «%s», Então segue 404 (#674)',
    async (type) => {
      const err = await authorizeDocumentIssuance(
        atendente,
        clinicScope(CLINIC_A_ID),
        type,
        { resourceId: 'nao-existe' },
      ).catch((e) => e);

      expect(err).toBeInstanceOf(NotFoundError);
    },
  );

  it.each(['relatorio', 'plano-cuidados'] as const)(
    'Dado Atendente, Quando a emissão de «%s» é negada pela regra única, Então nenhum evento é gravado',
    async (type) => {
      const ids = await seedClinical();
      const resourceId = ids[type];

      await expect(
        issueDocumentFor(atendente, { documentType: type, resourceId }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      const { auditEvents } = await getRepositories(writeScope(atendente));
      expect(await auditEvents.findAll({ resourceId })).toHaveLength(0);
    },
  );
});
