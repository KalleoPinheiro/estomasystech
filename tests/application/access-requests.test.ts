import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApproveAccessRequest,
  notifyRefusal,
  purgeAccessRequests,
  REFUSAL_EMAIL,
  RefuseAccessRequest,
} from '@/application/platform/access-requests';
import type {
  ClinicProvisioning,
  ClinicProvisioningScope,
} from '@/application/ports/clinic-provisioning';
import type { EmailGateway } from '@/application/ports/email-gateway';
import {
  AccessRequest,
  ALREADY_DECIDED_MESSAGE,
} from '@/domain/access-request/access-request';
import type { AccessRequestRepository } from '@/domain/access-request/access-request-repository';
import type { Clinic } from '@/domain/clinic/clinic';
import type { ClinicRepository } from '@/domain/clinic/clinic-repository';
import type { Professional } from '@/domain/professional/professional';
import { InMemoryAuditEventRepository } from '@/infrastructure/persistence/in-memory/in-memory-audit-event-repository';
import { InMemoryUserAccountRepository } from '@/infrastructure/persistence/in-memory/in-memory-foundation-repositories';

const NOW = new Date('2027-01-31T12:00:00Z');
const DECISION = { by: 'dono@teste.invalid', at: NOW };

const confirmedRequest = () =>
  AccessRequest.create(
    {
      fullName: 'Maria Fictícia',
      email: 'maria@exemplo.test',
      corenState: 'SP',
      corenNumber: '123456',
    },
    NOW,
  ).confirm({ cpf: '52998224725', phone: '11988887777' }, NOW);

function setup(options: { claimed?: boolean; request?: AccessRequest } = {}) {
  const request = options.request ?? confirmedRequest();
  const saved: { request: AccessRequest; from: string }[] = [];
  const accessRequests = {
    findById: async (id: string) => (id === request.id ? request : null),
    saveTransition: async (next: AccessRequest, from: string) => {
      saved.push({ request: next, from });
      return options.claimed ?? true;
    },
    deleteExpired: vi.fn(async () => 0),
  } as unknown as AccessRequestRepository;
  const created: Clinic[] = [];
  const professionals: Professional[] = [];
  const clinics = {
    findByCpf: async () => null,
    create: async (clinic: Clinic) => {
      created.push(clinic);
    },
  } as unknown as ClinicRepository;
  const userAccounts = new InMemoryUserAccountRepository();
  const auditEvents = new InMemoryAuditEventRepository();
  const runIds: (string | null)[] = [];
  const provisioning: ClinicProvisioning = {
    run: (clinicId, fn) => {
      runIds.push(clinicId);
      return fn({
        clinics,
        userAccounts,
        auditEvents,
        accessRequests,
        professionals: {
          save: async (professional: Professional) => {
            professionals.push(professional);
          },
        },
      } as unknown as ClinicProvisioningScope);
    },
  };
  return {
    request,
    saved,
    created,
    professionals,
    runIds,
    auditEvents,
    accessRequests,
    approve: new ApproveAccessRequest(accessRequests, clinics, provisioning),
    refuse: new RefuseAccessRequest(accessRequests, provisioning),
  };
}

describe('Feature: decidir o pedido de acesso (DEV-274)', () => {
  it('Dado o pedido confirmado, Quando aprovar, Então cria a autônoma com os dados dele e decide na mesma transação', async () => {
    const t = setup();
    const audit = vi.fn(async () => {});

    const result = await t.approve.execute(t.request.id, DECISION, audit);

    expect(t.created).toHaveLength(1);
    expect(t.created[0]).toMatchObject({
      kind: 'individual',
      name: 'Maria Fictícia',
      cpf: '52998224725',
      cnpj: null,
      contactPhone: '+5511988887777',
      contactEmail: 'maria@exemplo.test',
      professionalRegistry: 'COREN-SP 123456',
      createdBy: DECISION.by,
    });
    expect(t.professionals[0]?.registry).toBe('COREN-SP 123456');
    expect(result.admin.email).toBe('maria@exemplo.test');
    expect(result.admin.role).toBe('company_admin');
    expect(t.runIds).toEqual([result.clinic.id]);
    expect(t.saved).toHaveLength(1);
    expect(t.saved[0]?.from).toBe('confirmed');
    expect(t.saved[0]?.request.toState()).toMatchObject({
      status: 'approved',
      createdClinicId: result.clinic.id,
      decidedBy: DECISION.by,
      decidedAt: NOW,
    });
    expect(audit).toHaveBeenCalledWith(t.auditEvents, result);
  });

  it('Dado outra decisão que chegou antes, Quando aprovar, Então falha dentro da transação e não audita', async () => {
    const t = setup({ claimed: false });
    const audit = vi.fn(async () => {});

    await expect(
      t.approve.execute(t.request.id, DECISION, audit),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: ALREADY_DECIDED_MESSAGE,
    });
    expect(audit).not.toHaveBeenCalled();
  });

  it('Dado pedido já decidido, Quando aprovar, Então recusa sem criar empresa', async () => {
    const t = setup({ request: confirmedRequest().refuse(DECISION) });

    await expect(
      t.approve.execute(t.request.id, DECISION, async () => {}),
    ).rejects.toThrow(ALREADY_DECIDED_MESSAGE);
    expect(t.created).toEqual([]);
    expect(t.runIds).toEqual([]);
  });

  it('Dado id desconhecido, Quando decidir, Então não encontra o pedido', async () => {
    const t = setup();
    for (const useCase of [t.approve, t.refuse]) {
      await expect(
        useCase.execute('x', DECISION, async () => {}),
      ).rejects.toMatchObject({
        code: 'NOT_FOUND',
        entityId: 'x',
        message: 'Pedido de acesso não encontrado(a)',
      });
    }
  });

  it('Dado o pedido confirmado, Quando recusar, Então decide e audita na mesma transação, sem empresa', async () => {
    const t = setup();
    const audit = vi.fn(async () => {});

    const refused = await t.refuse.execute(
      t.request.id,
      { ...DECISION, note: 'registro inativo' },
      audit,
    );

    expect(refused.toState()).toMatchObject({
      status: 'refused',
      refusalNote: 'registro inativo',
    });
    expect(t.runIds).toEqual([null]);
    expect(t.saved).toEqual([{ request: refused, from: 'confirmed' }]);
    expect(audit).toHaveBeenCalledWith(t.auditEvents);
    expect(t.created).toEqual([]);
  });

  it('Dado outra decisão que chegou antes, Quando recusar, Então falha e não audita', async () => {
    const t = setup({ claimed: false });
    const audit = vi.fn(async () => {});

    await expect(
      t.refuse.execute(t.request.id, DECISION, audit),
    ).rejects.toThrow(ALREADY_DECIDED_MESSAGE);
    expect(audit).not.toHaveBeenCalled();
  });
});

describe('Feature: avisar a recusa por e-mail (DEV-274)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const gateway = (over: Partial<EmailGateway> = {}) => ({
    isEnabled: vi.fn(async () => true),
    send: vi.fn(async () => {}),
    ...over,
  });

  it('Dado o canal ligado, Quando avisar, Então envia o texto fixo, sem motivo', async () => {
    const email = gateway();

    expect(await notifyRefusal(email, 'maria@exemplo.test')).toBe(true);
    expect(email.send).toHaveBeenCalledWith({
      to: 'maria@exemplo.test',
      subject: REFUSAL_EMAIL.subject,
      text: REFUSAL_EMAIL.text,
    });
    expect(REFUSAL_EMAIL.subject).toContain('pedido de acesso');
    expect(REFUSAL_EMAIL.text).toContain('apagados em até 30 dias');
  });

  it('Dado o canal desligado, Quando avisar, Então não tenta enviar', async () => {
    const email = gateway({ isEnabled: async () => false });

    expect(await notifyRefusal(email, 'maria@exemplo.test')).toBe(false);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('Dada falha no envio, Quando avisar, Então registra e não derruba a recusa', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const email = gateway({
      send: async () => {
        throw new Error('fora do ar');
      },
    });

    expect(await notifyRefusal(email, 'maria@exemplo.test')).toBe(false);
    expect(JSON.stringify(error.mock.calls)).toContain(
      'falha ao avisar a recusa',
    );
  });
});

describe('Feature: apagar pedidos vencidos (DEV-274)', () => {
  it('Dados pedidos vencidos, Quando a retenção roda, Então apaga pelos cortes e grava só a contagem', async () => {
    const { accessRequests, auditEvents } = setup();
    vi.mocked(accessRequests.deleteExpired).mockResolvedValue(2);

    expect(
      await purgeAccessRequests({ accessRequests, auditEvents }, NOW),
    ).toBe(2);
    expect(accessRequests.deleteExpired).toHaveBeenCalledWith({
      pending: new Date('2027-01-24T12:00:00Z'),
      settled: new Date('2027-01-01T12:00:00Z'),
    });
    const [event, ...rest] = await auditEvents.findPlatformTrail();
    expect(rest).toEqual([]);
    expect(event).toMatchObject({
      clinicId: null,
      actorRole: 'system',
      actorId: 'retention-job',
      action: 'delete',
      resourceType: 'retention',
      resourceId: '2027-01-31',
      detail: '{"accessRequests":2}',
    });
  });

  it('Dado nada vencido, Quando a retenção roda, Então não grava na trilha', async () => {
    const { accessRequests, auditEvents } = setup();

    expect(await purgeAccessRequests({ accessRequests, auditEvents })).toBe(0);
    expect(await auditEvents.findPlatformTrail()).toEqual([]);
  });
});
