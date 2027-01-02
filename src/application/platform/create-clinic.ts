import { CreateAccount } from '@/application/auth/create-account';
import type {
  ClinicProvisioning,
  ClinicProvisioningScope,
} from '@/application/ports/clinic-provisioning';
import type { AuditEventRepository } from '@/domain/audit/audit-event-repository';
import type { UserAccount } from '@/domain/auth/user-account';
import { Clinic, type ClinicProps } from '@/domain/clinic/clinic';
import type { ClinicRepository } from '@/domain/clinic/clinic-repository';
import { Professional } from '@/domain/professional/professional';
import type { ProfessionalRepository } from '@/domain/professional/professional-repository';
import { UNSET_PASSWORD_HASH } from '@/lib/auth/password';
import { assertCnpjAvailable, rethrowCnpjViolation } from './clinic-cnpj';
import { PLATFORM_ACTOR } from './platform-actor';

export interface CreateClinicInput extends ClinicProps {
  /** E-mail do primeiro `company_admin`, convidado junto com a clínica. */
  adminEmail: string;
}

export interface CreatedClinic {
  clinic: Clinic;
  admin: UserAccount;
  /** Cadastro profissional da autônoma, já ligado a `admin`; `null` na clínica. */
  professional: Professional | null;
}

/**
 * Grava a auditoria da criação (#243): roda dentro da mesma transação que
 * cria a clínica e o admin, contra o repositório escopado ao `tx`. Falha aqui
 * desfaz clínica e admin junto (rollback) — antes rodava depois do commit,
 * fire-and-forget, e podia deixar a ação mais crítica do super_admin sem
 * trilha. `repos` é a própria transação: quem cria a partir de um pedido de
 * acesso o decide aqui.
 */
export type RecordClinicCreationAudit = (
  auditEvents: AuditEventRepository,
  created: CreatedClinic,
  repos: ClinicProvisioningScope,
) => Promise<void>;

/**
 * A autônoma é a própria responsável técnica (ACE-RN-74), então quem entra pela
 * conta é quem atende: o cadastro profissional nasce do nome e do registro já
 * informados (DEV-255). Na clínica com CNPJ o responsável técnico pode ser outra
 * pessoa que não o admin; ligar os dois sem perguntar forjaria a autoria.
 */
async function registerOwnProfessional(
  professionals: ProfessionalRepository,
  clinic: Clinic,
): Promise<Professional | null> {
  if (clinic.kind !== 'individual') return null;
  const professional = Professional.create({
    fullName: clinic.name,
    registry: clinic.professionalRegistry,
  });
  await professionals.save(professional);
  return professional;
}

/**
 * Cadastro de clínica pela plataforma (B4, #214; design "Dados obrigatórios na
 * criação"): a clínica nasce com nome, CNPJ e contato, o primeiro
 * `company_admin` nasce sem senha usável e a auditoria da criação — na mesma
 * transação (#243). O convite por e-mail fica com quem chama, depois do
 * commit: falha de envio não desfaz a clínica, mas a clínica só existe se a
 * auditoria também gravou. A autônoma nasce também com o cadastro profissional
 * dela, ligado à conta (DEV-255).
 */
export class CreateClinic {
  constructor(
    private readonly clinics: ClinicRepository,
    private readonly provisioning: ClinicProvisioning,
  ) {}

  async execute(
    input: CreateClinicInput,
    recordAudit: RecordClinicCreationAudit,
  ): Promise<CreatedClinic> {
    const { adminEmail, ...registration } = input;
    const clinic = Clinic.create(registration);
    await assertCnpjAvailable(this.clinics, clinic);

    return this.provisioning
      .run(clinic.id, async (repos) => {
        await repos.clinics.create(clinic);
        const professional = await registerOwnProfessional(
          repos.professionals,
          clinic,
        );
        const admin = await new CreateAccount(repos.userAccounts).execute(
          PLATFORM_ACTOR,
          {
            email: adminEmail,
            passwordHash: UNSET_PASSWORD_HASH,
            role: 'company_admin',
            clinicId: clinic.id,
            professionalId: professional?.id ?? null,
          },
        );
        const created = { clinic, admin, professional };
        await recordAudit(repos.auditEvents, created, repos);
        return created;
      })
      .catch(rethrowCnpjViolation);
  }
}
