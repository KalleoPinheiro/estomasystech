import { createHash } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Clinic } from '@/domain/clinic/clinic';
import { CarePlan } from '@/domain/clinical/care-plan';
import {
  NursingPrescription,
  type PrescriptionContent,
} from '@/domain/clinical/nursing-prescription';
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/shared/errors';
import { currentDataCipher, getRepositories } from '@/infrastructure/container';
import { DrizzleClinicRepository } from '@/infrastructure/persistence/drizzle/drizzle-clinic-repository';
import { DrizzlePrescriptionSignatureRepository } from '@/infrastructure/persistence/drizzle/drizzle-prescription-signature-repository';
import type { PrescriptionSigningConfig } from '@/infrastructure/signature/signature-config';
import type { Session } from '@/lib/auth/session';
import { clinicScope, systemScope } from '@/lib/auth/tenant-scope';
import { verifyPadesPdf } from '@/lib/documents/pades-verify';
import { buildPatient } from '../../support/builders';
import { ensureClinic } from '../../support/clinics';
import {
  createTestIcpIdentity,
  type TestIcpIdentity,
} from '../../support/fake-icp-cms';
import { FakeSignatureGateway } from '../../support/fake-signature-gateway';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

/**
 * Assinatura ICP-Brasil do receituário (#958, ADR-119): a prescritora inicia,
 * autoriza no PSC e o retorno assina só o hash, confere o PAdES (cadeia,
 * vigência e CPF) e grava o PDF cifrado com a trilha. Tudo que falha volta
 * como motivo, sem gravar nada.
 */

const CLINIC = 'clinica-assinatura-autonoma';
const COMPANY = 'clinica-assinatura-empresa';
const CPF = '52998224725';
const SIGNER = 'jeiciele@autonoma.com';

const content: PrescriptionContent = {
  issuer: {
    name: 'Jeiciele Silva',
    document: { label: 'CPF', value: '529.982.247-25' },
    registry: 'COREN-SP 123456',
    address: null,
  },
  city: 'São Paulo',
  patientName: 'Maria Sigilosa',
  items: [{ label: 'Curativo com espuma', frequency: 'a cada 72 h' }],
  freeText: null,
  signer: { name: 'Jeiciele Silva', registry: 'COREN-SP 123456' },
};

const sessionOf = (
  clinicId = CLINIC,
  subject = SIGNER,
  role: Session['role'] = 'company_admin',
): Session => ({
  expiresAtMs: Date.now() + 3_600_000,
  subject,
  accountId: `conta-${subject.split('@')[0]}`,
  role,
  clinicId,
  professionalId: null,
});

let lib: typeof import('@/lib/server/prescription-signature');
let prescriptionLib: typeof import('@/lib/server/prescription');
let identity: TestIcpIdentity;
let stranger: TestIcpIdentity;

const configWith = (
  gateway: FakeSignatureGateway,
  anchors: string[] = [identity.caPem],
): PrescriptionSigningConfig => ({
  gateway,
  trustedCaPems: anchors,
  redirectUri: 'https://app.test/api/care-plans/assinatura-icp/callback',
});

async function seedPrescription(clinicId = CLINIC, issuedBy = SIGNER) {
  const repos = await getRepositories(clinicScope(clinicId));
  const patient = buildPatient({ fullName: 'Maria Sigilosa' });
  await repos.patients.save(patient);
  const plan = CarePlan.create({ patientId: patient.id });
  await repos.carePlans.save(plan);
  const prescription = NursingPrescription.create({
    carePlanId: plan.id,
    patientId: patient.id,
    issuedBy,
    content,
  });
  await repos.nursingPrescriptions.save(prescription);
  return { planId: plan.id, patientId: patient.id, prescription };
}

async function startFlow(
  planId: string,
  prescriptionId: string,
  gateway: FakeSignatureGateway,
) {
  const started = await lib.beginPrescriptionSigning(
    sessionOf(),
    planId,
    prescriptionId,
    configWith(gateway),
  );
  const flow = lib.openSignatureFlow(started.sealedFlow);
  if (!flow) throw new Error('fluxo deveria abrir');
  return { started, flow };
}

const signaturesOf = async (resourceId: string) => {
  const { auditEvents } = await getRepositories(clinicScope(CLINIC));
  return (
    await auditEvents.findAll({ resourceType: 'receituario', resourceId })
  ).filter((event) => event.detail === 'assinatura digital ICP-Brasil');
};

beforeAll(async () => {
  lib = await import('@/lib/server/prescription-signature');
  prescriptionLib = await import('@/lib/server/prescription');
  identity = createTestIcpIdentity({ cn: 'JEICIELE SILVA', sanCpf: CPF });
  stranger = createTestIcpIdentity({
    cn: 'OUTRA PESSOA',
    sanCpf: '11144477735',
  });
  const { clinics } = await getRepositories(systemScope());
  await clinics.create(
    Clinic.restore({
      id: CLINIC,
      name: 'Jeiciele Silva',
      kind: 'individual',
      cpf: CPF,
      professionalName: 'Jeiciele Silva',
      professionalRegistry: 'COREN-SP 123456',
      createdBy: 'test-fixture',
      createdAt: new Date(),
    }),
  );
  await ensureClinic(COMPANY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Feature: início da assinatura ICP-Brasil do receituário (#958)', () => {
  it('Dado a prescritora da autônoma, Quando inicia, Então recebe a URL do PSC com PKCE S256 e o fluxo selado só abre com a chave de dados', async () => {
    const { planId, patientId, prescription } = await seedPrescription();
    const gateway = new FakeSignatureGateway(identity);

    const { started, flow } = await startFlow(planId, prescription.id, gateway);

    const [authorize] = gateway.authorizeCalls;
    expect(started.authorizeUrl).toContain('https://psc.test/');
    expect(authorize).toEqual({
      state: flow.state,
      codeChallenge: createHash('sha256')
        .update(flow.codeVerifier)
        .digest('base64url'),
      redirectUri: 'https://app.test/api/care-plans/assinatura-icp/callback',
    });
    expect(flow).toMatchObject({
      subject: SIGNER,
      carePlanId: planId,
      prescriptionId: prescription.id,
      patientId,
    });
    expect(flow.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(started.sealedFlow).not.toContain(flow.codeVerifier);
  });

  it('Dado quem não emitiu, receituário de outro plano, empresa com CNPJ ou já assinado, Quando inicia, Então recusa', async () => {
    const { planId, prescription } = await seedPrescription();
    const gateway = new FakeSignatureGateway(identity);
    const config = configWith(gateway);

    await expect(
      lib.beginPrescriptionSigning(
        sessionOf(CLINIC, 'outra@autonoma.com'),
        planId,
        prescription.id,
        config,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      lib.beginPrescriptionSigning(
        sessionOf(),
        'outro-plano',
        prescription.id,
        config,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);

    const company = await seedPrescription(COMPANY);
    await expect(
      lib.beginPrescriptionSigning(
        sessionOf(COMPANY),
        company.planId,
        company.prescription.id,
        config,
      ),
    ).rejects.toThrow(/profissional autônoma/);

    const { flow } = await startFlow(planId, prescription.id, gateway);
    await lib.completePrescriptionSigning(
      sessionOf(),
      flow,
      { code: 'c', state: flow.state, error: null },
      config,
    );
    await expect(
      lib.beginPrescriptionSigning(
        sessionOf(),
        planId,
        prescription.id,
        config,
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('Dado cadastro da clínica que não se lê, Quando inicia, Então trata como empresa e recusa', async () => {
    const { planId, prescription } = await seedPrescription();
    vi.spyOn(
      DrizzleClinicRepository.prototype,
      'findById',
    ).mockResolvedValueOnce(null);

    await expect(
      lib.beginPrescriptionSigning(
        sessionOf(),
        planId,
        prescription.id,
        configWith(new FakeSignatureGateway(identity)),
      ),
    ).rejects.toThrow(/profissional autônoma/);
  });

  it('Dado cookie ausente, adulterado, incompleto, vencido ou do futuro, Quando abre o fluxo, Então é inválido', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    const flow = {
      state: 's',
      codeVerifier: 'v',
      subject: SIGNER,
      carePlanId: 'p',
      prescriptionId: 'r',
      patientId: 'pt',
      startedAt: now.getTime(),
    };
    const sealed = lib.sealSignatureFlow(flow);

    expect(lib.openSignatureFlow(sealed, now)).toEqual(flow);
    expect(lib.openSignatureFlow(undefined, now)).toBeNull();
    // JSON em claro: `decrypt` devolveria como veio; o cookie não autentica.
    expect(lib.openSignatureFlow(JSON.stringify(flow), now)).toBeNull();
    expect(lib.openSignatureFlow('v1.00000000.lixo', now)).toBeNull();
    expect(
      lib.openSignatureFlow(currentDataCipher().encrypt('null'), now),
    ).toBeNull();
    expect(
      lib.openSignatureFlow(
        currentDataCipher().encrypt(JSON.stringify({ ...flow, state: '' })),
        now,
      ),
    ).toBeNull();
    expect(
      lib.openSignatureFlow(
        currentDataCipher().encrypt(
          JSON.stringify({ ...flow, startedAt: 'ontem' }),
        ),
        now,
      ),
    ).toBeNull();
    expect(
      lib.openSignatureFlow(sealed, new Date(now.getTime() + 601_000)),
    ).toBeNull();
    expect(
      lib.openSignatureFlow(sealed, new Date(now.getTime() - 1)),
    ).toBeNull();
  });
});

describe('Feature: retorno do PSC e prova da assinatura (#958)', () => {
  it('Dado autorização no PSC, Quando retorna, Então só o hash sai, o PAdES confere e o PDF assinado fica cifrado, auditado e entregue', async () => {
    const { planId, patientId, prescription } = await seedPrescription();
    const gateway = new FakeSignatureGateway(identity);
    const { flow } = await startFlow(planId, prescription.id, gateway);
    const now = new Date();

    const result = await lib.completePrescriptionSigning(
      sessionOf(),
      flow,
      { code: 'code-1', state: flow.state, error: null },
      configWith(gateway),
      now,
    );

    expect(result).toEqual({ ok: true });
    expect(gateway.exchangeCalls).toEqual([
      {
        code: 'code-1',
        codeVerifier: flow.codeVerifier,
        redirectUri: 'https://app.test/api/care-plans/assinatura-icp/callback',
      },
    ]);
    const [signCall] = gateway.signCalls;
    expect(signCall).toEqual({
      accessToken: 'token-de-teste',
      hashId: prescription.id,
      alias: `Receituario ${prescription.documentNumber}.pdf`,
      sha256Base64: expect.stringMatching(/^[A-Za-z0-9+/]{43}=$/),
    });
    expect(JSON.stringify(gateway.signCalls)).not.toContain('Maria');

    const repos = await getRepositories(clinicScope(CLINIC));
    const pdf = await repos.prescriptionSignatures.readSignedPdf(
      prescription.id,
    );
    const verified = verifyPadesPdf({
      pdfBytes: pdf as Uint8Array,
      expectedSignerCpf: CPF,
      trustedCaPems: [identity.caPem],
    });
    expect(
      await repos.prescriptionSignatures.findByPrescriptionId(prescription.id),
    ).toEqual({
      prescriptionId: prescription.id,
      signedBy: SIGNER,
      signedPdfSha256: verified.signedPdfSha256,
      signerCertSubject: verified.signerCertSubject,
      signerCertSerial: verified.signerCertSerial,
      signerCertIssuer: verified.signerCertIssuer,
      signaturePolicy: 'AD-RB',
      pscProvider: 'vidaas',
      signedAt: now,
      tsaTimestampAt: null,
    });
    const [audit, ...more] = await signaturesOf(prescription.id);
    expect(more).toHaveLength(0);
    expect(audit).toMatchObject({
      action: 'create',
      actorId: `conta-${SIGNER.split('@')[0]}`,
      patientId,
    });

    const delivered = await prescriptionLib.renderPrescriptionFor(
      sessionOf(),
      planId,
      prescription.id,
    );
    expect(delivered.fileName).toBe(
      `receituario-${prescription.documentNumber}-assinado.pdf`,
    );
    expect(delivered.bytes).toEqual(pdf);
    expect(
      await prescriptionLib.listPrescriptionsFor(sessionOf(), planId),
    ).toEqual([
      {
        id: prescription.id,
        documentNumber: prescription.documentNumber,
        issuedAt: prescription.issuedAt.toISOString(),
        signedAt: now.toISOString(),
      },
    ]);
  });

  it('Dado erro do PSC, code ausente, state ou sessão trocados, Quando retorna, Então devolve o motivo e não grava', async () => {
    const { planId, prescription } = await seedPrescription();
    const gateway = new FakeSignatureGateway(identity);
    const config = configWith(gateway);
    const { flow } = await startFlow(planId, prescription.id, gateway);

    const cases = [
      [sessionOf(), { code: null, state: flow.state, error: 'access_denied' }],
      [sessionOf(), { code: null, state: flow.state, error: null }],
      [sessionOf(), { code: 'c', state: 'outro', error: null }],
      [
        sessionOf(CLINIC, 'outra@autonoma.com'),
        { code: 'c', state: flow.state, error: null },
      ],
    ] as const;
    const reasons = [];
    for (const [session, callback] of cases) {
      reasons.push(
        await lib.completePrescriptionSigning(session, flow, callback, config),
      );
    }

    expect(reasons).toEqual([
      { ok: false, reason: 'negado' },
      { ok: false, reason: 'fluxo_invalido' },
      { ok: false, reason: 'fluxo_invalido' },
      { ok: false, reason: 'fluxo_invalido' },
    ]);
    expect(gateway.exchangeCalls).toHaveLength(0);
    const repos = await getRepositories(clinicScope(CLINIC));
    expect(
      await repos.prescriptionSignatures.findByPrescriptionId(prescription.id),
    ).toBeNull();
  });

  it('Dado regra que mudou, receituário sumido, PSC fora, certificado de outro CPF ou AC não confiável, Quando retorna, Então devolve o motivo certo', async () => {
    const gateway = new FakeSignatureGateway(identity);
    const config = configWith(gateway);
    const callbackOf = (flow: { state: string }) => ({
      code: 'c',
      state: flow.state,
      error: null,
    });

    const pending = await seedPrescription();
    const anonFlow = (
      await startFlow(pending.planId, pending.prescription.id, gateway)
    ).flow;
    const atendente = sessionOf(CLINIC, SIGNER, 'atendente');
    expect(
      await lib.completePrescriptionSigning(
        atendente,
        anonFlow,
        callbackOf(anonFlow),
        config,
      ),
    ).toEqual({ ok: false, reason: 'nao_permitido' });
    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        { ...anonFlow, carePlanId: 'plano-sumido' },
        callbackOf(anonFlow),
        config,
      ),
    ).toEqual({ ok: false, reason: 'fluxo_invalido' });

    const offline = new FakeSignatureGateway(identity);
    offline.exchangeCode = async () => {
      throw new Error('fora do ar');
    };
    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        anonFlow,
        callbackOf(anonFlow),
        configWith(offline),
      ),
    ).toEqual({ ok: false, reason: 'falha_provedor' });

    const wrongCpf = new FakeSignatureGateway(stranger);
    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        anonFlow,
        callbackOf(anonFlow),
        configWith(wrongCpf, [stranger.caPem]),
      ),
    ).toEqual({ ok: false, reason: 'cpf_divergente' });

    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        anonFlow,
        callbackOf(anonFlow),
        configWith(gateway, [stranger.caPem]),
      ),
    ).toEqual({ ok: false, reason: 'assinatura_invalida' });
  });

  it('Dado duas abas no mesmo receituário, Quando a outra grava antes, Então esta devolve já assinado e fica uma assinatura só', async () => {
    const { planId, prescription } = await seedPrescription();
    const gateway = new FakeSignatureGateway(identity);
    const first = await startFlow(planId, prescription.id, gateway);
    const second = await startFlow(planId, prescription.id, gateway);
    gateway.beforeSign = async () => {
      gateway.beforeSign = null;
      await lib.completePrescriptionSigning(
        sessionOf(),
        second.flow,
        { code: 'c2', state: second.flow.state, error: null },
        configWith(gateway),
      );
    };

    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        first.flow,
        { code: 'c1', state: first.flow.state, error: null },
        configWith(gateway),
      ),
    ).toEqual({ ok: false, reason: 'ja_assinado' });
    expect(await signaturesOf(prescription.id)).toHaveLength(1);
    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        first.flow,
        { code: 'c1', state: first.flow.state, error: null },
        configWith(gateway),
      ),
    ).toEqual({ ok: false, reason: 'ja_assinado' });
  });
});

describe('Feature: quem vê o botão de assinar (#958)', () => {
  it('Dado o recurso desligado, Quando lista, Então o resumo não muda; ligado, só a prescritora vê canSign', async () => {
    const { planId, prescription } = await seedPrescription();
    const plain = {
      id: prescription.id,
      documentNumber: prescription.documentNumber,
      issuedAt: prescription.issuedAt.toISOString(),
    };
    // Desligado de propósito: o shell de quem roda pode ter as variáveis.
    vi.stubEnv('VIDAAS_BASE_URL', '');
    expect(lib.signingConfig()).toBeNull();
    expect(
      await prescriptionLib.listPrescriptionsFor(sessionOf(), planId),
    ).toEqual([plain]);

    vi.stubEnv('VIDAAS_CLIENT_ID', 'cliente');
    vi.stubEnv('VIDAAS_CLIENT_SECRET', 'segredo');
    vi.stubEnv('VIDAAS_BASE_URL', 'https://hml.vidaas.test');
    vi.stubEnv('APP_URL', 'https://app.test');
    vi.stubEnv('ICP_BRASIL_TRUST_ANCHORS', identity.caPem);

    expect(lib.signingConfig()).not.toBeNull();
    expect(
      await prescriptionLib.listPrescriptionsFor(sessionOf(), planId),
    ).toEqual([{ ...plain, canSign: true }]);
    expect(
      await prescriptionLib.listPrescriptionsFor(
        sessionOf(CLINIC, 'outra@autonoma.com'),
        planId,
      ),
    ).toEqual([plain]);
  });

  it('Dado profissional prescritora ou receituário anonimizado, Quando monta o resumo, Então canSign segue o papel e o conteúdo', async () => {
    const { prescription } = await seedPrescription();
    const repos = await getRepositories(clinicScope(CLINIC));
    const clinic = await repos.clinics.findById(CLINIC);
    const anonymized = NursingPrescription.restore({
      id: 'anon-1',
      carePlanId: prescription.carePlanId,
      patientId: prescription.patientId,
      issuedBy: SIGNER,
      issuedAt: prescription.issuedAt,
      content: null,
    });

    const summaries = await prescriptionLib.withSignatures(
      repos,
      [prescription, anonymized],
      {
        session: sessionOf(CLINIC, SIGNER, 'profissional'),
        enabled: true,
        clinic,
      },
    );

    expect(summaries.map((summary) => summary.canSign)).toEqual([
      true,
      undefined,
    ]);
    expect(
      (
        await prescriptionLib.withSignatures(repos, [prescription], {
          session: sessionOf(CLINIC, SIGNER, 'atendente'),
          enabled: true,
          clinic,
        })
      )[0]?.canSign,
    ).toBeUndefined();
  });
});

describe('Feature: a prescritora impressa é a titular do certificado (#958)', () => {
  it('Dado receituário em nome de outra profissional, Quando inicia, lista ou retorna, Então não assina', async () => {
    const repos = await getRepositories(clinicScope(CLINIC));
    const patient = buildPatient({ fullName: 'Maria Sigilosa' });
    await repos.patients.save(patient);
    const plan = CarePlan.create({ patientId: patient.id });
    await repos.carePlans.save(plan);
    const foreign = NursingPrescription.create({
      carePlanId: plan.id,
      patientId: patient.id,
      issuedBy: SIGNER,
      content: {
        ...content,
        signer: { name: 'Outra Enfermeira', registry: 'COREN-SP 999' },
      },
    });
    await repos.nursingPrescriptions.save(foreign);
    const gateway = new FakeSignatureGateway(identity);

    await expect(
      lib.beginPrescriptionSigning(
        sessionOf(),
        plan.id,
        foreign.id,
        configWith(gateway),
      ),
    ).rejects.toThrow('emitido em nome de outra profissional');
    const clinic = await repos.clinics.findById(CLINIC);
    const [summary] = await prescriptionLib.withSignatures(repos, [foreign], {
      session: sessionOf(),
      enabled: true,
      clinic,
    });
    expect(summary?.canSign).toBeUndefined();

    const flow = {
      state: 's',
      codeVerifier: 'v',
      subject: SIGNER,
      carePlanId: plan.id,
      prescriptionId: foreign.id,
      patientId: patient.id,
      startedAt: Date.now(),
    };
    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        flow,
        { code: 'c', state: 's', error: null },
        configWith(gateway),
      ),
    ).toEqual({ ok: false, reason: 'nao_permitido' });
  });

  it('Dada empresa com CNPJ ou autônoma sem CPF, Quando lista, Então ninguém vê canSign', async () => {
    const { prescription } = await seedPrescription();
    const repos = await getRepositories(clinicScope(CLINIC));
    const autonoma = await repos.clinics.findById(CLINIC);
    const company = await (
      await getRepositories(clinicScope(COMPANY))
    ).clinics.findById(COMPANY);
    const semCpf = Clinic.restore({
      id: CLINIC,
      name: 'Jeiciele Silva',
      kind: 'individual',
      cpf: null,
      professionalName: 'Jeiciele Silva',
      professionalRegistry: 'COREN-SP 123456',
      createdBy: 'test-fixture',
      createdAt: new Date(),
    });
    const canSignWith = async (clinic: Clinic | null) =>
      (
        await prescriptionLib.withSignatures(repos, [prescription], {
          session: sessionOf(),
          enabled: true,
          clinic,
        })
      )[0]?.canSign;

    expect(await canSignWith(autonoma)).toBe(true);
    expect(await canSignWith(company)).toBeUndefined();
    expect(await canSignWith(semCpf)).toBeUndefined();
    expect(await canSignWith(null)).toBeUndefined();
  });

  it('Dada a gravação recusada por regra ou por falha do banco, Quando retorna, Então devolve o motivo ou propaga a falha', async () => {
    const gateway = new FakeSignatureGateway(identity);
    const config = configWith(gateway);
    const save = vi.spyOn(
      DrizzlePrescriptionSignatureRepository.prototype,
      'save',
    );

    const anon = await seedPrescription();
    const anonFlow = (
      await startFlow(anon.planId, anon.prescription.id, gateway)
    ).flow;
    save.mockRejectedValueOnce(
      new ValidationError(
        'Receituário anonimizado pela retenção não pode ser assinado',
      ),
    );
    expect(
      await lib.completePrescriptionSigning(
        sessionOf(),
        anonFlow,
        { code: 'c', state: anonFlow.state, error: null },
        config,
      ),
    ).toEqual({ ok: false, reason: 'nao_permitido' });

    const broken = await seedPrescription();
    const brokenFlow = (
      await startFlow(broken.planId, broken.prescription.id, gateway)
    ).flow;
    save.mockRejectedValueOnce(new Error('banco fora'));
    await expect(
      lib.completePrescriptionSigning(
        sessionOf(),
        brokenFlow,
        { code: 'c', state: brokenFlow.state, error: null },
        config,
      ),
    ).rejects.toThrow('banco fora');
  });
});
