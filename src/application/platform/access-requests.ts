import type {
  ClinicProvisioning,
  ClinicProvisioningScope,
} from '@/application/ports/clinic-provisioning';
import type { EmailGateway } from '@/application/ports/email-gateway';
import {
  type AccessRequest,
  ALREADY_DECIDED_MESSAGE,
  accessRequestCutoffs,
} from '@/domain/access-request/access-request';
import type { AccessRequestRepository } from '@/domain/access-request/access-request-repository';
import { AuditEvent } from '@/domain/audit/audit-event';
import type { AuditEventRepository } from '@/domain/audit/audit-event-repository';
import type { ClinicRepository } from '@/domain/clinic/clinic-repository';
import { ConflictError, NotFoundError } from '@/domain/shared/errors';
import { logError } from '@/lib/log-error';
import { CreateClinic, type CreatedClinic } from './create-clinic';

export interface AccessRequestDecision {
  by: string;
  at: Date;
}

async function load(
  requests: AccessRequestRepository,
  id: string,
): Promise<AccessRequest> {
  const request = await requests.findById(id);
  if (!request) throw new NotFoundError('Pedido de acesso', id);
  return request;
}

/** Duas decisões ao mesmo tempo: só a primeira vale; a outra desfaz tudo. */
async function saveDecision(
  requests: AccessRequestRepository,
  decided: AccessRequest,
): Promise<void> {
  if (!(await requests.saveTransition(decided, 'confirmed'))) {
    throw new ConflictError(ALREADY_DECIDED_MESSAGE);
  }
}

/**
 * Aprovar cria a empresa da autônoma pelo mesmo caso de uso do cadastro manual
 * (`CreateClinic`) e decide o pedido na mesma transação: ou os dois gravam, ou
 * nenhum. O convite fica com quem chama, depois do commit.
 */
export class ApproveAccessRequest {
  constructor(
    private readonly requests: AccessRequestRepository,
    private readonly clinics: ClinicRepository,
    private readonly provisioning: ClinicProvisioning,
  ) {}

  async execute(
    id: string,
    decision: AccessRequestDecision,
    recordAudit: (
      auditEvents: AuditEventRepository,
      created: CreatedClinic,
    ) => Promise<void>,
  ): Promise<CreatedClinic> {
    const request = await load(this.requests, id);
    const { cpf, phone } = request.confirmedContact();
    return new CreateClinic(this.clinics, this.provisioning).execute(
      {
        kind: 'individual',
        name: request.fullName,
        cpf,
        contactPhone: phone,
        contactEmail: request.email,
        adminEmail: request.email,
        professionalRegistry: request.registry,
        createdBy: decision.by,
      },
      async (auditEvents, created, repos: ClinicProvisioningScope) => {
        await saveDecision(
          repos.accessRequests,
          request.approve({ ...decision, clinicId: created.clinic.id }),
        );
        await recordAudit(auditEvents, created);
      },
    );
  }
}

/** Recusar só decide o pedido e grava a trilha de plataforma, juntos. */
export class RefuseAccessRequest {
  constructor(
    private readonly requests: AccessRequestRepository,
    private readonly provisioning: ClinicProvisioning,
  ) {}

  async execute(
    id: string,
    decision: AccessRequestDecision & { note?: string | null },
    recordAudit: (auditEvents: AuditEventRepository) => Promise<void>,
  ): Promise<AccessRequest> {
    const refused = (await load(this.requests, id)).refuse(decision);
    await this.provisioning.run(null, async (repos) => {
      await saveDecision(repos.accessRequests, refused);
      await recordAudit(repos.auditEvents);
    });
    return refused;
  }
}

export const REFUSAL_EMAIL = {
  subject: 'EstomaSysTech: sobre o seu pedido de acesso',
  text:
    'Recebemos o seu pedido de acesso ao EstomaSysTech e, neste momento, não ' +
    'vamos seguir com ele.\n\n' +
    'Os dados do pedido são apagados em até 30 dias. Obrigado pelo interesse.',
} as const;

/**
 * Avisa a recusa com texto fixo, sem o motivo. Melhor esforço: a decisão já
 * está gravada. Devolve se o e-mail saiu, para a tela dizer.
 */
export async function notifyRefusal(
  email: EmailGateway,
  to: string,
): Promise<boolean> {
  try {
    if (!(await email.isEnabled())) return false;
    await email.send({ to, ...REFUSAL_EMAIL });
    return true;
  } catch (error) {
    logError('Pedido de acesso: falha ao avisar a recusa', error);
    return false;
  }
}

export interface PurgeServices {
  accessRequests: AccessRequestRepository;
  auditEvents: AuditEventRepository;
}

/**
 * Apaga os pedidos vencidos (LGPD): não confirmados em 7 dias, os demais 30
 * dias depois da última mudança. Roda com o job de retenção; só grava na trilha
 * quando apagou algo, e só a contagem.
 */
export async function purgeAccessRequests(
  services: PurgeServices,
  now: Date = new Date(),
): Promise<number> {
  const deleted = await services.accessRequests.deleteExpired(
    accessRequestCutoffs(now),
  );
  if (deleted > 0) {
    await services.auditEvents.save(
      AuditEvent.create({
        clinicId: null,
        actorRole: 'system',
        actorId: 'retention-job',
        action: 'delete',
        resourceType: 'retention',
        resourceId: now.toISOString().slice(0, 10),
        detail: JSON.stringify({ accessRequests: deleted }),
      }),
    );
  }
  return deleted;
}
