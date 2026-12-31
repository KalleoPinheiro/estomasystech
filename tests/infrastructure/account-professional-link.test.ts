import { beforeAll, describe, expect, it } from 'vitest';
import {
  UserAccount,
  type UserAccountRepository,
} from '@/domain/auth/user-account';
import { Professional } from '@/domain/professional/professional';
import { getRepositories } from '@/infrastructure/container';
import { InMemoryUserAccountRepository } from '@/infrastructure/persistence/in-memory/in-memory-foundation-repositories';
import { clinicScope } from '@/lib/auth/tenant-scope';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  ensureTestClinics,
} from '../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

let seq = 0;
const admin = () =>
  UserAccount.create({
    email: `vinculo-${++seq}@a.test`,
    passwordHash: 'scrypt$1$s$h',
    role: 'company_admin',
    clinicId: CLINIC_A_ID,
  });

const professionalId = async () => {
  const professional = Professional.create({ fullName: 'Ana Sintética' });
  const { professionals } = await getRepositories(clinicScope(CLINIC_A_ID));
  await professionals.save(professional);
  return professional.id;
};

const stores: Array<[string, () => Promise<UserAccountRepository>]> = [
  ['em memória', async () => new InMemoryUserAccountRepository()],
  [
    'no banco',
    async () => (await getRepositories(clinicScope(CLINIC_A_ID))).userAccounts,
  ],
];

describe.each(stores)(
  'Feature: Vínculo da conta com o profissional %s (DEV-254)',
  (_name, open) => {
    beforeAll(ensureTestClinics);

    it('Dada conta sem vínculo, Quando grava duas vezes, Então só a primeira vale e o resto da conta fica', async () => {
      const repo = await open();
      const account = admin();
      await repo.save(account);
      const [first, second] = [await professionalId(), await professionalId()];

      expect(await repo.hasActiveAccountFor(first)).toBe(false);
      expect(await repo.saveProfessionalLink(account.id, first)).toBe(true);
      expect(await repo.saveProfessionalLink(account.id, second)).toBe(false);

      const stored = await repo.findById(account.id);
      expect(stored?.professionalId).toBe(first);
      expect(stored?.email).toBe(account.email);
      expect(stored?.sessionVersion).toBe(0);
      expect(await repo.hasActiveAccountFor(first)).toBe(true);
      expect(await repo.hasActiveAccountFor(second)).toBe(false);
    });

    it('Dada conta inexistente ou inativa, Quando grava ou consulta, Então nada é gravado e a inativa não conta', async () => {
      const repo = await open();
      const id = await professionalId();
      expect(await repo.saveProfessionalLink('nao-existe', id)).toBe(false);

      await repo.save(admin().linkProfessional(id).deactivate());
      expect(await repo.hasActiveAccountFor(id)).toBe(false);
    });
  },
);

describe('Feature: Vínculo respeita a clínica do repositório (DEV-254)', () => {
  beforeAll(ensureTestClinics);

  it('Dado repositório de outra clínica, Quando grava ou consulta, Então não alcança a conta', async () => {
    const own = (await getRepositories(clinicScope(CLINIC_A_ID))).userAccounts;
    const other = (await getRepositories(clinicScope(CLINIC_B_ID)))
      .userAccounts;
    const account = admin();
    await own.save(account);
    const id = await professionalId();

    expect(await other.saveProfessionalLink(account.id, id)).toBe(false);
    expect((await own.findById(account.id))?.professionalId).toBeNull();
    await own.saveProfessionalLink(account.id, id);
    expect(await other.hasActiveAccountFor(id)).toBe(false);
  });
});
