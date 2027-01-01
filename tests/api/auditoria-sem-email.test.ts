import { beforeAll, describe, expect, it } from 'vitest';
import type { AuditEvent } from '@/domain/audit/audit-event';
import { UserAccount } from '@/domain/auth/user-account';
import type { UserRole } from '@/domain/auth/user-role';
import { Patient } from '@/domain/patient/patient';
import { getRepositories } from '@/infrastructure/container';
import { hashPassword } from '@/lib/auth/password';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { systemScope } from '@/lib/auth/tenant-scope';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { jsonRequest } from '../support/request';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const PASSWORD = 'senha-dev-262';
let seq = 0;
let passwordHash = '';

const services = () => getRepositories(systemScope());

async function seed(
  role: UserRole,
  clinicId: string | null = CLINIC_A_ID,
  patientId: string | null = null,
): Promise<UserAccount> {
  seq += 1;
  const account = UserAccount.create({
    email: `trilha-${seq}@sem-email.test`,
    passwordHash,
    role,
    clinicId,
    patientId,
  });
  await (await services()).userAccounts.save(account);
  return account;
}

/** Cookie emitido pela rota de login de verdade, não por helper de teste. */
async function loginCookie(account: UserAccount): Promise<{ cookie: string }> {
  seq += 1;
  const { POST } = await import('@/app/api/auth/login/route');
  const response = await POST(
    jsonRequest(
      '/api/auth/login',
      'POST',
      { email: account.email, password: PASSWORD },
      { 'x-forwarded-for': `10.26.2.${seq}` },
    ),
  );
  expect(response.status).toBe(200);
  return {
    cookie: `${SESSION_COOKIE}=${response.cookies.get(SESSION_COOKIE)?.value}`,
  };
}

const allEvents = async (): Promise<AuditEvent[]> =>
  (await services()).auditEvents.findAll();

const eventsOf = async (account: UserAccount): Promise<string[]> =>
  (await allEvents())
    .filter((event) => event.actorId === account.id)
    .map((event) => `${event.action}/${event.resourceType}`);

describe('Feature: a trilha grava o id da conta, nunca o e-mail (DEV-262, ADR-112)', () => {
  beforeAll(async () => {
    passwordHash = await hashPassword(PASSWORD);
    await ensureTestClinics();
  });

  it('Dado login, leitura, edição e logout da equipe, Então o ator e a sessão são o id da conta', async () => {
    const admin = await seed('company_admin');
    const headers = await loginCookie(admin);
    const patient = Patient.create({
      fullName: 'Paciente Sintético',
      email: null,
      phone: '11999990000',
    });
    const { clinicScope } = await import('@/lib/auth/tenant-scope');
    await (await getRepositories(clinicScope(CLINIC_A_ID))).patients.save(
      patient,
    );
    const { GET } = await import('@/app/api/patients/[id]/export/route');
    const exported = await GET(
      jsonRequest(
        `/api/patients/${patient.id}/export`,
        'GET',
        undefined,
        headers,
      ),
      { params: Promise.resolve({ id: patient.id }) },
    );
    expect(exported.status).toBe(200);

    const logout = await import('@/app/api/auth/logout/route');
    await logout.POST(
      jsonRequest('/api/auth/logout', 'POST', undefined, headers),
    );

    expect(await eventsOf(admin)).toEqual(
      expect.arrayContaining(['read/session', 'delete/session']),
    );
    const closed = (await allEvents()).find(
      (event) => event.actorId === admin.id && event.action === 'delete',
    );
    expect(closed?.resourceId).toBe(admin.id);
  });

  it('Dada a tela de Auditoria, Então ela mostra o e-mail do ator, resolvido na leitura', async () => {
    const admin = await seed('company_admin');
    const headers = await loginCookie(admin);
    const { GET } = await import('@/app/api/audit/route');

    const response = await GET(
      jsonRequest('/api/audit', 'GET', undefined, headers),
    );

    const { data } = (await response.json()) as {
      data: { actorId: string; actorEmail?: string }[];
    };
    expect(data.find((event) => event.actorId === admin.id)?.actorEmail).toBe(
      admin.email,
    );
  });

  it('Dada a trilha da plataforma, Então o Super Admin também aparece pelo e-mail sem gravá-lo', async () => {
    const owner = await seed('super_admin', null);
    const { auditEvents } = await services();
    const { recordAuditNow } = await import('@/lib/audit');
    await recordAuditNow(auditEvents, null, {
      action: 'read',
      resourceType: 'session',
      resourceId: owner.id,
      actorOverride: { role: 'super_admin', id: owner.id, clinicId: null },
    });
    const { listPlatformAuditFor } = await import('@/lib/server/data/platform');

    const page = await listPlatformAuditFor(
      {
        accountId: owner.id,
        subject: owner.email,
        role: 'super_admin',
        clinicId: null,
        professionalId: null,
        expiresAtMs: Date.now() + 60_000,
      },
      { limit: 50 },
    );

    expect(
      page.events.find((event) => event.actorId === owner.id)?.actorEmail,
    ).toBe(owner.email);
  });

  it('Trava: nenhum evento gravado pelas rotas deste arquivo tem "@" no ator ou no recurso', async () => {
    const events = await allEvents();

    expect(events.length).toBeGreaterThan(0);
    expect(
      events.filter(
        (event) =>
          event.actorId.includes('@') || event.resourceId.includes('@'),
      ),
    ).toEqual([]);
  });
});
