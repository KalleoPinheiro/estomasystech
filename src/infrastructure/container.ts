import {
  type CalendarGateway,
  LazyCalendarGateway,
  NullCalendarGateway,
} from '@/application/ports/calendar-gateway';
import type { ClinicProvisioning } from '@/application/ports/clinic-provisioning';
import {
  type EmailGateway,
  LazyEmailGateway,
  NullEmailGateway,
} from '@/application/ports/email-gateway';
import type { ImageProcessor } from '@/application/ports/image-processor';
import type { JobRunRepository } from '@/application/ports/job-run-repository';
import type { PhotoStorage } from '@/application/ports/photo-storage';
import type { TransactionManager } from '@/application/ports/transaction-manager';
import type { AccessRequestRepository } from '@/domain/access-request/access-request-repository';
import type { AuditEventRepository } from '@/domain/audit/audit-event-repository';
import type { AuthTokenRepository } from '@/domain/auth/auth-token';
import type { MfaRepository } from '@/domain/auth/mfa';
import type { UserAccountRepository } from '@/domain/auth/user-account';
import type { ProducedSessionRepository } from '@/domain/billing/commission';
import type { CommissionPayoutRepository } from '@/domain/billing/commission-payout';
import type { InvoiceRepository } from '@/domain/billing/invoice-repository';
import type { SessionPackageRepository } from '@/domain/billing/package';
import type { ProcedureKitRepository } from '@/domain/catalog/procedure-kit';
import type { ProcedureRepository } from '@/domain/catalog/procedure-repository';
import {
  ChannelSecretUnreadableError,
  type ClinicChannelRepository,
} from '@/domain/clinic/clinic-channel';
import type { ClinicRepository } from '@/domain/clinic/clinic-repository';
import type {
  AnamnesisRepository,
  CarePlanDiagnosisRepository,
  CarePlanGoalRepository,
  CarePlanInterventionRepository,
  CarePlanOutcomeRepository,
  CarePlanRepository,
  ClinicalConditionRepository,
  ConditionAssessmentRepository,
  ConditionPhotoRepository,
  DressingRecordRepository,
  EvolutionNoteRepository,
  InterventionRecordRepository,
  LabExamRepository,
  NursingPrescriptionRepository,
  OutcomeEvaluationRepository,
  PrescriptionSignatureRepository,
} from '@/domain/clinical/clinical-repositories';
import type { ProfessionalPatientLinkRepository } from '@/domain/clinical/professional-patient-link';
import type { ConsentRecordRepository } from '@/domain/consent/consent-record';
import type { PartnerShareConsentRepository } from '@/domain/consent/partner-share-consent';
import type { FollowUpRepository } from '@/domain/followup/follow-up-repository';
import type { GuardianRepository } from '@/domain/guardian/guardian-repository';
import type {
  StockMovementRepository,
  SupplyBatchRepository,
  SupplyRepository,
} from '@/domain/inventory/inventory-repositories';
import type { ReminderLogRepository } from '@/domain/messaging/reminder-log';
import type { PartnerRepository } from '@/domain/partner/partner-repository';
import type { DataSubjectRequestRepository } from '@/domain/patient/data-subject-request';
import type { PatientRepository } from '@/domain/patient/patient-repository';
import type { ProfessionalRepository } from '@/domain/professional/professional-repository';
import type { RetentionRepository } from '@/domain/retention/retention-repository';
import type { AppointmentRepository } from '@/domain/scheduling/appointment-repository';
import type { ScheduleAvailabilityRepository } from '@/domain/scheduling/schedule-availability';
import type { ScheduleConfigRepository } from '@/domain/scheduling/schedule-config';
import type { WaitlistRepository } from '@/domain/scheduling/waitlist';
import type {
  ClinicNursingDiagnosisRepository,
  NursingDiagnosisRepository,
  NursingInterventionRepository,
  NursingOutcomeRepository,
  TaxonomyLinkageRepository,
} from '@/domain/taxonomy/taxonomy-repositories';
import { googleCalendarOAuthConfigFromEnv } from '@/lib/auth/google-calendar-oauth';
import type { TenantScope } from '@/lib/auth/tenant-scope';
import { type BlindIndex, blindIndexFromEnv } from '@/lib/blind-index';
import {
  type DataCipher,
  dataCipherFromEnv,
  type FieldCipher,
} from '@/lib/data-cipher';
import { logError } from '@/lib/log-error';
import {
  GoogleCalendarGateway,
  googleCalendarConfigFromEnv,
} from './calendar/google-calendar-gateway';
import {
  EMAIL_PROVIDER_GATEWAYS,
  platformEmailGateway,
} from './email/resend-email-gateway';
import { sharedEmailGateway } from './email/shared-email-channel';
import { SharpImageProcessor } from './images/sharp-image-processor';
import { scopeDbToClinic } from './persistence/drizzle/clinic-scoped-pool';
import type { AppDb } from './persistence/drizzle/db';
import { getDb, getSystemDb } from './persistence/drizzle/db';
import { DrizzleAccessRequestRepository } from './persistence/drizzle/drizzle-access-request-repository';
import { DrizzleAppointmentRepository } from './persistence/drizzle/drizzle-appointment-repository';
import { DrizzleAuditEventRepository } from './persistence/drizzle/drizzle-audit-event-repository';
import { DrizzleAuthTokenRepository } from './persistence/drizzle/drizzle-auth-token-repository';
import { DrizzleCarePlanGoalRepository } from './persistence/drizzle/drizzle-care-plan-goal-repository';
import {
  DrizzleCarePlanDiagnosisRepository,
  DrizzleCarePlanInterventionRepository,
  DrizzleCarePlanOutcomeRepository,
  DrizzleCarePlanRepository,
  DrizzleInterventionRecordRepository,
  DrizzleOutcomeEvaluationRepository,
} from './persistence/drizzle/drizzle-care-plan-repositories';
import { DrizzleClinicChannelRepository } from './persistence/drizzle/drizzle-clinic-channel-repository';
import { DrizzleClinicDiagnosisRepository } from './persistence/drizzle/drizzle-clinic-diagnosis-repository';
import { DrizzleClinicProvisioning } from './persistence/drizzle/drizzle-clinic-provisioning';
import { DrizzleClinicRepository } from './persistence/drizzle/drizzle-clinic-repository';
import {
  DrizzleAnamnesisRepository,
  DrizzleClinicalConditionRepository,
  DrizzleConditionAssessmentRepository,
  DrizzleConditionPhotoRepository,
  DrizzleConsentRecordRepository,
  DrizzleEvolutionNoteRepository,
} from './persistence/drizzle/drizzle-clinical-repositories';
import { DrizzleCommissionPayoutRepository } from './persistence/drizzle/drizzle-commission-payout-repository';
import { DrizzleDataSubjectRequestRepository } from './persistence/drizzle/drizzle-data-subject-request-repository';
import { DrizzleDressingRecordRepository } from './persistence/drizzle/drizzle-dressing-record-repository';
import {
  DrizzleProcedureKitRepository,
  DrizzleProcedureRepository,
  DrizzleScheduleConfigRepository,
  DrizzleUserAccountRepository,
} from './persistence/drizzle/drizzle-foundation-repositories';
import { DrizzleGoogleAccountRepository } from './persistence/drizzle/drizzle-google-account-repository';
import { DrizzleGuardianRepository } from './persistence/drizzle/drizzle-guardian-repository';
import {
  DrizzleFollowUpRepository,
  DrizzleStockMovementRepository,
  DrizzleSupplyBatchRepository,
  DrizzleSupplyRepository,
} from './persistence/drizzle/drizzle-inventory-repositories';
import { DrizzleInvoiceRepository } from './persistence/drizzle/drizzle-invoice-repository';
import { DrizzleJobRunRepository } from './persistence/drizzle/drizzle-job-run-repository';
import { DrizzleLabExamRepository } from './persistence/drizzle/drizzle-lab-exam-repository';
import { DrizzleMfaRepository } from './persistence/drizzle/drizzle-mfa-repository';
import { DrizzleNursingPrescriptionRepository } from './persistence/drizzle/drizzle-nursing-prescription-repository';
import { DrizzleSessionPackageRepository } from './persistence/drizzle/drizzle-package-repository';
import { DrizzlePartnerRepository } from './persistence/drizzle/drizzle-partner-repository';
import { DrizzlePartnerShareConsentRepository } from './persistence/drizzle/drizzle-partner-share-consent-repository';
import { DrizzlePatientRepository } from './persistence/drizzle/drizzle-patient-repository';
import { DrizzlePrescriptionSignatureRepository } from './persistence/drizzle/drizzle-prescription-signature-repository';
import { DrizzleProducedSessionRepository } from './persistence/drizzle/drizzle-produced-session-repository';
import { DrizzleProfessionalRepository } from './persistence/drizzle/drizzle-professional-repository';
import { DrizzleReminderLogRepository } from './persistence/drizzle/drizzle-reminder-log-repository';
import { DrizzleRetentionRepository } from './persistence/drizzle/drizzle-retention-repository';
import { DrizzleScheduleAvailabilityRepository } from './persistence/drizzle/drizzle-schedule-availability-repository';
import {
  DrizzleNursingDiagnosisRepository,
  DrizzleNursingInterventionRepository,
  DrizzleNursingOutcomeRepository,
  DrizzleTaxonomyLinkageRepository,
} from './persistence/drizzle/drizzle-taxonomy-repositories';
import { DrizzleTransactionManager } from './persistence/drizzle/drizzle-transaction-manager';
import { DrizzleWaitlistRepository } from './persistence/drizzle/drizzle-waitlist-repository';
import { LEGACY_CLINIC_ID } from './persistence/drizzle/legacy-clinic';
import { DrizzleProfessionalPatientLinkRepository } from './persistence/drizzle/professional-patient-link-repository';
import { LocalPhotoStorage } from './storage/local-photo-storage';
import {
  createS3Client,
  S3PhotoStorage,
  type S3Sender,
  s3PhotoStorageConfigFromEnv,
} from './storage/s3-photo-storage';
import {
  isVercelRuntime,
  UnavailablePhotoStorage,
  VERCEL_REQUIRES_S3_MESSAGE,
} from './storage/unavailable-photo-storage';

export interface Services {
  clinics: ClinicRepository;
  patients: PatientRepository;
  partners: PartnerRepository;
  guardians: GuardianRepository;
  professionals: ProfessionalRepository;
  procedures: ProcedureRepository;
  procedureKits: ProcedureKitRepository;
  sessionPackages: SessionPackageRepository;
  userAccounts: UserAccountRepository;
  authTokens: AuthTokenRepository;
  mfa: MfaRepository;
  scheduleConfig: ScheduleConfigRepository;
  scheduleAvailability: ScheduleAvailabilityRepository;
  waitlist: WaitlistRepository;
  googleAccounts: DrizzleGoogleAccountRepository;
  appointments: AppointmentRepository;
  invoices: InvoiceRepository;
  producedSessions: ProducedSessionRepository;
  commissionPayouts: CommissionPayoutRepository;
  anamneses: AnamnesisRepository;
  evolutions: EvolutionNoteRepository;
  dressingRecords: DressingRecordRepository;
  labExams: LabExamRepository;
  conditions: ClinicalConditionRepository;
  assessments: ConditionAssessmentRepository;
  conditionPhotos: ConditionPhotoRepository;
  consentRecords: ConsentRecordRepository;
  /** Pedidos de correção/eliminação do titular (#293). */
  dataSubjectRequests: DataSubjectRequestRepository;
  partnerShareConsents: PartnerShareConsentRepository;
  nursingDiagnoses: NursingDiagnosisRepository;
  /** Catálogo de diagnósticos da clínica (#954), no escopo da empresa. */
  clinicDiagnoses: ClinicNursingDiagnosisRepository;
  nursingOutcomes: NursingOutcomeRepository;
  nursingInterventions: NursingInterventionRepository;
  taxonomyLinkages: TaxonomyLinkageRepository;
  carePlans: CarePlanRepository;
  carePlanGoals: CarePlanGoalRepository;
  carePlanDiagnoses: CarePlanDiagnosisRepository;
  carePlanOutcomes: CarePlanOutcomeRepository;
  carePlanInterventions: CarePlanInterventionRepository;
  nursingPrescriptions: NursingPrescriptionRepository;
  prescriptionSignatures: PrescriptionSignatureRepository;
  outcomeEvaluations: OutcomeEvaluationRepository;
  interventionRecords: InterventionRecordRepository;
  photoStorage: PhotoStorage;
  imageProcessor: ImageProcessor;
  supplies: SupplyRepository;
  stockMovements: StockMovementRepository;
  supplyBatches: SupplyBatchRepository;
  followUps: FollowUpRepository;
  professionalPatientLinks: ProfessionalPatientLinkRepository;
  auditEvents: AuditEventRepository;
  reminderLog: ReminderLogRepository;
  /** Anonimização por prazo (#294); em escopo de sistema, só a plataforma. */
  retention: RetentionRepository;
  /** Última execução dos jobs agendados (#212); de plataforma, sem empresa. */
  jobRuns: JobRunRepository;
  /** Pedidos de acesso (DEV-274); de plataforma, só no escopo de sistema. */
  accessRequests: AccessRequestRepository;
  calendar: CalendarGateway;
  /** Canal da clínica do escopo (ADR-011); lança no escopo de sistema. */
  clinicChannels: ClinicChannelRepository;
  /** E-mail do escopo: canal da clínica, ou o da plataforma sem clínica. */
  email: EmailGateway;
  transactions: TransactionManager;
  /** Criação de clínica + primeiro admin numa transação (B4). */
  clinicProvisioning: ClinicProvisioning;
}

const globalForServices = globalThis as unknown as {
  // hazard: chave por clínica (não uma entrada única) — cache global sem essa
  // chave reaproveitava a credencial OAuth de uma empresa em outra (issue #74).
  estomasystechCalendar?: Map<
    string,
    { key: string; gateway: CalendarGateway }
  >;
  estomasystechS3?: S3Sender;
  estomasystechCipher?: { key: string; cipher: DataCipher };
  estomasystechBlindIndex?: { key: string; index: BlindIndex };
};

/**
 * Chaveiro do dado clínico (#195, ADR-006), um por processo. Refeito só se o
 * ambiente mudar (testes trocam as variáveis entre casos).
 */
export function currentDataCipher(): DataCipher {
  const env = process.env;
  const key = [
    env.NODE_ENV,
    env.DATA_ENCRYPTION_KEY,
    env.DATA_ENCRYPTION_KEY_PREVIOUS,
    env.AUTH_SECRET,
  ].join('\u0000');
  if (globalForServices.estomasystechCipher?.key !== key) {
    globalForServices.estomasystechCipher = {
      key,
      cipher: dataCipherFromEnv(),
    };
  }
  return globalForServices.estomasystechCipher.cipher;
}

/** Índice cego da PII (ADR-096), um por processo; refeito só se o ambiente mudar. */
export function currentBlindIndex(): BlindIndex {
  const env = process.env;
  const key = [
    env.NODE_ENV,
    env.BLIND_INDEX_PEPPER,
    env.BLIND_INDEX_PEPPER_PREVIOUS,
    env.AUTH_SECRET,
  ].join('\u0000');
  if (globalForServices.estomasystechBlindIndex?.key !== key) {
    globalForServices.estomasystechBlindIndex = {
      key,
      index: blindIndexFromEnv(),
    };
  }
  return globalForServices.estomasystechBlindIndex.index;
}

/** Contas de acesso: e-mail de login cifrado, com índice cego (ADR-111). */
const accountRepository = (
  db: AppDb,
  clinicId: string | null,
  cipher: FieldCipher,
) => new DrizzleUserAccountRepository(db, clinicId, cipher, currentBlindIndex);

async function oauthCalendarGateway(
  db: AppDb,
  clinicId: string | null,
): Promise<{ key: string; gateway: CalendarGateway } | null> {
  const oauthConfig = googleCalendarOAuthConfigFromEnv();
  if (!oauthConfig) {
    return null;
  }
  const account = await new DrizzleGoogleAccountRepository(
    db,
    clinicId,
  ).findMostRecent();
  if (!account) {
    return null;
  }
  try {
    // Chave de dados (#195); token gravado antes dela é lido pelo legado.
    const refreshToken = currentDataCipher().decrypt(
      account.encryptedRefreshToken,
    );
    return {
      key: `oauth:${account.email}:${account.connectedAt.getTime()}`,
      gateway: GoogleCalendarGateway.withOAuth({
        clientId: oauthConfig.clientId,
        clientSecret: oauthConfig.clientSecret,
        refreshToken,
        calendarId: process.env.GOOGLE_CALENDAR_ID || 'primary',
      }),
    };
  } catch (error) {
    logError('Google Calendar: falha ao decifrar credencial OAuth', error);
    return null;
  }
}

/**
 * Prioridade: conta Google logada (OAuth) → service account → desativado.
 * Cache por clínica (Map) para reaproveitar o access token do googleapis sem
 * vazar a credencial de uma empresa para outra (issue #74).
 */
async function buildCalendarGateway(
  db: AppDb,
  clinicId: string | null,
): Promise<CalendarGateway> {
  const oauth = await oauthCalendarGateway(db, clinicId);
  const serviceConfig = oauth ? null : googleCalendarConfigFromEnv();
  const next = oauth ?? {
    key: serviceConfig ? 'service-account' : 'null',
    gateway: serviceConfig
      ? GoogleCalendarGateway.withServiceAccount(serviceConfig)
      : new NullCalendarGateway(),
  };

  globalForServices.estomasystechCalendar ??= new Map();
  const cache = globalForServices.estomasystechCalendar;
  const cacheKey = clinicId ?? 'system';
  const cached = cache.get(cacheKey);
  if (cached?.key === next.key) {
    return cached.gateway;
  }
  cache.set(cacheKey, next);
  return next.gateway;
}

/**
 * Sem integração configurada no ambiente, o gateway é o nulo — sem tocar o
 * banco. Com integração, a credencial OAuth só é lida no primeiro uso: antes,
 * todo request (inclusive os que nunca usam a agenda) consultava
 * `google_accounts` ao montar os serviços.
 */
function calendarGatewayFor(
  db: AppDb,
  clinicId: string | null,
): CalendarGateway {
  if (!googleCalendarOAuthConfigFromEnv() && !googleCalendarConfigFromEnv()) {
    return new NullCalendarGateway();
  }
  return new LazyCalendarGateway(() => buildCalendarGateway(db, clinicId));
}

/**
 * Canal de e-mail da clínica, lido do banco no primeiro uso (ADR-011). Sem
 * canal, vale o compartilhado, desligado por padrão (ADR-125). Canal próprio
 * com a chave que não decifra desativa o envio: nunca troca de conta sozinho. Sem cache entre requests: cada escopo resolve a
 * própria credencial (a reincidência da issue #74 fica impossível).
 */
async function clinicEmailGateway(
  channels: ClinicChannelRepository,
  clinics: ClinicRepository,
  clinicId: string,
): Promise<EmailGateway> {
  let channel: Awaited<ReturnType<ClinicChannelRepository['find']>>;
  try {
    channel = await channels.find('email');
  } catch (error) {
    if (!(error instanceof ChannelSecretUnreadableError)) {
      throw error;
    }
    // A mensagem do erro só leva a clínica: nem a chave nem o texto cifrado.
    logError(`E-mail da clínica ${clinicId}: canal desativado`, error);
    return new NullEmailGateway();
  }
  if (!channel) {
    return sharedEmailGateway(clinicId, () => clinics.findById(clinicId));
  }
  return EMAIL_PROVIDER_GATEWAYS[channel.provider]({
    apiKey: channel.apiKey,
    from: channel.sender,
  });
}

function emailGatewayFor(
  channels: ClinicChannelRepository,
  clinics: ClinicRepository,
  clinicId: string | null,
): EmailGateway {
  if (clinicId === null) {
    return platformEmailGateway();
  }
  return new LazyEmailGateway(() =>
    clinicEmailGateway(channels, clinics, clinicId),
  );
}

/**
 * `PHOTO_STORAGE=s3` → bucket S3-compatível, compartilhado entre réplicas;
 * senão, disco local (volume Docker). Um `S3Client` por processo. Na Vercel,
 * sem bucket, nenhum disco serve: a foto sumiria com a instância (#206).
 */
export function buildPhotoStorage(clinicId: string): PhotoStorage {
  const config = s3PhotoStorageConfigFromEnv();
  if (!config && isVercelRuntime()) {
    return new UnavailablePhotoStorage(VERCEL_REQUIRES_S3_MESSAGE);
  }
  if (!config) {
    return new LocalPhotoStorage(undefined, clinicId);
  }
  globalForServices.estomasystechS3 ??= createS3Client(config);
  return new S3PhotoStorage(
    globalForServices.estomasystechS3,
    config.bucket,
    clinicId,
    config.serverSideEncryption,
  );
}

/** Catálogos de enfermagem: os globais (sem empresa) e o da clínica (#954), no escopo dela. */
function taxonomyRepositories(db: AppDb, clinicId: string | null) {
  return {
    nursingDiagnoses: new DrizzleNursingDiagnosisRepository(db),
    clinicDiagnoses: new DrizzleClinicDiagnosisRepository(db, clinicId),
    nursingOutcomes: new DrizzleNursingOutcomeRepository(db),
    nursingInterventions: new DrizzleNursingInterventionRepository(db),
    taxonomyLinkages: new DrizzleTaxonomyLinkageRepository(db),
  };
}

/** Plano de cuidados (SAE) e o receituário emitido dele. */
function carePlanRepositories(
  db: AppDb,
  clinicId: string | null,
  cipher: FieldCipher,
) {
  return {
    carePlans: new DrizzleCarePlanRepository(db, clinicId),
    carePlanGoals: new DrizzleCarePlanGoalRepository(db, clinicId, cipher),
    carePlanDiagnoses: new DrizzleCarePlanDiagnosisRepository(
      db,
      clinicId,
      cipher,
    ),
    carePlanOutcomes: new DrizzleCarePlanOutcomeRepository(db, clinicId),
    carePlanInterventions: new DrizzleCarePlanInterventionRepository(
      db,
      clinicId,
    ),
    nursingPrescriptions: new DrizzleNursingPrescriptionRepository(
      db,
      clinicId,
      cipher,
    ),
    prescriptionSignatures: new DrizzlePrescriptionSignatureRepository(
      db,
      clinicId,
      cipher,
    ),
    outcomeEvaluations: new DrizzleOutcomeEvaluationRepository(
      db,
      clinicId,
      cipher,
    ),
    interventionRecords: new DrizzleInterventionRecordRepository(
      db,
      clinicId,
      cipher,
    ),
  };
}

/**
 * O escopo vem só das fábricas de `@/lib/auth/tenant-scope` (sessionScope,
 * writeScope, clinicScope, systemScope) — objeto literal não compila.
 */
export async function getRepositories(tenant: TenantScope): Promise<Services> {
  // RLS etapa 2 (ADR-110): escopo de sistema usa o pool BYPASSRLS; escopo de empresa usa o pool da
  // aplicação, com `app.clinic_id` gravado em toda consulta (`db`) e em toda transação (`rawDb`).
  const rawDb = tenant.clinicId === null ? await getSystemDb() : await getDb();
  const db = await scopeDbToClinic(rawDb, tenant.clinicId);
  // Sem chave de dados (produção) ou sem AUTH_SECRET (dev), lança aqui:
  // repositório clínico nunca grava em claro.
  const cipher = currentDataCipher();
  const clinicChannels = new DrizzleClinicChannelRepository(
    db,
    tenant.clinicId,
    cipher,
  );
  const clinics = new DrizzleClinicRepository(db, cipher, currentBlindIndex);
  return {
    clinics,
    patients: new DrizzlePatientRepository(
      db,
      tenant.clinicId,
      cipher,
      currentBlindIndex,
    ),
    partners: new DrizzlePartnerRepository(db, tenant.clinicId),
    guardians: new DrizzleGuardianRepository(
      db,
      tenant.clinicId,
      cipher,
      currentBlindIndex,
    ),
    professionals: new DrizzleProfessionalRepository(db, tenant.clinicId),
    procedures: new DrizzleProcedureRepository(db, tenant.clinicId),
    procedureKits: new DrizzleProcedureKitRepository(db),
    sessionPackages: new DrizzleSessionPackageRepository(db, tenant.clinicId),
    userAccounts: accountRepository(db, tenant.clinicId, cipher),
    authTokens: new DrizzleAuthTokenRepository(db),
    mfa: new DrizzleMfaRepository(db, cipher),
    scheduleConfig: new DrizzleScheduleConfigRepository(db, tenant.clinicId),
    scheduleAvailability: new DrizzleScheduleAvailabilityRepository(
      db,
      tenant.clinicId,
    ),
    waitlist: new DrizzleWaitlistRepository(db, tenant.clinicId, cipher),
    googleAccounts: new DrizzleGoogleAccountRepository(db, tenant.clinicId),
    appointments: new DrizzleAppointmentRepository(db, tenant.clinicId, cipher),
    invoices: new DrizzleInvoiceRepository(db, tenant.clinicId, cipher),
    producedSessions: new DrizzleProducedSessionRepository(db, tenant.clinicId),
    commissionPayouts: new DrizzleCommissionPayoutRepository(
      db,
      tenant.clinicId,
    ),
    anamneses: new DrizzleAnamnesisRepository(db, tenant.clinicId, cipher),
    evolutions: new DrizzleEvolutionNoteRepository(db, tenant.clinicId, cipher),
    dressingRecords: new DrizzleDressingRecordRepository(
      db,
      tenant.clinicId,
      cipher,
    ),
    labExams: new DrizzleLabExamRepository(db, tenant.clinicId, cipher),
    conditions: new DrizzleClinicalConditionRepository(
      db,
      tenant.clinicId,
      cipher,
    ),
    assessments: new DrizzleConditionAssessmentRepository(
      db,
      tenant.clinicId,
      cipher,
    ),
    conditionPhotos: new DrizzleConditionPhotoRepository(
      db,
      tenant.clinicId,
      cipher,
    ),
    consentRecords: new DrizzleConsentRecordRepository(db, tenant.clinicId),
    dataSubjectRequests: new DrizzleDataSubjectRequestRepository(
      db,
      tenant.clinicId,
      cipher,
    ),
    partnerShareConsents: new DrizzlePartnerShareConsentRepository(
      db,
      tenant.clinicId,
    ),
    ...taxonomyRepositories(db, tenant.clinicId),
    ...carePlanRepositories(db, tenant.clinicId, cipher),
    photoStorage: buildPhotoStorage(tenant.clinicId ?? LEGACY_CLINIC_ID),
    imageProcessor: new SharpImageProcessor(),
    supplies: new DrizzleSupplyRepository(db, tenant.clinicId),
    stockMovements: new DrizzleStockMovementRepository(db, tenant.clinicId),
    supplyBatches: new DrizzleSupplyBatchRepository(db, tenant.clinicId),
    followUps: new DrizzleFollowUpRepository(db, tenant.clinicId),
    professionalPatientLinks: new DrizzleProfessionalPatientLinkRepository(
      db,
      tenant.clinicId,
    ),
    auditEvents: new DrizzleAuditEventRepository(db, tenant.clinicId),
    reminderLog: new DrizzleReminderLogRepository(db, tenant.clinicId),
    retention: new DrizzleRetentionRepository(db, tenant.clinicId, cipher),
    jobRuns: new DrizzleJobRunRepository(db),
    accessRequests: new DrizzleAccessRequestRepository(
      db,
      currentDataCipher,
      currentBlindIndex,
    ),
    calendar: calendarGatewayFor(db, tenant.clinicId),
    clinicChannels,
    email: emailGatewayFor(clinicChannels, clinics, tenant.clinicId),
    transactions: new DrizzleTransactionManager(
      rawDb,
      tenant.clinicId,
      cipher,
      currentBlindIndex,
    ),
    clinicProvisioning: new DrizzleClinicProvisioning(db),
  };
}
