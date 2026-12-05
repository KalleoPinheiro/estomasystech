import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Clinic } from '@/domain/clinic/clinic';
import { CarePlan } from '@/domain/clinical/care-plan';
import { NursingPrescription } from '@/domain/clinical/nursing-prescription';
import { getRepositories } from '@/infrastructure/container';
import { SIGNATURE_CALLBACK_PATH } from '@/infrastructure/signature/signature-config';
import { clinicScope, systemScope } from '@/lib/auth/tenant-scope';
import type { SigningResult } from '@/lib/server/prescription-signature';
import { buildPatient } from '../support/builders';
import { createTestIcpIdentity } from '../support/fake-icp-cms';
import { jsonRequest } from '../support/request';
import { cookieHeaderFor } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

/**
 * Rotas da assinatura ICP-Brasil do receituário (#958, ADR-119): o início
 * devolve a URL do PSC e o cookie cifrado do fluxo; o retorno volta sempre à
 * ficha do paciente com um código e apaga o cookie. A conclusão em si é
 * coberta em `tests/lib/server/prescription-signature.test.ts`.
 */

const completion = vi.hoisted(() => ({
  result: { ok: true } as SigningResult | Error,
}));
vi.mock('@/lib/server/prescription-signature', async (original) => {
  const actual =
    await original<typeof import('@/lib/server/prescription-signature')>();
  return {
    ...actual,
    completePrescriptionSigning: async () => {
      if (completion.result instanceof Error) throw completion.result;
      return completion.result;
    },
  };
});

const CLINIC = 'clinica-assinatura-rota';
const CPF = '52998224725';
const SIGNER = 'jeiciele@rota.com';
const headers = cookieHeaderFor('company_admin', SIGNER, CLINIC);

let start: typeof import('@/app/api/care-plans/[id]/receituarios/[prescriptionId]/assinatura/route');
let callback: typeof import('@/app/api/care-plans/assinatura-icp/callback/route');
let lib: typeof import('@/lib/server/prescription-signature');
let caPem: string;

const enable = () => {
  vi.stubEnv('VIDAAS_CLIENT_ID', 'cliente');
  vi.stubEnv('VIDAAS_CLIENT_SECRET', 'segredo');
  vi.stubEnv('VIDAAS_BASE_URL', 'https://hml.vidaas.test');
  vi.stubEnv('APP_URL', 'https://app.test');
  vi.stubEnv('ICP_BRASIL_TRUST_ANCHORS', caPem);
};

async function seed() {
  const repos = await getRepositories(clinicScope(CLINIC));
  const patient = buildPatient({ fullName: 'Maria Sigilosa' });
  await repos.patients.save(patient);
  const plan = CarePlan.create({ patientId: patient.id });
  await repos.carePlans.save(plan);
  const prescription = NursingPrescription.create({
    carePlanId: plan.id,
    patientId: patient.id,
    issuedBy: SIGNER,
    content: {
      issuer: { name: 'J', document: null, registry: null, address: null },
      city: null,
      patientName: 'Maria Sigilosa',
      items: [{ label: 'Curativo', frequency: 'diária' }],
      freeText: null,
      signer: { name: 'J', registry: 'COREN-SP 1' },
    },
  });
  await repos.nursingPrescriptions.save(prescription);
  return { planId: plan.id, patientId: patient.id, prescription };
}

const begin = (planId: string, prescriptionId: string, auth = headers) =>
  start.POST(
    jsonRequest(
      `/api/care-plans/${planId}/receituarios/${prescriptionId}/assinatura`,
      'POST',
      undefined,
      auth,
    ),
    { params: Promise.resolve({ id: planId, prescriptionId }) },
  );

const returnWith = (query: string, flowCookie?: string, auth = headers) =>
  callback.GET(
    jsonRequest(`${SIGNATURE_CALLBACK_PATH}?${query}`, 'GET', undefined, {
      ...auth,
      cookie: [
        auth.cookie,
        flowCookie ? `${lib.SIGNATURE_FLOW_COOKIE}=${flowCookie}` : null,
      ]
        .filter(Boolean)
        .join('; '),
    }),
  );

beforeAll(async () => {
  start = await import(
    '@/app/api/care-plans/[id]/receituarios/[prescriptionId]/assinatura/route'
  );
  callback = await import('@/app/api/care-plans/assinatura-icp/callback/route');
  lib = await import('@/lib/server/prescription-signature');
  caPem = createTestIcpIdentity({ cn: 'RAIZ' }).caPem;
  const { clinics } = await getRepositories(systemScope());
  await clinics.create(
    Clinic.restore({
      id: CLINIC,
      name: 'Jeiciele',
      kind: 'individual',
      cpf: CPF,
      professionalName: 'J',
      professionalRegistry: 'COREN-SP 1',
      createdBy: 'test-fixture',
      createdAt: new Date(),
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  completion.result = { ok: true };
});

describe('Feature: início da assinatura pela rota (#958)', () => {
  it('Dado o recurso desligado, Quando inicia, Então 503 sem cookie', async () => {
    const { planId, prescription } = await seed();

    const response = await begin(planId, prescription.id);

    expect(response.status).toBe(503);
    expect(response.cookies.get(lib.SIGNATURE_FLOW_COOKIE)).toBeUndefined();
  });

  it('Dado a prescritora com o recurso ligado, Quando inicia, Então devolve a URL do VIDaaS e o cookie cifrado só no caminho do retorno', async () => {
    enable();
    const { planId, prescription } = await seed();

    const response = await begin(planId, prescription.id);
    const body = (await response.json()) as {
      data: { authorizeUrl: string };
    };
    const cookie = response.cookies.get(lib.SIGNATURE_FLOW_COOKIE);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const url = new URL(body.data.authorizeUrl);
    expect(url.origin + url.pathname).toBe(
      'https://hml.vidaas.test/v0/oauth/authorize',
    );
    expect(url.searchParams.get('scope')).toBe('single_signature');
    expect(url.searchParams.has('login_hint')).toBe(false);
    expect(body.data.authorizeUrl).not.toContain(CPF);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(
      `https://app.test${SIGNATURE_CALLBACK_PATH}`,
    );
    expect(cookie).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: SIGNATURE_CALLBACK_PATH,
      maxAge: lib.SIGNATURE_FLOW_TTL_SECONDS,
    });
    expect(lib.openSignatureFlow(cookie?.value)?.prescriptionId).toBe(
      prescription.id,
    );
  });

  it('Dado sem sessão, Quando inicia, Então 401', async () => {
    enable();

    const response = await begin('plano', 'rct', { cookie: '' });

    expect(response.status).toBe(401);
  });

  it('Dado outra pessoa da equipe, Quando inicia, Então 403 e nenhum cookie', async () => {
    enable();
    const { planId, prescription } = await seed();

    const response = await begin(
      planId,
      prescription.id,
      cookieHeaderFor('company_admin', 'outra@rota.com', CLINIC),
    );

    expect(response.status).toBe(403);
    expect(response.cookies.get(lib.SIGNATURE_FLOW_COOKIE)).toBeUndefined();
  });
});

describe('Feature: retorno do PSC pela rota (#958)', () => {
  const flowFor = (planId: string, patientId: string, prescriptionId: string) =>
    lib.sealSignatureFlow({
      state: 'estado',
      codeVerifier: 'verificador',
      subject: SIGNER,
      carePlanId: planId,
      prescriptionId,
      patientId,
      startedAt: Date.now(),
    });

  it('Dado o recurso desligado ou sem cookie do fluxo, Quando retorna, Então volta à lista de pacientes com o motivo', async () => {
    const off = await returnWith('code=c&state=estado');
    expect(new URL(off.headers.get('location') ?? '').search).toBe(
      '?assinatura=erro&motivo=nao_configurado',
    );

    enable();
    const response = await returnWith('code=c&state=estado');
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/pacientes');
    expect(location.searchParams.get('motivo')).toBe('fluxo_invalido');
    expect(response.cookies.get(lib.SIGNATURE_FLOW_COOKIE)).toMatchObject({
      value: '',
      maxAge: 0,
      path: SIGNATURE_CALLBACK_PATH,
    });
  });

  it('Dado conclusão com sucesso ou com motivo, Quando retorna, Então volta à aba do plano do paciente e apaga o cookie', async () => {
    enable();
    const { planId, patientId, prescription } = await seed();
    const flow = flowFor(planId, patientId, prescription.id);

    const ok = await returnWith('code=c&state=estado', flow);
    const okUrl = new URL(ok.headers.get('location') ?? '');
    expect(okUrl.origin).toBe('https://app.test');
    expect(okUrl.pathname).toBe(`/pacientes/${patientId}`);
    expect(Object.fromEntries(okUrl.searchParams)).toEqual({
      aba: 'planoCuidados',
      plano: planId,
      assinatura: 'ok',
    });
    expect(ok.headers.get('Cache-Control')).toBe('no-store');
    expect(ok.cookies.get(lib.SIGNATURE_FLOW_COOKIE)?.maxAge).toBe(0);

    completion.result = { ok: false, reason: 'cpf_divergente' };
    const refused = await returnWith('code=c&state=estado', flow);
    expect(
      new URL(refused.headers.get('location') ?? '').searchParams.get('motivo'),
    ).toBe('cpf_divergente');

    completion.result = new Error('banco fora');
    const broken = await returnWith('code=c&state=estado', flow);
    const brokenUrl = new URL(broken.headers.get('location') ?? '');
    expect(brokenUrl.pathname).toBe(`/pacientes/${patientId}`);
    expect(brokenUrl.searchParams.get('motivo')).toBe('falha_provedor');
  });

  it('Dado profissional sem vínculo com o paciente do plano, Quando retorna, Então nao_permitido sem concluir (R4)', async () => {
    enable();
    const { planId, patientId, prescription } = await seed();
    completion.result = new Error('não deveria concluir');

    const response = await returnWith(
      'code=c&state=estado',
      flowFor(planId, patientId, prescription.id),
      cookieHeaderFor('profissional', SIGNER, CLINIC, 'prof-sem-vinculo'),
    );

    expect(
      new URL(response.headers.get('location') ?? '').searchParams.get(
        'motivo',
      ),
    ).toBe('nao_permitido');
  });

  it('Dado sem sessão, Quando retorna, Então 401 sem redirecionar', async () => {
    enable();

    const response = await callback.GET(
      jsonRequest(`${SIGNATURE_CALLBACK_PATH}?code=c`, 'GET', undefined, {
        cookie: '',
      }),
    );

    expect(response.status).toBe(401);
  });
});
