import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { CreateAccount } from '@/application/auth/create-account';
import {
  assertCanGrantGuardianAccess,
  MINOR_PATIENT_ACCOUNT_MESSAGE,
} from '@/application/auth/grant-guardian-access';
import { appUrlFromEnv, sendInvite } from '@/application/auth/send-invite';
import { USER_ROLES } from '@/domain/auth/user-role';
import { ValidationError } from '@/domain/shared/errors';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { recordAudit, recordAuditNow } from '@/lib/audit';
import { UNSET_PASSWORD_HASH } from '@/lib/auth/password';
import { requireStaffSession } from '@/lib/auth/require-session';
import { clinicScope, writeClinicId } from '@/lib/auth/tenant-scope';
import { toUserAccountDto } from '@/lib/dto';
import { listAccountsFor } from '@/lib/server/data/settings';

const createSchema = z
  .object({
    email: z.string().min(3).max(200),
    // Sem `password`: quem define a senha é a própria pessoa, pelo link do
    // convite enviado por e-mail (ADR-004). A conta nasce sem senha usável.
    role: z.enum(USER_ROLES),
    professionalId: z.string().max(100).nullish(),
    // Conta de portal nasce vinculada ao cadastro (#196).
    patientId: z.string().max(100).nullish(),
    partnerId: z.string().max(100).nullish(),
    guardianId: z.string().max(100).nullish(),
    // Acesso do responsável ao portal (ADR-027): a equipe atesta que o paciente
    // (ou seu representante legal) autorizou.
    guardianAuthorization: z.boolean().optional(),
  })
  .refine((data) => data.role !== 'profissional' || !!data.professionalId, {
    // Sem professionalId, a sessão do profissional nasce com vínculo nulo e o
    // escopo dinâmico (R4) nega acesso a todo paciente — conta inutilizável.
    message: 'professionalId é obrigatório para o papel profissional',
    path: ['professionalId'],
  });

type CreateAccountBody = z.infer<typeof createSchema>;
type Repositories = Awaited<ReturnType<typeof getRepositories>>;

/** Menor não tem conta própria: quem acessa é o representante (#372). */
async function assertPatientCanHaveAccount(
  patients: Repositories['patients'],
  patientId: string,
): Promise<void> {
  const patient = await patients.findById(patientId);
  if (!patient) {
    throw new ValidationError('Paciente vinculado não encontrado');
  }
  if (patient.isMinorOn()) {
    throw new ValidationError(MINOR_PATIENT_ACCOUNT_MESSAGE);
  }
}

/**
 * Vínculos da conta, nesta ordem: profissional, paciente, parceiro e
 * responsável. Repositórios escopados à empresa-alvo: cadastro de outra
 * empresa não é encontrado — mesma resposta de um id inexistente.
 */
async function assertLinkedRecords(
  { professionals, patients, partners, guardians }: Repositories,
  body: CreateAccountBody,
): Promise<void> {
  if (
    body.professionalId &&
    !(await professionals.findById(body.professionalId))
  ) {
    throw new ValidationError('Profissional vinculado não encontrado');
  }
  if (body.role === 'patient' && body.patientId) {
    await assertPatientCanHaveAccount(patients, body.patientId);
  }
  if (
    body.role === 'partner' &&
    body.partnerId &&
    !(await partners.findById(body.partnerId))
  ) {
    throw new ValidationError('Parceiro vinculado não encontrado');
  }
  if (body.role === 'guardian') {
    await assertCanGrantGuardianAccess(
      { guardians, patients },
      body.guardianId,
      body.guardianAuthorization === true,
    );
  }
}

/** Vínculo ausente vira `null` na conta. */
const linkIds = (body: CreateAccountBody) => ({
  professionalId: body.professionalId ?? null,
  patientId: body.patientId ?? null,
  partnerId: body.partnerId ?? null,
  guardianId: body.guardianId ?? null,
});

export async function GET(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  // Atendente/Profissional só enxergam patient/partner (#184).
  return handleRequest(() => listAccountsFor(guard.session));
}

export async function POST(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () => {
    const body = createSchema.parse(await request.json());
    // Antes de gravar a conta: `APP_URL` inválida em produção falha aqui, em
    // vez de deixar uma conta criada sem link e um e-mail duplicado no retry (#467).
    appUrlFromEnv();
    // A conta nasce sempre na empresa da sessão: o super_admin convida pela
    // plataforma (`/api/platform/clinics/[id]/admins`, ADR-007).
    const targetClinicId = writeClinicId(guard.session);
    const actor = {
      role: guard.session.role,
      clinicId: targetClinicId,
    };

    const services = await getRepositories(clinicScope(targetClinicId));
    const { userAccounts, auditEvents } = services;

    await assertLinkedRecords(services, body);

    const account = await new CreateAccount(userAccounts).execute(actor, {
      email: body.email,
      passwordHash: UNSET_PASSWORD_HASH,
      role: body.role,
      clinicId: targetClinicId,
      ...linkIds(body),
    });
    const { delivered, inviteUrl } = await sendInvite(services, account);
    const audit = {
      action: 'create' as const,
      resourceType: 'account',
      resourceId: account.id,
    };
    if (account.role === 'guardian') {
      // Conceder acesso a dado de saúde de terceiro: write-ahead, com a
      // atestação da equipe na trilha (ADR-027).
      await recordAuditNow(auditEvents, guard.session, {
        ...audit,
        detail:
          'acesso do responsável ao portal; autorização do paciente atestada pela equipe',
      });
    } else {
      recordAudit(auditEvents, guard.session, audit);
    }
    return { ...toUserAccountDto(account), delivered, inviteUrl };
  });
}
