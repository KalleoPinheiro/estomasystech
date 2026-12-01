import { NextRequest } from 'next/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { totpCode, totpStep } from '@/domain/auth/totp';
import { UserAccount } from '@/domain/auth/user-account';
import type { UserRole } from '@/domain/auth/user-role';
import { getRepositories } from '@/infrastructure/container';
import { hashRecoveryCode } from '@/lib/auth/mfa-recovery-codes';
import { hashPassword } from '@/lib/auth/password';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

interface Envelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}

const PASSWORD = 'senha-atual-segura-1';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const RECOVERY = 'abcde-fghij';
const REJECTED = 'Senha ou código inválido. Confira e tente de novo.';

let seq = 0;

const repos = () => getRepositories(clinicScope(CLINIC_A_ID));

/** Conta nova por teste (o limite é por conta), com 2FA ativo por padrão. */
async function seed(role: UserRole = 'company_admin', withFactor = true) {
  const { userAccounts, mfa } = await repos();
  const account = UserAccount.create({
    email: `desliga-2fa-${++seq}@a.test`,
    passwordHash: await hashPassword(PASSWORD),
    role,
    clinicId: CLINIC_A_ID,
  });
  await userAccounts.save(account);
  if (withFactor) {
    await mfa.completeEnrollment({
      accountId: account.id,
      secret: SECRET,
      step: totpStep(Date.now()) - 10,
      recoveryCodeHashes: [await hashRecoveryCode(RECOVERY)],
      expectedSessionVersion: account.sessionVersion,
      now: new Date(),
    });
  }
  const saved = await userAccounts.findById(account.id);
  if (!saved) throw new Error('conta sumiu');
  return saved;
}

const asOwn = (account: UserAccount) =>
  cookieHeaderFor(account.role, account.email, CLINIC_A_ID);

async function disable(headers: Record<string, string>, body: unknown) {
  const route = await import('@/app/api/me/mfa/disable/route');
  const response = await route.POST(
    jsonRequest('/api/me/mfa/disable', 'POST', body, headers),
  );
  return { response, json: (await response.json()) as Envelope<unknown> };
}

const codeNow = () => totpCode(SECRET, totpStep(Date.now()));

const auditDetails = async (id: string) => {
  const { auditEvents } = await repos();
  return (
    await auditEvents.findAll({ resourceType: 'account', resourceId: id })
  ).map((e) => e.detail);
};

const state = async (id: string) => {
  const { mfa, userAccounts } = await repos();
  return {
    factor: await mfa.findFactor(id),
    codes: await mfa.listUnusedRecoveryCodes(id),
    version: (await userAccounts.findById(id))?.sessionVersion,
  };
};

describe('Feature: Minha conta — desativar o próprio segundo fator (#1090, ADR-118)', () => {
  beforeAll(async () => {
    await ensureTestClinics();
  });

  it('Dado admin com 2FA, Quando enviar a senha e o código do autenticador, Então remove fator e códigos, audita e renova só esta sessão', async () => {
    const admin = await seed('company_admin');

    const { response, json } = await disable(asOwn(admin), {
      currentPassword: PASSWORD,
      code: codeNow(),
    });

    expect(response.status).toBe(200);
    expect(json.data).toEqual({ mfaDisabled: true });
    const after = await state(admin.id);
    expect(after.factor).toBeNull();
    expect(after.codes).toEqual([]);
    expect(after.version).toBe(admin.sessionVersion + 1);
    const cookie = verifySessionToken(
      process.env.AUTH_SECRET as string,
      response.headers
        .get('set-cookie')
        ?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1],
    );
    expect(cookie?.sessionVersion).toBe(after.version);
    expect(await auditDetails(admin.id)).toEqual(['mfa_disabled_self']);
  });

  it('Dado profissional sem o celular, Quando usar um código de recuperação, Então também desativa', async () => {
    const account = await seed('profissional');

    const { response } = await disable(asOwn(account), {
      currentPassword: PASSWORD,
      code: RECOVERY.toUpperCase(),
    });

    expect(response.status).toBe(200);
    expect((await state(account.id)).factor).toBeNull();
  });

  it.each([
    ['senha errada', { currentPassword: 'não-é-a-senha', code: 'CERTO' }],
    ['código errado', { currentPassword: PASSWORD, code: '000000' }],
    ['recuperação errada', { currentPassword: PASSWORD, code: 'zzzzz-zzzzz' }],
  ])(
    'Dado %s, Quando desativar, Então 400 genérico e nada muda',
    async (_, body) => {
      const account = await seed('atendente');
      const code = body.code === 'CERTO' ? codeNow() : body.code;
      const before = await state(account.id);

      const { response, json } = await disable(asOwn(account), {
        ...body,
        code,
      });

      expect(response.status).toBe(400);
      expect(json.error).toBe(REJECTED);
      const after = await state(account.id);
      expect(after.factor).not.toBeNull();
      expect(after.codes).toHaveLength(1);
      expect(after.version).toBe(before.version);
      expect(await auditDetails(account.id)).toEqual([]);
    },
  );

  it('Dado conta sem 2FA, Quando desativar, Então 409', async () => {
    const account = await seed('company_admin', false);

    const { response, json } = await disable(asOwn(account), {
      currentPassword: PASSWORD,
      code: '123456',
    });

    expect(response.status).toBe(409);
    expect(json.error).toBe('Esta conta não tem segundo fator cadastrado');
  });

  it('Dado corpo sem campo ou com campo extra, Quando desativar, Então 400', async () => {
    const account = await seed('atendente');
    for (const body of [
      { currentPassword: PASSWORD },
      { code: '123456' },
      { currentPassword: PASSWORD, code: '123456', extra: 1 },
      { currentPassword: PASSWORD, code: '   ' },
    ]) {
      const { response } = await disable(asOwn(account), body);
      expect(response.status).toBe(400);
    }
    const route = await import('@/app/api/me/mfa/disable/route');
    const notJson = await route.POST(
      new NextRequest('http://localhost/api/me/mfa/disable', {
        method: 'POST',
        body: 'x',
        headers: asOwn(account),
      }),
    );
    expect(notJson.status).toBe(400);
    expect((await state(account.id)).factor).not.toBeNull();
  });

  it('Dado falha na auditoria, Quando desativar, Então o fator continua', async () => {
    const account = await seed('atendente');
    const { DrizzleAuditEventRepository } = await import(
      '@/infrastructure/persistence/drizzle/drizzle-audit-event-repository'
    );
    const spy = vi
      .spyOn(DrizzleAuditEventRepository.prototype, 'save')
      .mockRejectedValue(new Error('auditoria indisponível'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { response } = await disable(asOwn(account), {
      currentPassword: PASSWORD,
      code: codeNow(),
    });
    spy.mockRestore();

    expect(response.status).toBe(500);
    expect((await state(account.id)).factor).not.toBeNull();
  });

  it('Dado 5 tentativas no minuto, Quando tentar a 6ª, Então 429', async () => {
    const account = await seed('atendente');
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const { response } = await disable(asOwn(account), {
        currentPassword: 'errada-de-novo',
        code: '000000',
      });
      statuses.push(response.status);
    }

    expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
  });

  it('Dado paciente ou modo sem sessão, Quando desativar, Então não há Minha conta', async () => {
    const patient = await seed('patient', false);

    const asPatient = await disable(asOwn(patient), {
      currentPassword: PASSWORD,
      code: '123456',
    });
    const anonymous = await disable(
      { cookie: '' },
      { currentPassword: PASSWORD, code: '123456' },
    );

    expect(asPatient.response.status).toBe(403);
    expect(anonymous.response.status).toBe(401);
  });
});
