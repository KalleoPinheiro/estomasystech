import { describe, expect, it } from 'vitest';
import { Clinic } from '@/domain/clinic/clinic';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { systemScope } from '@/lib/auth/tenant-scope';
import { buildSidebarIdentity } from '@/lib/server/data/identity';
import { ensureClinic } from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const sessionOf = (clinicId: string) =>
  ({
    role: 'company_admin',
    subject: 'ana@clinica.com',
    clinicId,
    professionalId: null,
  }) as Session;

describe('Feature: cadastro de pessoa física na identidade (DEV-273)', () => {
  it('Dada empresa com CPF, Quando lê a identidade, Então diz que é pessoa física', async () => {
    const id = 'autonoma-273';
    const { clinics } = await getRepositories(systemScope());
    await clinics.create(
      Clinic.restore({
        id,
        name: 'Enf. Pessoa Física',
        kind: 'individual',
        cpf: '52998224725',
        createdBy: 'test-fixture',
        createdAt: new Date(),
      }),
    );

    expect((await buildSidebarIdentity(sessionOf(id))).individual).toBe(true);
  });

  it('Dada empresa com CNPJ, Quando lê a identidade, Então o campo nem aparece', async () => {
    await ensureClinic('clinica-juridica-273');

    expect(
      await buildSidebarIdentity(sessionOf('clinica-juridica-273')),
    ).not.toHaveProperty('individual');
  });
});
