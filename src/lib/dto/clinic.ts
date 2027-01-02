import type { AdminStatus } from '@/application/platform/clinic-overview';
import type { UserAccount } from '@/domain/auth/user-account';
import type {
  Clinic,
  ClinicStatus,
  ClinicSuspensionReason,
} from '@/domain/clinic/clinic';
import type {
  ChannelTestStatus,
  ClinicChannel,
  ClinicChannelStatus,
  EmailProvider,
} from '@/domain/clinic/clinic-channel';
import { maskCpf } from '@/domain/shared/cpf';
import { UNSET_PASSWORD_HASH } from '@/lib/auth/password';
import { clinicLogoUrl } from './identity';

/** Dados cadastrais da clínica — cabeçalho/rodapé de documentos emitidos (#61/#62). */
export interface ClinicInfoDto {
  name: string;
  cnpj: string | null;
  address: string | null;
  city: string | null;
  professionalName: string | null;
  professionalRegistry: string | null;
  /**
   * Só na profissional autônoma (#977): o tipo e o CPF dela (11 dígitos), que
   * entram no cabeçalho e no recibo no lugar do CNPJ. Ausentes na clínica.
   */
  kind?: 'individual';
  cpf?: string | null;
  /** Logo no cabeçalho dos documentos (#430); ausente quando a clínica não enviou. */
  logoUrl?: string;
  /** Timbre dos documentos (#965): ausentes quando a clínica não escolheu. */
  letterheadColor?: string;
  letterheadFooter?: string;
}

export const toClinicInfoDto = (clinic: Clinic): ClinicInfoDto => ({
  name: clinic.name,
  cnpj: clinic.cnpj,
  address: clinic.address,
  city: clinic.city,
  professionalName: clinic.professionalName,
  professionalRegistry: clinic.professionalRegistry,
  ...(clinic.isIndividual
    ? { kind: 'individual' as const, cpf: clinic.cpf }
    : {}),
  ...(clinic.logoKey
    ? { logoUrl: clinicLogoUrl(clinic.logoKey) as string }
    : {}),
  ...(clinic.letterhead.color
    ? { letterheadColor: clinic.letterhead.color }
    : {}),
  ...(clinic.letterhead.footer
    ? { letterheadFooter: clinic.letterhead.footer }
    : {}),
});

/**
 * Cadastro completo da clínica, com o contato com a plataforma (B4): o que a
 * tela de Configurações e a plataforma editam. Documentos não usam o contato.
 */
export interface ClinicRegistrationDto extends ClinicInfoDto {
  contactPhone: string | null;
  contactEmail: string | null;
  /** CNPJ antigo marcado para correção (#355); ISO ou `null`. */
  cnpjReviewSince: string | null;
  /** Encarregado pelos dados (#216): nulos valem o contato da clínica nos termos. */
  dpoName: string | null;
  dpoContact: string | null;
}

export const toClinicRegistrationDto = (
  clinic: Clinic,
): ClinicRegistrationDto => ({
  ...toClinicInfoDto(clinic),
  contactPhone: clinic.contactPhone,
  contactEmail: clinic.contactEmail,
  cnpjReviewSince: clinic.cnpjReviewSince?.toISOString() ?? null,
  dpoName: clinic.dpoName,
  dpoContact: clinic.dpoContact,
});

/**
 * Status do canal de e-mail visto pela plataforma (C4, #267): sem remetente,
 * sem último erro e sem chave — só se há canal e como foi o último teste.
 */
export interface PlatformEmailChannelDto {
  configured: boolean;
  provider: EmailProvider | null;
  lastStatus: ChannelTestStatus | null;
  lastStatusAt: string | null;
  /** Sem canal próprio, mas envia pelo compartilhado (ADR-125). */
  shared?: true;
}

export const toPlatformEmailChannelDto = (
  status: ClinicChannelStatus | null,
  shared = false,
): PlatformEmailChannelDto => ({
  configured: status !== null,
  provider: status?.provider ?? null,
  lastStatus: status?.lastStatus ?? null,
  lastStatusAt: status?.lastStatusAt?.toISOString() ?? null,
  ...(status === null && shared ? { shared: true as const } : {}),
});

/** Clínica vista pela plataforma (B4): cadastro, se ele está completo e o estado (B5). */
export interface PlatformClinicDto extends ClinicRegistrationDto {
  id: string;
  registrationComplete: boolean;
  status: ClinicStatus;
  statusChangedAt: string | null;
  statusChangedBy: string | null;
  /** Motivo da suspensão vigente (#251): só a plataforma lê este DTO. */
  statusReason: ClinicSuspensionReason | null;
  statusReasonNote: string | null;
  createdAt: string;
}

export const toPlatformClinicDto = (clinic: Clinic): PlatformClinicDto => ({
  id: clinic.id,
  ...toClinicRegistrationDto(clinic),
  registrationComplete: clinic.isRegistrationComplete(),
  status: clinic.status,
  statusChangedAt: clinic.statusChangedAt?.toISOString() ?? null,
  statusChangedBy: clinic.statusChangedBy,
  statusReason: clinic.statusReason,
  statusReasonNote: clinic.statusReasonNote,
  createdAt: clinic.createdAt.toISOString(),
});

/** Detalhe da clínica na plataforma, com o status do canal de e-mail (C4). */
export interface PlatformClinicDetailDto extends PlatformClinicDto {
  emailChannel: PlatformEmailChannelDto;
}

export const toPlatformClinicDetailDto = (
  clinic: Clinic,
  emailStatus: ClinicChannelStatus | null,
  sharedEmail = false,
): PlatformClinicDetailDto => ({
  ...toPlatformClinicDto(clinic),
  emailChannel: toPlatformEmailChannelDto(
    emailStatus,
    sharedEmail && !clinic.isSuspended,
  ),
});

/** Linha da lista de clínicas da plataforma. */
export interface PlatformClinicSummaryDto {
  id: string;
  name: string;
  cnpj: string | null;
  /** Autônoma (#977): o CPF só sai mascarado na lista (`***.***.789-**`). */
  kind?: 'individual';
  cpfMasked?: string | null;
  registrationComplete: boolean;
  status: ClinicStatus;
  adminStatus: AdminStatus;
  emailChannel: PlatformEmailChannelDto;
  createdAt: string;
}

export const toPlatformClinicSummaryDto = (
  clinic: Clinic,
  adminStatus: AdminStatus,
  emailStatus: ClinicChannelStatus | null,
  sharedEmail = false,
): PlatformClinicSummaryDto => ({
  id: clinic.id,
  name: clinic.name,
  cnpj: clinic.cnpj,
  ...(clinic.isIndividual
    ? {
        kind: 'individual' as const,
        cpfMasked: clinic.cpf ? maskCpf(clinic.cpf) : null,
      }
    : {}),
  registrationComplete: clinic.isRegistrationComplete(),
  status: clinic.status,
  adminStatus,
  emailChannel: toPlatformEmailChannelDto(
    emailStatus,
    sharedEmail && !clinic.isSuspended,
  ),
  createdAt: clinic.createdAt.toISOString(),
});

/** Admin de Empresa visto pela plataforma — nada além do que ela gere. */
export interface ClinicAdminDto {
  id: string;
  email: string;
  active: boolean;
  passwordSet: boolean;
}

export const toClinicAdminDto = (account: UserAccount): ClinicAdminDto => ({
  id: account.id,
  email: account.email,
  active: account.isActive,
  passwordSet: account.passwordHash !== UNSET_PASSWORD_HASH,
});

/**
 * Canal de e-mail da clínica na tela de Configurações (C3, #266). A chave
 * nunca sai: só os 4 últimos caracteres, para o admin reconhecer qual gravou.
 */
export interface EmailChannelDto {
  provider: EmailProvider;
  sender: string;
  secretLast4: string;
  lastStatus: ChannelTestStatus | null;
  lastStatusAt: string | null;
  lastError: string | null;
}

export const toEmailChannelDto = (channel: ClinicChannel): EmailChannelDto => ({
  provider: channel.provider,
  sender: channel.sender,
  secretLast4: channel.secretLast4,
  lastStatus: channel.lastStatus,
  lastStatusAt: channel.lastStatusAt?.toISOString() ?? null,
  lastError: channel.lastError,
});
