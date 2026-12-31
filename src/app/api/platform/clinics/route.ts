import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { IssueAuthToken } from '@/application/auth/auth-token-flow';
import { appUrlFromEnv } from '@/application/auth/send-invite';
import { CreateClinic } from '@/application/platform/create-clinic';
import { getRepositories } from '@/infrastructure/container';
import { handleRequest } from '@/lib/api-response';
import { recordAuditNow } from '@/lib/audit';
import { requireStaffSession } from '@/lib/auth/require-session';
import { clinicScope, systemScope } from '@/lib/auth/tenant-scope';
import { toPlatformClinicDto, toUserAccountDto } from '@/lib/dto';
import { listPlatformClinics } from '@/lib/server/data/platform';
import { createdAudit } from '@/lib/server/team-audit';

const createSchema = z.object({
  name: z.string().max(200),
  // Tipo de cliente (#977): ausente vale clínica (CNPJ); `individual` usa só o CPF.
  kind: z.enum(['company', 'individual']).optional(),
  cnpj: z.string().max(30).nullish(),
  cpf: z.string().max(20).nullish(),
  contactPhone: z.string().max(50),
  contactEmail: z.string().max(200),
  adminEmail: z.string().min(3).max(200),
  professionalName: z.string().max(200).nullish(),
  professionalRegistry: z.string().max(60).nullish(),
});

/**
 * Clínicas da plataforma (B4, #214). O catálogo de clínicas não tem empresa
 * (sessão do super_admin, #558); o estado do admin e o status do canal de
 * e-mail (C4, #267) de cada uma são lidos no escopo dela.
 */
export async function GET(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(() => listPlatformClinics(guard.session));
}

/**
 * Cria a clínica, o primeiro `company_admin` e os eventos de auditoria da
 * criação numa única transação (#243) — falha na auditoria desfaz tudo junto,
 * inclusive o cadastro profissional da autônoma (DEV-255) — e só então emite o convite do admin. A clínica nova ainda não
 * tem canal de e-mail (ADR-011), então o convite nunca é enviado: o link volta
 * na resposta para o super admin repassar à mão (C2, #265).
 */
export async function POST(request: NextRequest) {
  const guard = requireStaffSession(request);
  if (!guard.ok) return guard.response;

  return handleRequest(async () => {
    const body = createSchema.parse(await request.json());
    const { clinics, clinicProvisioning } = await getRepositories(
      systemScope(),
    );
    const { clinic, admin } = await new CreateClinic(
      clinics,
      clinicProvisioning,
    ).execute(
      { ...body, createdBy: guard.session.subject },
      async (auditEvents, created) => {
        await recordAuditNow(auditEvents, guard.session, {
          action: 'create',
          resourceType: 'clinic',
          resourceId: created.clinic.id,
          clinicId: created.clinic.id,
        });
        await recordAuditNow(auditEvents, guard.session, {
          action: 'create',
          resourceType: 'account',
          resourceId: created.admin.id,
          clinicId: created.clinic.id,
        });
        if (created.professional) {
          await recordAuditNow(auditEvents, guard.session, {
            ...createdAudit('professional', created.professional.id),
            clinicId: created.clinic.id,
          });
        }
      },
    );

    const { authTokens, email } = await getRepositories(clinicScope(clinic.id));
    const inviteUrl = await new IssueAuthToken(authTokens, email).issue({
      account: admin,
      purpose: 'invite',
      appUrl: appUrlFromEnv(),
    });
    return {
      clinic: toPlatformClinicDto(clinic),
      admin: {
        ...toUserAccountDto(admin),
        role: admin.role,
        clinicId: admin.clinicId,
        delivered: false,
        inviteUrl,
      },
    };
  });
}
