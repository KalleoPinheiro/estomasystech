import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { UserAccount } from '@/domain/auth/user-account';
import type { UserRole } from '@/domain/auth/user-role';
import { Professional } from '@/domain/professional/professional';
import { getRepositories } from '@/infrastructure/container';
import { getDb } from '@/infrastructure/persistence/drizzle/db';
import { UNSET_PASSWORD_HASH } from '@/lib/auth/password';
import { clinicScope, systemScope } from '@/lib/auth/tenant-scope';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  ensureTestClinics,
} from '../support/clinics';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

interface Envelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}

interface MeBody {
  email: string;
  professional?: { fullName: string; registry: string | null } | null;
}

let seq = 0;

const repos = (clinicId = CLINIC_A_ID) =>
  getRepositories(clinicScope(clinicId));

const seedAccount = async (
  role: UserRole = 'company_admin',
  professionalId: string | null = null,
) => {
  const account = UserAccount.create({
    email: `ligacao-${++seq}@a.test`,
    passwordHash: UNSET_PASSWORD_HASH,
    role,
    clinicId: CLINIC_A_ID,
    professionalId,
  });
  await (await repos()).userAccounts.save(account);
  return account;
};

const seedProfessional = async (clinicId = CLINIC_A_ID) => {
  const professional = Professional.create({
    fullName: `Enfermeira Sintética ${++seq}`,
    registry: `COREN-SP ${1000 + seq}`,
  });
  await (await repos(clinicId)).professionals.save(professional);
  return professional;
};

const cookieOf = (account: UserAccount) =>
  cookieHeaderFor(account.role, account.email, account.clinicId);

const link = async (account: UserAccount, body: unknown) => {
  const route = await import('@/app/api/me/professional/route');
  const response = await route.POST(
    jsonRequest('/api/me/professional', 'POST', body, cookieOf(account)),
  );
  return {
    status: response.status,
    body: (await response.json()) as Envelope<MeBody['professional']>,
  };
};

const me = async (account: UserAccount) => {
  const route = await import('@/app/api/me/route');
  const response = await route.GET(
    jsonRequest('/api/me', 'GET', undefined, cookieOf(account)),
  );
  return ((await response.json()) as Envelope<MeBody>).data;
};

const linkedTo = async (account: UserAccount) =>
  (await (await repos()).userAccounts.findById(account.id))?.professionalId;

const linkEvents = async (account: UserAccount) =>
  (await (await repos()).auditEvents.findAll()).filter(
    (event) =>
      event.resourceId === account.id &&
      event.detail?.startsWith('professional-link'),
  );

describe('Feature: Admin liga a própria conta ao cadastro profissional (DEV-254)', () => {
  beforeAll(ensureTestClinics);

  it('Dado admin sem vínculo, Quando liga a um profissional ativo, Então grava, audita e Minha conta mostra o cadastro', async () => {
    const admin = await seedAccount();
    const professional = await seedProfessional();
    expect((await me(admin)).professional).toBeNull();

    const result = await link(admin, { professionalId: professional.id });

    const shown = {
      fullName: professional.fullName,
      registry: professional.registry,
    };
    expect(result.body.error).toBeNull();
    expect(result.status).toBe(200);
    expect(result.body.data).toEqual(shown);
    expect(await linkedTo(admin)).toBe(professional.id);
    expect((await me(admin)).professional).toEqual(shown);
    const events = await linkEvents(admin);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: 'update',
      resourceType: 'account',
      detail: `professional-link: ${professional.id}`,
      clinicId: CLINIC_A_ID,
    });
  });

  it('Dada evolução escrita antes, Quando o admin se liga, Então a nova sai com autora na mesma sessão e a antiga não muda', async () => {
    const admin = await seedAccount();
    const professional = await seedProfessional();
    const patients = await import('@/app/api/patients/route');
    const evolutions = await import('@/app/api/patients/[id]/evolutions/route');
    const patient = (
      (await (
        await patients.POST(
          jsonRequest(
            '/api/patients',
            'POST',
            {
              fullName: 'Paciente Sintético',
              email: `paciente-ligacao-${++seq}@a.test`,
              phone: '11999990000',
            },
            cookieOf(admin),
          ),
        )
      ).json()) as Envelope<{ id: string }>
    ).data;
    const write = async (subjective: string) => {
      const response = await evolutions.POST(
        jsonRequest(
          `/api/patients/${patient.id}/evolutions`,
          'POST',
          { subjective },
          cookieOf(admin),
        ),
        { params: Promise.resolve({ id: patient.id }) },
      );
      expect(response.status).toBe(200);
    };
    const authors = async () =>
      new Map(
        (await (await repos()).evolutions.findByPatientId(patient.id)).map(
          (note) => [note.subjective, note.professionalId],
        ),
      );

    await write('Antes da ligação');
    await link(admin, { professionalId: professional.id });
    await write('Depois da ligação');

    expect(await authors()).toEqual(
      new Map([
        ['Antes da ligação', null],
        ['Depois da ligação', professional.id],
      ]),
    );
  });

  it.each(['atendente', 'profissional'] as const)(
    'Dado papel %s, Quando tenta ligar, Então 403 e nada muda',
    async (role) => {
      const own = role === 'profissional' ? await seedProfessional() : null;
      const account = await seedAccount(role, own?.id ?? null);
      const professional = await seedProfessional();

      const result = await link(account, { professionalId: professional.id });

      expect(result.status).toBe(403);
      expect(await linkedTo(account)).toBe(own?.id ?? null);
      expect(await linkEvents(account)).toEqual([]);
      expect(await me(account)).not.toHaveProperty('professional');
    },
  );

  it('Dado o Super Admin, Quando tenta ligar, Então 403 e nenhuma clínica é tocada', async () => {
    const { userAccounts } = await getRepositories(systemScope());
    const superAdmin = UserAccount.create({
      email: `ligacao-${++seq}@plataforma.test`,
      passwordHash: UNSET_PASSWORD_HASH,
      role: 'super_admin',
      clinicId: null,
    });
    await userAccounts.save(superAdmin);
    const professional = await seedProfessional();

    const result = await link(superAdmin, { professionalId: professional.id });

    expect(result.status).toBe(403);
    expect(
      (await userAccounts.findById(superAdmin.id))?.professionalId,
    ).toBeNull();
  });

  it('Dada conta ligada a cadastro que a clínica não enxerga, Quando abre Minha conta, Então não vaza o nome', async () => {
    const foreign = await seedProfessional(CLINIC_B_ID);
    const admin = await seedAccount('company_admin', foreign.id);

    expect((await me(admin)).professional).toBeNull();
  });

  it('Dado o id de outra conta no corpo, Quando liga, Então 400 e nenhuma das duas muda', async () => {
    const admin = await seedAccount();
    const other = await seedAccount();
    const professional = await seedProfessional();

    const result = await link(admin, {
      professionalId: professional.id,
      accountId: other.id,
    });

    expect(result.status).toBe(400);
    expect(await linkedTo(admin)).toBeNull();
    expect(await linkedTo(other)).toBeNull();
  });

  it('Dado profissional de outra clínica ou inexistente, Quando liga, Então 404', async () => {
    const admin = await seedAccount();
    const foreign = await seedProfessional(CLINIC_B_ID);

    expect((await link(admin, { professionalId: foreign.id })).status).toBe(
      404,
    );
    expect((await link(admin, { professionalId: 'nao-existe' })).status).toBe(
      404,
    );
    expect(await linkedTo(admin)).toBeNull();
  });

  it('Dado profissional inativo, Quando liga, Então 400', async () => {
    const admin = await seedAccount();
    const professional = await seedProfessional();
    await (await repos()).professionals.save(professional.deactivate());

    const result = await link(admin, { professionalId: professional.id });

    expect(result.status).toBe(400);
    expect(result.body.error).toBe(
      'Este profissional está inativo. Reative o cadastro antes de ligar.',
    );
    expect(await linkedTo(admin)).toBeNull();
  });

  it('Dada conta já ligada, Quando tenta trocar ou repetir, Então 409 e o vínculo fica', async () => {
    const professional = await seedProfessional();
    const admin = await seedAccount('company_admin', professional.id);
    const another = await seedProfessional();

    for (const professionalId of [another.id, professional.id]) {
      expect((await link(admin, { professionalId })).status).toBe(409);
    }
    expect(await linkedTo(admin)).toBe(professional.id);
    expect(await linkEvents(admin)).toEqual([]);
  });

  it('Dado profissional com outra conta ativa, Quando liga, Então 409; com a outra desativada, liga', async () => {
    const admin = await seedAccount();
    const professional = await seedProfessional();
    const other = await seedAccount('profissional', professional.id);

    const refused = await link(admin, { professionalId: professional.id });
    expect(refused.status).toBe(409);
    expect(await linkedTo(admin)).toBeNull();

    await (await repos()).userAccounts.save(other.deactivate());
    const accepted = await link(admin, { professionalId: professional.id });
    expect(accepted.status).toBe(200);
    expect(await linkedTo(admin)).toBe(professional.id);
  });

  it('Dadas duas ligações ao mesmo tempo, Quando disputam o mesmo profissional ou a mesma conta, Então só uma passa', async () => {
    const [first, second] = [await seedAccount(), await seedAccount()];
    const shared = await seedProfessional();
    const sameProfessional = await Promise.all([
      link(first, { professionalId: shared.id }),
      link(second, { professionalId: shared.id }),
    ]);
    expect(sameProfessional.map((r) => r.status).sort()).toEqual([200, 409]);

    const admin = await seedAccount();
    const options = [await seedProfessional(), await seedProfessional()];
    const sameAccount = await Promise.all(
      options.map((option) => link(admin, { professionalId: option.id })),
    );
    expect(sameAccount.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await linkEvents(admin)).toHaveLength(1);
  });

  it('Dado que a trilha falha ao gravar, Quando liga, Então nada é gravado', async () => {
    const admin = await seedAccount();
    const professional = await seedProfessional();
    const db = await getDb();
    await db.execute(
      sql`ALTER TABLE audit_events ADD CONSTRAINT audit_events_falha_forcada_ligacao CHECK (false) NOT VALID`,
    );
    try {
      expect(
        (await link(admin, { professionalId: professional.id })).status,
      ).toBe(500);
    } finally {
      await db.execute(
        sql`ALTER TABLE audit_events DROP CONSTRAINT audit_events_falha_forcada_ligacao`,
      );
    }
    expect(await linkedTo(admin)).toBeNull();
  });
});
