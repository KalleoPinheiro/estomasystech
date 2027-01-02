import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const clinics = pgTable(
  'clinics',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    createdBy: text('created_by').notNull(),
    // Dados cadastrais (issue #61) — usados no cabeçalho/rodapé de documentos
    // clínicos emitidos (issue #62). Nullable: nem toda instalação os preencheu ainda.
    cnpj: text('cnpj'),
    // Tipo de cliente (#977): `company` (clínica, CNPJ) ou `individual`
    // (profissional autônoma, só CPF). Fixo depois da criação.
    kind: text('kind').notNull().default('company'),
    // CPF da autônoma (#977, ADR-096): cifrado com a `DATA_ENCRYPTION_KEY` e com
    // índice cego `provider-cpf` de escopo fixo, para a unicidade entre clientes.
    cpf: text('cpf'),
    cpfHash: text('cpf_hash'),
    // CNPJ gravado antes da conferência do dígito verificador (#248) e marcado
    // para correção (#355). Nulo = sem pendência; salvar um CNPJ válido limpa.
    cnpjReviewSince: timestamp('cnpj_review_since', {
      withTimezone: true,
      mode: 'date',
    }),
    address: text('address'),
    city: text('city'),
    professionalName: text('professional_name'),
    professionalRegistry: text('professional_registry'),
    // Contato da clínica com a plataforma (B4, #214). Nullable: a `legacy-clinic`
    // nasceu sem ele e aparece como "cadastro incompleto".
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    // Estado da clínica (B5, #214): `suspended` nega o login de toda conta dela
    // e pausa os lembretes; nenhum dado é apagado.
    status: text('status').notNull().default('active'),
    statusChangedAt: timestamp('status_changed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    statusChangedBy: text('status_changed_by'),
    // Motivo da suspensão vigente (#251): só a plataforma lê. Nulo na clínica
    // ativa e nas suspensas antes da #251; a reativação limpa os dois.
    statusReason: text('status_reason'),
    statusReasonNote: text('status_reason_note'),
    // Encarregado pelos dados (#216, ADR-030): nulos valem o contato da clínica.
    dpoName: text('dpo_name'),
    dpoContact: text('dpo_contact'),
    // Logo da clínica (#427): chave no mesmo armazenamento das fotos clínicas.
    logoKey: text('logo_key'),
    // Tema da clínica (#426): modo padrão e cor de acento, lista fechada.
    // Timbre dos documentos (#965): cor #rrggbb e rodapé; null = sem timbre.
    letterheadColor: text('letterhead_color'),
    letterheadFooter: text('letterhead_footer'),
    themeMode: text('theme_mode').notNull().default('system'),
    themeAccent: text('theme_accent').notNull().default('violet'),
  },
  (table) => [
    check(
      'clinics_theme_mode_check',
      sql`${table.themeMode} IN ('light', 'dark', 'system')`,
    ),
    check(
      'clinics_theme_accent_check',
      sql`${table.themeAccent} IN ('cyan', 'violet', 'mint', 'amber')`,
    ),
    check(
      'clinics_status_check',
      sql`${table.status} IN ('active', 'suspended')`,
    ),
    check(
      'clinics_status_reason_check',
      sql`${table.statusReason} IS NULL OR ${table.statusReason} IN ('non_payment', 'clinic_request', 'security_incident', 'other')`,
    ),
    // CNPJ repetido entre clínicas é recusado (design, Open 1); filiais têm CNPJ
    // próprio. Gravado na forma canônica (`normalizeCnpj`).
    uniqueIndex('uq_clinics_cnpj')
      .on(table.cnpj)
      .where(sql`${table.cnpj} IS NOT NULL`),
    check(
      'clinics_kind_check',
      sql`${table.kind} IN ('company', 'individual')`,
    ),
    // Um CPF, um cadastro de autônoma (#977), pelo índice cego: o CPF em claro não existe no banco.
    uniqueIndex('uq_clinics_cpf_hash')
      .on(table.cpfHash)
      .where(sql`${table.cpfHash} IS NOT NULL`),
  ],
);

export const partners = pgTable(
  'partners',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    crm: text('crm'),
    specialty: text('specialty'),
    active: boolean('active').notNull().default(true),
    // Mês AAAA-MM do último relatório enviado (RM-15). Nulo = nenhum.
    monthlyReportMonth: text('monthly_report_month'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_partners_clinic').on(table.clinicId),
    // E-mail único por empresa, não globalmente (#211, como MT-06).
    uniqueIndex('uq_partners_clinic_email').on(table.clinicId, table.email),
  ],
);

export const professionals = pgTable(
  'professionals',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    fullName: text('full_name').notNull(),
    registry: text('registry'),
    // Repasse (O3.4): regra configurada pelo Admin da clínica — percentual
    // sobre o valor da sessão ou valor fixo por sessão.
    commissionType: text('commission_type').notNull().default('percentage'),
    commissionPct: integer('commission_pct'),
    commissionFixedCents: integer('commission_fixed_cents'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [index('idx_professionals_clinic').on(table.clinicId)],
);

export const procedures = pgTable(
  'procedures',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    name: text('name').notNull(),
    priceCents: integer('price_cents').notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    // Unicidade case-insensitive do catálogo, composta por empresa (MT-06).
    uniqueIndex('uq_procedures_name').on(
      table.clinicId,
      sql`lower(${table.name})`,
    ),
    index('idx_procedures_clinic').on(table.clinicId),
    // Alvo da chave estrangeira composta de `procedure_supplies` (RLS etapa 4, ADR-110).
    uniqueIndex('uq_procedures_id_clinic').on(table.id, table.clinicId),
  ],
);

export const procedureSupplies = pgTable(
  'procedure_supplies',
  {
    procedureId: text('procedure_id')
      .notNull()
      .references(() => procedures.id),
    // Cópia da empresa do procedimento (RLS etapa 4, ADR-110): a política por igualdade simples exige a
    // coluna na própria tabela. A chave composta abaixo impede que ela divirja do procedimento.
    clinicId: text('clinic_id').notNull(),
    supplyId: text('supply_id').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (table) => [
    uniqueIndex('uq_procedure_supplies').on(table.procedureId, table.supplyId),
    index('idx_procedure_supplies_clinic').on(table.clinicId),
    foreignKey({
      name: 'fk_procedure_supplies_procedure_clinic',
      columns: [table.procedureId, table.clinicId],
      foreignColumns: [procedures.id, procedures.clinicId],
    }),
  ],
);

export const userAccounts = pgTable(
  'user_accounts',
  {
    id: text('id').primaryKey(),
    // Nulo somente para o papel de sistema (super_admin — cross-empresa, RBAC-01/ADR-003).
    clinicId: text('clinic_id').references(() => clinics.id),
    // Cifrado em repouso (#742, ADR-111); o login acha a conta só por `emailHash`.
    // Em claro só o endereço sintético da conta anonimizada (não é pessoal).
    email: text('email').notNull(),
    // Índice cego do e-mail de login (`b1.<keyId>.<hex>`); nulo só na conta anonimizada.
    emailHash: text('email_hash'),
    // Formato scrypt$custo$salt$hash — nunca a senha em claro.
    passwordHash: text('password_hash').notNull(),
    // Um dos 7 valores de UserRole (RBAC-01, ADR-027).
    role: text('role').notNull(),
    professionalId: text('professional_id').references(() => professionals.id),
    // Titular da conta de portal (#196): o portal resolve paciente/parceiro
    // por aqui, nunca pelo e-mail (mutável) do cadastro.
    patientId: text('patient_id').references(() => patients.id),
    partnerId: text('partner_id').references(() => partners.id),
    // Responsável dono da conta de portal (ADR-027): acessa o portal em nome
    // dos pacientes ligados a ele (patients.guardian_id).
    guardianId: text('guardian_id').references(() => guardians.id),
    active: boolean('active').notNull().default(true),
    // Versão das sessões (#194, ADR-005): o token carrega `sv`; diferente
    // daqui = revogado. Só `revokeSessions`/`updatePasswordHash` incrementam.
    sessionVersion: integer('session_version').notNull().default(0),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // Retenção (#294): a conta inativa é anonimizada 2 anos depois daqui.
    deactivatedAt: timestamp('deactivated_at', {
      withTimezone: true,
      mode: 'date',
    }),
    anonymizedAt: timestamp('anonymized_at', {
      withTimezone: true,
      mode: 'date',
    }),
    // Avatar da equipe (#427): chave no armazenamento; paciente nunca (#376).
    avatarKey: text('avatar_key'),
  },
  (table) => [
    // Um acesso de portal por cadastro, dentro da empresa (#196).
    uniqueIndex('uq_user_accounts_clinic_patient')
      .on(table.clinicId, table.patientId)
      .where(sql`${table.patientId} IS NOT NULL`),
    uniqueIndex('uq_user_accounts_clinic_partner')
      .on(table.clinicId, table.partnerId)
      .where(sql`${table.partnerId} IS NOT NULL`),
    uniqueIndex('uq_user_accounts_clinic_guardian')
      .on(table.clinicId, table.guardianId)
      .where(sql`${table.guardianId} IS NOT NULL`),
    // No máximo UMA conta com clinic_id nulo pode existir (hoje só o Super
    // Admin de bootstrap nasce assim) — fecha a corrida de dois POST
    // concorrentes em /api/auth/bootstrap numa instalação vazia (issue #51).
    // `role` é sempre "super_admin" nessas linhas; o índice só precisa de uma
    // coluna para expressar "no máximo uma linha bate neste predicado".
    uniqueIndex('uq_user_accounts_single_system_account')
      .on(table.role)
      .where(sql`${table.clinicId} IS NULL`),
    // Só o super_admin fica sem clínica, e ele nunca tem clínica (ADR-007).
    // Junto com o índice acima: existe no máximo um super_admin.
    check(
      'ck_user_accounts_system_role_has_no_clinic',
      sql`(${table.role} = 'super_admin') = (${table.clinicId} IS NULL)`,
    ),
    // E-mail de login único pelo índice cego (#742): o `email` cifrado não é
    // determinístico, então a unicidade é do hash — por empresa (MT-06, ADR-003)
    // e, no super_admin (clinic_id nulo, que o Postgres trata como distinto),
    // pelo índice parcial. Os índices sobre o `email` em claro caíram na
    // contração (ADR-111, migração 0091).
    uniqueIndex('uq_user_accounts_clinic_email_hash')
      .on(table.clinicId, table.emailHash)
      .where(sql`${table.emailHash} IS NOT NULL`),
    uniqueIndex('uq_user_accounts_super_admin_email_hash')
      .on(table.emailHash)
      .where(sql`${table.clinicId} IS NULL AND ${table.emailHash} IS NOT NULL`),
    index('idx_user_accounts_clinic').on(table.clinicId),
    // Conta ativa sempre tem o índice cego; só a anonimizada fica sem ele (#909,
    // ADR-111 emenda): a retenção zera `email_hash` e grava `anonymized_at`.
    check(
      'ck_user_accounts_email_hash_conta_ativa',
      sql`${table.anonymizedAt} IS NOT NULL OR ${table.emailHash} IS NOT NULL`,
    ),
  ],
);

export const scheduleSettings = pgTable(
  'schedule_settings',
  {
    // Uma linha por clínica (era linha única "default" antes da M3 — MT-17).
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    weekdays: text('weekdays').notNull(),
    startHour: integer('start_hour').notNull(),
    endHour: integer('end_hour').notNull(),
    minGapMinutes: integer('min_gap_minutes').notNull(),
    // Almoço da clínica em minutos desde 00:00 — ambos nulos = sem pausa.
    lunchStartMinute: integer('lunch_start_minute'),
    lunchEndMinute: integer('lunch_end_minute'),
    // Política de cancelamento — nulos = padrão (24 h, sem taxa).
    cancelNoticeHours: integer('cancel_notice_hours'),
    lateCancelFeeCents: integer('late_cancel_fee_cents'),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [uniqueIndex('uq_schedule_settings_clinic').on(table.clinicId)],
);

// Feriados/recessos da clínica (professional_id nulo) e ausências de um
// profissional. Datas locais inclusivas.
export const scheduleClosures = pgTable(
  'schedule_closures',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    professionalId: text('professional_id').references(() => professionals.id),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_schedule_closures_clinic_dates').on(
      table.clinicId,
      table.startsOn,
      table.endsOn,
    ),
  ],
);

// Janelas semanais de atendimento de um profissional. Sem linhas = segue a
// grade da clínica.
export const professionalAvailability = pgTable(
  'professional_availability',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    professionalId: text('professional_id')
      .notNull()
      .references(() => professionals.id),
    weekday: integer('weekday').notNull(),
    startMinute: integer('start_minute').notNull(),
    endMinute: integer('end_minute').notNull(),
  },
  (table) => [
    index('idx_professional_availability_professional').on(
      table.professionalId,
    ),
    // Índice da política de RLS (etapa 4, ADR-110): `clinic_id = current_setting(...)` em toda consulta.
    index('idx_professional_availability_clinic').on(table.clinicId),
  ],
);

// Lista de espera: pacientes aguardando vaga, por ordem de chegada.
export const waitlistEntries = pgTable(
  'waitlist_entries',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    // Nulo = entrada anonimizada pela retenção (#294); as leituras a ignoram.
    patientId: text('patient_id').references(() => patients.id),
    procedureId: text('procedure_id').references(() => procedures.id),
    professionalId: text('professional_id').references(() => professionals.id),
    fromDate: date('from_date', { mode: 'string' }).notNull(),
    toDate: date('to_date', { mode: 'string' }).notNull(),
    notes: text('notes'),
    source: text('source').notNull(),
    status: text('status').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
    // Oferta em aberto da vaga liberada (RM-16). Nulo = a entrada não segura vaga.
    // Colunas na tabela que já tem RLS, para a migração ficar aditiva.
    offerAppointmentId: text('offer_appointment_id').references(
      () => appointments.id,
    ),
    offerExpiresAt: timestamp('offer_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    offerEmailSentAt: timestamp('offer_email_sent_at', {
      withTimezone: true,
      mode: 'date',
    }),
    // Consultas já oferecidas a esta entrada (a atual inclusive).
    offeredAppointmentIds: text('offered_appointment_ids')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
  },
  (table) => [
    index('idx_waitlist_entries_clinic_status').on(
      table.clinicId,
      table.status,
      table.createdAt,
    ),
    index('idx_waitlist_entries_patient').on(table.patientId),
    // Uma consulta só é oferecida a uma entrada por vez.
    uniqueIndex('uq_waitlist_open_offer')
      .on(table.offerAppointmentId)
      .where(sql`${table.offerAppointmentId} IS NOT NULL`),
  ],
);

// Responsável legal ou cuidador (#329): contato reutilizável entre pacientes da
// mesma empresa, sem conta nem acesso ao portal (ADR-024).
export const guardians = pgTable(
  'guardians',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    fullName: text('full_name').notNull(),
    relationship: text('relationship').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    // Índice cego (ADR-096, #739): busca exata por telefone e e-mail do responsável
    // sem decifrar a empresa. Formato `b1.<keyId>.<hex>`; null = sem valor.
    phoneHash: text('phone_hash'),
    emailHash: text('email_hash'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_guardians_clinic').on(table.clinicId, table.fullName),
    index('idx_guardians_phone_hash').on(table.clinicId, table.phoneHash),
    index('idx_guardians_email_hash').on(table.clinicId, table.emailHash),
  ],
);

export const patients = pgTable(
  'patients',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    fullName: text('full_name').notNull(),
    // Contato opcional e repetível entre pacientes (#325); nunca identifica o
    // titular no portal (ADR-023).
    email: text('email'),
    phone: text('phone').notNull(),
    // CPF (11 dígitos) cifrado em repouso (ADR-025, #326); null = não informado.
    cpf: text('cpf'),
    // Nascimento (ISO 8601) cifrado em repouso (ADR-096, #735); null = não informado.
    birthDateEnc: text('birth_date_enc'),
    // Índice cego (HMAC com pepper próprio, ADR-096): busca exata por CPF, telefone
    // e e-mail sem decifrar a empresa. Formato `b1.<keyId>.<hex>`; null = sem valor.
    cpfHash: text('cpf_hash'),
    phoneHash: text('phone_hash'),
    emailHash: text('email_hash'),
    notes: text('notes'),
    referredByPartnerId: text('referred_by_partner_id').references(
      () => partners.id,
    ),
    guardianId: text('guardian_id').references(() => guardians.id),
    // O paciente encerrou o acesso do responsável ao portal (#354, ADR-028).
    guardianPortalRevokedAt: timestamp('guardian_portal_revoked_at', {
      withTimezone: true,
      mode: 'date',
    }),
    // A clínica manteve o acesso com o responsável após os 18 anos (#372, ADR-032).
    majorityReviewedAt: timestamp('majority_reviewed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    // Cadastro rápido da nova consulta (#972): falta completar o cadastro e colher o termo.
    registrationIncomplete: boolean('registration_incomplete')
      .notNull()
      .default(false),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // Retenção (#294): prontuário anonimizado 20 anos após a última atividade.
    anonymizedAt: timestamp('anonymized_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    index('idx_patients_referrer').on(table.referredByPartnerId),
    index('idx_patients_guardian').on(table.guardianId),
    // Nome, e-mail e telefone só existem cifrados: a busca e a ordem por nome
    // acontecem em memória (ADR-096) e os índices de texto saíram na contração.
    index('idx_patients_clinic').on(table.clinicId),
    index('idx_patients_cpf_hash').on(table.clinicId, table.cpfHash),
    // CPF repetido na mesma clínica é recusado (#738); outra clínica aceita (o
    // hash leva a clínica no HMAC). Parcial: sem CPF ou ainda sem backfill não colide.
    uniqueIndex('uq_patients_clinic_cpf_hash')
      .on(table.clinicId, table.cpfHash)
      .where(sql`${table.cpfHash} IS NOT NULL`),
    index('idx_patients_phone_hash').on(table.clinicId, table.phoneHash),
    index('idx_patients_email_hash').on(table.clinicId, table.emailHash),
  ],
);

export const appointments = pgTable(
  'appointments',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    startsAt: timestamp('starts_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    endsAt: timestamp('ends_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // Mantida por trigger (migração 0002) para a constraint de exclusão anti-double-booking.
    endsAtBuffered: timestamp('ends_at_buffered', {
      withTimezone: true,
      mode: 'date',
    }),
    procedure: text('procedure').notNull(),
    priceCents: integer('price_cents').notNull(),
    notes: text('notes'),
    status: text('status').notNull(),
    googleEventId: text('google_event_id'),
    // Quando o evento do Google Agenda foi reescrito só com iniciais (#339); null = ainda não.
    calendarMinimizedAt: timestamp('calendar_minimized_at', {
      withTimezone: true,
      mode: 'date',
    }),
    // Profissional responsável (F9) — nullable, retrocompatível.
    professionalId: text('professional_id').references(() => professionals.id),
    // Procedimento do catálogo (O1.1) — nullable, histórico intacto.
    procedureId: text('procedure_id').references(() => procedures.id),
    // Registro do cancelamento (quem, quando, por quê) — null no histórico
    // anterior e em consultas não canceladas.
    cancelledAt: timestamp('cancelled_at', {
      withTimezone: true,
      mode: 'date',
    }),
    cancelledBy: text('cancelled_by'),
    cancelReason: text('cancel_reason'),
    // Cancelamento pedido pelo paciente dentro da antecedência mínima.
    cancelledLate: boolean('cancelled_late').notNull().default(false),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // Trava otimista (DEV-238): toda gravação na linha incrementa; a ação que
    // leu uma versão só grava se ninguém gravou depois.
    version: integer('version').notNull().default(0),
  },
  (table) => [
    index('idx_appointments_starts_at').on(table.startsAt),
    index('idx_appointments_professional').on(table.professionalId),
    // Composto cobre findByPatientId com ORDER BY starts_at.
    index('idx_appointments_patient').on(table.patientId, table.startsAt),
    index('idx_appointments_clinic').on(table.clinicId),
  ],
);

/**
 * Tokens de convite e reset de senha. Sem `clinic_id` de propósito: o consumo
 * acontece antes de existir sessão (não há tenant de contexto), a conta alvo já
 * carrega a empresa e o acesso é sempre pela chave única `secret_hash` — nunca
 * por listagem que pudesse cruzar empresas.
 */
export const authTokens = pgTable(
  'auth_tokens',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => userAccounts.id),
    // "invite" | "reset" (AuthTokenPurpose).
    purpose: text('purpose').notNull(),
    // SHA-256 hex do segredo entregue no link — o segredo em si nunca é persistido.
    secretHash: text('secret_hash').notNull(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    // Única chave de busca no consumo do link.
    uniqueIndex('uq_auth_tokens_secret_hash').on(table.secretHash),
    // Invalidação em lote dos tokens anteriores do mesmo propósito.
    index('idx_auth_tokens_account_purpose').on(table.accountId, table.purpose),
    // No máximo um token não-usado por conta+propósito: força emissões
    // concorrentes a serializar no índice (issue #50) em vez de deixar duas
    // linhas "não usadas" nascerem da mesma janela de corrida.
    uniqueIndex('uq_auth_tokens_account_purpose_unused')
      .on(table.accountId, table.purpose)
      .where(sql`${table.usedAt} IS NULL`),
  ],
);

/**
 * Segundo fator do super_admin (ADR-007, bloco B2). A linha só existe depois
 * de confirmada: o cadastro em andamento viaja no token pendente. Sem
 * `clinic_id` pelo mesmo motivo de `auth_tokens`: usada antes de existir
 * sessão, sempre pela conta, e só o super_admin (sem clínica) tem fator.
 */
export const userMfa = pgTable('user_mfa', {
  accountId: text('account_id')
    .primaryKey()
    .references(() => userAccounts.id),
  // Chave base32 cifrada com a chave de dados (ADR-006).
  totpSecret: text('totp_secret').notNull(),
  enrolledAt: timestamp('enrolled_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
  // Último passo de 30 s aceito: o mesmo código não entra duas vezes.
  lastUsedStep: integer('last_used_step').notNull(),
});

/** Códigos de recuperação de uso único (hash scrypt, nunca o código). */
export const mfaRecoveryCodes = pgTable(
  'mfa_recovery_codes',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => userAccounts.id),
    codeHash: text('code_hash').notNull(),
    usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [index('idx_mfa_recovery_codes_account').on(table.accountId)],
);

export const googleAccounts = pgTable(
  'google_accounts',
  {
    // id determinístico (`${clinicId ?? 'system'}:${email}`) — permite upsert
    // por `target: id` sem depender de índice único parcial (issue #74).
    id: text('id').primaryKey(),
    // Nulo somente para o papel de sistema, igual a user_accounts.
    clinicId: text('clinic_id').references(() => clinics.id),
    email: text('email').notNull(),
    // Refresh token do OAuth cifrado com a chave de dados (ADR-006).
    encryptedRefreshToken: text('encrypted_refresh_token').notNull(),
    connectedAt: timestamp('connected_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [index('idx_google_accounts_clinic').on(table.clinicId)],
);

export const anamneses = pgTable(
  'anamneses',
  {
    patientId: text('patient_id')
      .primaryKey()
      .references(() => patients.id),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    comorbidities: text('comorbidities').notNull().default(''),
    allergies: text('allergies').notNull().default(''),
    medications: text('medications').notNull().default(''),
    surgicalHistory: text('surgical_history').notNull().default(''),
    notes: text('notes').notNull().default(''),
    structured: text('structured'),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [index('idx_anamneses_clinic').on(table.clinicId)],
);

export const patientLabExams = pgTable(
  'patient_lab_exams',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    examDate: text('exam_date').notNull(),
    content: text('content'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_patient_lab_exams_patient').on(
      table.clinicId,
      table.patientId,
      table.examDate,
    ),
  ],
);

export const evolutionNotes = pgTable(
  'evolution_notes',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    appointmentId: text('appointment_id'),
    // Autor da evolução (F9) — nullable, retrocompatível.
    professionalId: text('professional_id').references(() => professionals.id),
    subjective: text('subjective').notNull().default(''),
    objective: text('objective').notNull().default(''),
    assessment: text('assessment').notNull().default(''),
    plan: text('plan').notNull().default(''),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_evolution_notes_patient').on(table.patientId),
    index('idx_evolution_notes_clinic').on(table.clinicId),
  ],
);

export const clinicalConditions = pgTable(
  'clinical_conditions',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    stomaType: text('stoma_type'),
    // Perfil da ferida (#959): nulos em estomia e nas condições anteriores;
    // vocabulário em domain/clinical/wound-profile.ts.
    etiology: text('etiology'),
    chronicity: text('chronicity'),
    recurrent: boolean('recurrent'),
    // Perfil da estomia (#960): nulos em ferida e nas condições anteriores;
    // vocabulário em domain/clinical/stoma-profile.ts. A data da cirurgia é started_at.
    stomaSurgeryUrgency: text('stoma_surgery_urgency'),
    stomaPreopMarking: boolean('stoma_preop_marking'),
    stomaPermanence: text('stoma_permanence'),
    stomaConstruction: text('stoma_construction'),
    stomaQuadrant: text('stoma_quadrant'),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    notes: text('notes'),
    status: text('status').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_clinical_conditions_patient').on(table.patientId),
    index('idx_clinical_conditions_clinic').on(table.clinicId),
    check(
      'clinical_conditions_etiology_check',
      sql`${table.etiology} IN ('pressure_injury', 'burn', 'dehiscence', 'malignant', 'radiodermatitis', 'skin_tear', 'incontinence_dermatitis', 'marsi', 'peristomal_dermatitis', 'kennedy_terminal', 'venous', 'arterial', 'mixed', 'diabetic_foot', 'other')`,
    ),
    check(
      'clinical_conditions_chronicity_check',
      sql`${table.chronicity} IN ('acute', 'chronic')`,
    ),
    check(
      'clinical_conditions_stoma_surgery_urgency_check',
      sql`${table.stomaSurgeryUrgency} IN ('elective', 'urgent')`,
    ),
    check(
      'clinical_conditions_stoma_permanence_check',
      sql`${table.stomaPermanence} IN ('temporary', 'permanent')`,
    ),
    check(
      'clinical_conditions_stoma_construction_check',
      sql`${table.stomaConstruction} IN ('loop', 'end', 'double_barrel')`,
    ),
    check(
      'clinical_conditions_stoma_quadrant_check',
      sql`${table.stomaQuadrant} IN ('right_upper', 'left_upper', 'right_lower', 'left_lower', 'midline')`,
    ),
  ],
);

/**
 * CHECK de cada item da Braden e da RESVECH 2.0 (#962), com o nome que a migração 0101 gravou.
 * Fora do callback da tabela para ele não passar do limite de linhas.
 */
function scaleChecks(table: Record<string, AnyPgColumn>) {
  const ranges = [
    ['braden_sensory', 'bradenSensory', 1, 4],
    ['braden_moisture', 'bradenMoisture', 1, 4],
    ['braden_activity', 'bradenActivity', 1, 4],
    ['braden_mobility', 'bradenMobility', 1, 4],
    ['braden_nutrition', 'bradenNutrition', 1, 4],
    ['braden_friction', 'bradenFriction', 1, 3],
    ['resvech_dimension', 'resvechDimension', 0, 6],
    ['resvech_depth', 'resvechDepth', 0, 4],
    ['resvech_edges', 'resvechEdges', 0, 4],
    ['resvech_tissue', 'resvechTissue', 0, 4],
    ['resvech_exudate', 'resvechExudate', 0, 4],
  ] as const;
  return ranges.map(([name, column, min, max]) =>
    check(
      `condition_assessments_${name}_check`,
      sql`${table[column]} BETWEEN ${sql.raw(String(min))} AND ${sql.raw(String(max))}`,
    ),
  );
}

export const conditionAssessments = pgTable(
  'condition_assessments',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    conditionId: text('condition_id')
      .notNull()
      .references(() => clinicalConditions.id),
    lengthMm: integer('length_mm'),
    widthMm: integer('width_mm'),
    depthMm: integer('depth_mm'),
    tissueType: text('tissue_type'),
    exudate: text('exudate'),
    painScale: integer('pain_scale'),
    skinCondition: text('skin_condition'),
    complications: text('complications'),
    // Complicações canônicas (CSV de enum) — O2.2; texto livre legado preservado acima.
    complicationCodes: text('complication_codes'),
    // Escala DET (estomias): área 0–3 e severidade 0–2 por domínio — O2.2.
    detDiscolorationArea: integer('det_discoloration_area'),
    detDiscolorationSeverity: integer('det_discoloration_severity'),
    detErosionArea: integer('det_erosion_area'),
    detErosionSeverity: integer('det_erosion_severity'),
    detOvergrowthArea: integer('det_overgrowth_area'),
    detOvergrowthSeverity: integer('det_overgrowth_severity'),
    // TIME completo (#464): infecção/inflamação, bordas, tipo de exsudato e % de tecido.
    // Todos nulos nas avaliações anteriores; vocabulário em domain/clinical/wound-time.ts.
    infectionLevel: text('infection_level'),
    infectionSigns: text('infection_signs'),
    woundEdges: text('wound_edges'),
    exudateType: text('exudate_type'),
    granulationPct: integer('granulation_pct'),
    epithelialPct: integer('epithelial_pct'),
    sloughPct: integer('slough_pct'),
    necroticPct: integer('necrotic_pct'),
    // Modelo da clínica (#959): classificação da etiologia, túnel, pele adjacente,
    // dor no curativo e biofilme. Nulos antes; vocabulário em wound-assessment-extras.ts.
    woundClassification: text('wound_classification'),
    tunnelDepthMm: integer('tunnel_depth_mm'),
    tunnelClock: integer('tunnel_clock'),
    periwoundSkin: text('periwound_skin'),
    painAtDressing: integer('pain_at_dressing'),
    biofilmSigns: text('biofilm_signs'),
    // Avaliação de estomia (#960): estomia, efluente e débito, equipamento, adjuvantes,
    // autocuidado e cateter da gastrostomia. Nulos antes; vocabulário em stoma-assessment.ts.
    stomaMucosaColor: text('stoma_mucosa_color'),
    stomaShape: text('stoma_shape'),
    stomaDiameterMm: integer('stoma_diameter_mm'),
    stomaHeight: text('stoma_height'),
    stomaHeightMm: integer('stoma_height_mm'),
    stomaDrainageAngle: text('stoma_drainage_angle'),
    stomaEffluent: text('stoma_effluent'),
    stomaOutputMl: integer('stoma_output_ml'),
    appliancePieces: text('appliance_pieces'),
    applianceBag: text('appliance_bag'),
    appliancePlate: text('appliance_plate'),
    applianceCut: text('appliance_cut'),
    applianceChangeDays: integer('appliance_change_days'),
    stomaAdjuvants: text('stoma_adjuvants'),
    stomaSelfCare: text('stoma_self_care'),
    applianceSource: text('appliance_source'),
    gastroCatheter: text('gastro_catheter'),
    gastroFrench: integer('gastro_french'),
    gastroBalloonMl: integer('gastro_balloon_ml'),
    gastroBumperCm: integer('gastro_bumper_cm'),
    gastroRotationFree: boolean('gastro_rotation_free'),
    gastroLastChange: date('gastro_last_change', { mode: 'string' }),
    // Escalas Braden e RESVECH 2.0 (#962): itens; o escore é calculado no domínio.
    bradenSensory: integer('braden_sensory'),
    bradenMoisture: integer('braden_moisture'),
    bradenActivity: integer('braden_activity'),
    bradenMobility: integer('braden_mobility'),
    bradenNutrition: integer('braden_nutrition'),
    bradenFriction: integer('braden_friction'),
    resvechDimension: integer('resvech_dimension'),
    resvechDepth: integer('resvech_depth'),
    resvechEdges: integer('resvech_edges'),
    resvechTissue: integer('resvech_tissue'),
    resvechExudate: integer('resvech_exudate'),
    resvechInfectionSigns: text('resvech_infection_signs'),
    notes: text('notes'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_condition_assessments_condition').on(table.conditionId),
    index('idx_condition_assessments_clinic').on(table.clinicId),
    check(
      'condition_assessments_infection_level_check',
      sql`${table.infectionLevel} IN ('none', 'inflammation', 'local', 'spreading', 'systemic')`,
    ),
    check(
      'condition_assessments_wound_edges_check',
      sql`${table.woundEdges} IN ('attached', 'detached', 'rolled', 'macerated', 'undermined', 'hyperkeratotic', 'epithelializing')`,
    ),
    check(
      'condition_assessments_exudate_type_check',
      sql`${table.exudateType} IN ('serous', 'serosanguineous', 'sanguineous', 'purulent')`,
    ),
    check(
      'condition_assessments_tunnel_clock_check',
      sql`${table.tunnelClock} BETWEEN 1 AND 12`,
    ),
    check(
      'condition_assessments_pain_at_dressing_check',
      sql`${table.painAtDressing} BETWEEN 0 AND 10`,
    ),
    ...scaleChecks(table),
    check(
      'condition_assessments_stoma_mucosa_color_check',
      sql`${table.stomaMucosaColor} IN ('bright_red', 'pink', 'pale', 'cyanotic', 'necrotic')`,
    ),
    check(
      'condition_assessments_stoma_shape_check',
      sql`${table.stomaShape} IN ('round', 'oval', 'irregular')`,
    ),
    check(
      'condition_assessments_stoma_diameter_mm_check',
      sql`${table.stomaDiameterMm} BETWEEN 0 AND 200`,
    ),
    check(
      'condition_assessments_stoma_height_check',
      sql`${table.stomaHeight} IN ('protruding', 'flush', 'retracted', 'prolapsed')`,
    ),
    check(
      'condition_assessments_stoma_height_mm_check',
      sql`${table.stomaHeightMm} BETWEEN 0 AND 200`,
    ),
    check(
      'condition_assessments_stoma_drainage_angle_check',
      sql`${table.stomaDrainageAngle} IN ('central', 'upper', 'lower', 'lateral')`,
    ),
    check(
      'condition_assessments_stoma_effluent_check',
      sql`${table.stomaEffluent} IN ('formed', 'pasty', 'semi_liquid', 'liquid', 'urine', 'gastric')`,
    ),
    check(
      'condition_assessments_stoma_output_ml_check',
      sql`${table.stomaOutputMl} BETWEEN 0 AND 20000`,
    ),
    check(
      'condition_assessments_appliance_pieces_check',
      sql`${table.appliancePieces} IN ('one_piece', 'two_piece')`,
    ),
    check(
      'condition_assessments_appliance_bag_check',
      sql`${table.applianceBag} IN ('drainable', 'closed', 'urostomy')`,
    ),
    check(
      'condition_assessments_appliance_plate_check',
      sql`${table.appliancePlate} IN ('flat', 'convex')`,
    ),
    check(
      'condition_assessments_appliance_cut_check',
      sql`${table.applianceCut} IN ('precut', 'cut_to_fit', 'moldable')`,
    ),
    check(
      'condition_assessments_appliance_change_days_check',
      sql`${table.applianceChangeDays} BETWEEN 1 AND 30`,
    ),
    check(
      'condition_assessments_appliance_source_check',
      sql`${table.applianceSource} IN ('public_program', 'health_plan', 'purchase')`,
    ),
    check(
      'condition_assessments_gastro_catheter_check',
      sql`${table.gastroCatheter} IN ('balloon_tube', 'low_profile', 'internal_bumper')`,
    ),
    check(
      'condition_assessments_gastro_french_check',
      sql`${table.gastroFrench} BETWEEN 6 AND 40`,
    ),
    check(
      'condition_assessments_gastro_balloon_ml_check',
      sql`${table.gastroBalloonMl} BETWEEN 0 AND 30`,
    ),
    check(
      'condition_assessments_gastro_bumper_cm_check',
      sql`${table.gastroBumperCm} BETWEEN 0 AND 30`,
    ),
    check(
      'condition_assessments_tissue_pct_check',
      sql`coalesce(${table.granulationPct}, 0) BETWEEN 0 AND 100 AND coalesce(${table.epithelialPct}, 0) BETWEEN 0 AND 100 AND coalesce(${table.sloughPct}, 0) BETWEEN 0 AND 100 AND coalesce(${table.necroticPct}, 0) BETWEEN 0 AND 100 AND coalesce(${table.granulationPct}, 0) + coalesce(${table.epithelialPct}, 0) + coalesce(${table.sloughPct}, 0) + coalesce(${table.necroticPct}, 0) <= 100`,
    ),
  ],
);

export const conditionPhotos = pgTable(
  'condition_photos',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    conditionId: text('condition_id')
      .notNull()
      .references(() => clinicalConditions.id),
    assessmentId: text('assessment_id'),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    // Monitoramento remoto (O4.2): origem, observação do paciente e triagem.
    origin: text('origin').notNull().default('staff'),
    patientNote: text('patient_note'),
    triageStatus: text('triage_status'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // Retenção (#294): arquivo apagado do armazenamento; o registro fica.
    anonymizedAt: timestamp('anonymized_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    index('idx_condition_photos_condition').on(table.conditionId),
    index('idx_condition_photos_condition_created').on(
      table.conditionId,
      table.createdAt,
    ),
    index('idx_condition_photos_triage').on(table.triageStatus),
    index('idx_condition_photos_clinic').on(table.clinicId),
  ],
);

export const consentRecords = pgTable(
  'consent_records',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    kind: text('kind').notNull().default('accept'),
    textHash: text('text_hash').notNull(),
    textVersion: text('text_version'),
    // Finalidade do termo (#216, ADR-030): 'treatment' (TCLE) ou 'image' (fotos).
    purpose: text('purpose').notNull().default('treatment'),
    // Quem era o controlador e o encarregado quando o paciente leu (o hash é
    // do texto-base, sem os dados da clínica). Nulo em revogações e legados.
    controllerSnapshot: text('controller_snapshot'),
    // Representante legal que assinou pelo menor no portal (#372, ADR-032).
    // Sem FK: a evidência fica mesmo que o cadastro do responsável seja
    // excluído depois. Nulos = o próprio paciente assinou (ou linha legada).
    signerGuardianId: text('signer_guardian_id'),
    signerRelationship: text('signer_relationship'),
    ipAddress: text('ip_address'),
    acceptedAt: timestamp('accepted_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_consent_records_patient').on(table.patientId),
    index('idx_consent_records_clinic').on(table.clinicId),
    check(
      'consent_records_purpose_check',
      sql`${table.purpose} IN ('treatment', 'image')`,
    ),
  ],
);

// Consentimento do paciente para o parceiro que o indicou ver condições e
// avaliações no portal (#292). Append-only, como `consent_records`.
export const partnerShareConsents = pgTable(
  'partner_share_consents',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    partnerId: text('partner_id')
      .notNull()
      .references(() => partners.id),
    kind: text('kind').notNull(),
    textHash: text('text_hash').notNull(),
    textVersion: text('text_version'),
    actor: text('actor').notNull(),
    // Quem da equipe lançou (e-mail da conta); nulo quando o paciente agiu (#310).
    recordedBy: text('recorded_by'),
    // Representante legal que agiu pelo menor no portal (#375, ADR-033); sem FK,
    // como em `consent_records`.
    signerGuardianId: text('signer_guardian_id'),
    signerRelationship: text('signer_relationship'),
    ipAddress: text('ip_address'),
    recordedAt: timestamp('recorded_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_partner_share_consents_patient').on(table.patientId),
    index('idx_partner_share_consents_partner').on(table.partnerId),
    index('idx_partner_share_consents_clinic').on(table.clinicId),
    check(
      'partner_share_consents_kind_check',
      sql`${table.kind} IN ('accept', 'revoke')`,
    ),
    check(
      'partner_share_consents_actor_check',
      sql`${table.actor} IN ('patient', 'staff')`,
    ),
  ],
);

/**
 * Pedidos do titular pelo portal (#293): correção cadastral e
 * eliminação/anonimização, analisados pelo Admin. `details` e `resolution`
 * são texto livre e vão cifrados (PRO-RN-12).
 */
export const dataSubjectRequests = pgTable(
  'data_subject_requests',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    kind: text('kind').notNull(),
    details: text('details'),
    status: text('status').notNull(),
    resolution: text('resolution'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
    // Aviso de prazo perto de vencer enviado ao Admin (#312): uma vez por pedido.
    deadlineAlertedAt: timestamp('deadline_alerted_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    index('idx_data_subject_requests_clinic_status').on(
      table.clinicId,
      table.status,
      table.createdAt,
    ),
    index('idx_data_subject_requests_patient').on(table.patientId),
    // Um pedido pendente por titular e tipo também no banco: duas aberturas
    // simultâneas não passam juntas pela checagem da aplicação.
    uniqueIndex('uq_data_subject_requests_pending')
      .on(table.patientId, table.kind)
      .where(sql`${table.status} = 'pending'`),
    check(
      'data_subject_requests_kind_check',
      sql`${table.kind} in ('correction', 'erasure')`,
    ),
    check(
      'data_subject_requests_status_check',
      sql`${table.status} in ('pending', 'accepted', 'rejected')`,
    ),
  ],
);

export const supplies = pgTable(
  'supplies',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    name: text('name').notNull(),
    unit: text('unit').notNull(),
    minQty: integer('min_qty').notNull(),
    priceCents: integer('price_cents').notNull(),
    // Categoria do insumo (#963 D2): cobertura, solucao, protecao, outro; null = sem categoria.
    category: text('category'),
    stockQty: integer('stock_qty').notNull().default(0),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // Versão da edição (#1016): trava otimista contra edição simultânea.
    version: integer('version').notNull().default(0),
  },
  (table) => [
    index('idx_supplies_clinic').on(table.clinicId),
    // Alvo das chaves compostas (id, empresa): item de outra tabela só aponta para insumo da mesma empresa.
    uniqueIndex('uq_supplies_id_clinic').on(table.id, table.clinicId),
  ],
);

export const supplyBatches = pgTable(
  'supply_batches',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    supplyId: text('supply_id')
      .notNull()
      .references(() => supplies.id),
    label: text('label'),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    quantity: integer('quantity').notNull(),
    remaining: integer('remaining').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_supply_batches_supply').on(table.supplyId),
    index('idx_supply_batches_expires_at').on(table.expiresAt),
    index('idx_supply_batches_clinic').on(table.clinicId),
  ],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    supplyId: text('supply_id')
      .notNull()
      .references(() => supplies.id),
    type: text('type').notNull(),
    quantity: integer('quantity').notNull(),
    reason: text('reason').notNull(),
    // Consulta atendida com este material (custo por atendimento).
    appointmentId: text('appointment_id').references(() => appointments.id),
    // Preço unitário congelado na saída — histórico imune a reajustes.
    unitPriceCents: integer('unit_price_cents'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_stock_movements_supply').on(table.supplyId),
    index('idx_stock_movements_appointment').on(table.appointmentId),
    index('idx_stock_movements_created_at').on(table.createdAt),
    index('idx_stock_movements_clinic').on(table.clinicId),
  ],
);

export const followUps = pgTable(
  'follow_ups',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    appointmentId: text('appointment_id'),
    dueDate: timestamp('due_date', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_follow_ups_status').on(table.status),
    index('idx_follow_ups_due_date').on(table.dueDate),
    index('idx_follow_ups_clinic').on(table.clinicId),
  ],
);

export const reminderLogs = pgTable(
  'reminder_logs',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    kind: text('kind').notNull(),
    referenceId: text('reference_id').notNull(),
    // 'email' (job) ou 'whatsapp_link' (clique da recepção) — REMINDER_CHANNELS.
    channel: text('channel').notNull().default('email'),
    // Tentativa do recall por e-mail (1–3); 1 nos demais casos.
    attempt: integer('attempt').notNull().default(1),
    sentOn: text('sent_on').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    // referenceId já é um id de linha (uuid) globalmente único, então nenhuma
    // chave precisa de clinic_id. Confirmação e whatsapp_link: um por dia (a
    // consulta remarcada mantém o id e recebe o D-1 da nova data).
    uniqueIndex('uq_reminder_logs_daily')
      .on(table.kind, table.referenceId, table.channel, table.sentOn)
      .where(
        sql`not (${table.kind} = 'recall' and ${table.channel} = 'email')`,
      ),
    // Recall por e-mail: um por tentativa (cadência D+1/D+7/D+30 com teto).
    uniqueIndex('uq_reminder_logs_recall_attempt')
      .on(table.kind, table.referenceId, table.channel, table.attempt)
      .where(sql`${table.kind} = 'recall' and ${table.channel} = 'email'`),
    index('idx_reminder_logs_clinic').on(table.clinicId),
  ],
);

export const auditEvents = pgTable(
  'audit_events',
  {
    id: text('id').primaryKey(),
    // Empresa a que o evento pertence (a clínica-alvo quando o super_admin age
    // sobre ela). Nulo = evento de plataforma, visível só ao super_admin (B6, #210).
    clinicId: text('clinic_id').references(() => clinics.id),
    actorRole: text('actor_role').notNull(),
    actorId: text('actor_id').notNull(),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    patientId: text('patient_id'),
    detail: text('detail'),
    occurredAt: timestamp('occurred_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_audit_events_patient').on(table.patientId),
    index('idx_audit_events_occurred_at').on(table.occurredAt),
    // Trilha da empresa (#322): clinic_id = ? ordenado por data desc, id desc,
    // com cursor keyset — o índice entrega a página já na ordem, sem sort.
    // Substitui idx_audit_events_clinic (o prefixo clinic_id dele cobre o antigo).
    index('idx_audit_events_clinic_trail').on(
      table.clinicId,
      table.occurredAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    // Trilha de plataforma (#322): o predicado é o mesmo de PLATFORM_EVENT no
    // repositório; só indexa os eventos da plataforma, que são poucos.
    index('idx_audit_events_platform_trail')
      .on(table.occurredAt.desc().nullsFirst(), table.id.desc().nullsFirst())
      .where(
        sql`${table.clinicId} is null or ${table.actorRole} = 'super_admin'`,
      ),
  ],
);

export const sessionPackages = pgTable(
  'session_packages',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    procedureId: text('procedure_id')
      .notNull()
      .references(() => procedures.id),
    totalSessions: integer('total_sessions').notNull(),
    usedSessions: integer('used_sessions').notNull().default(0),
    priceCents: integer('price_cents').notNull(),
    // Validade opcional (COMP3-07) — null = sem validade (histórico preservado).
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_session_packages_patient').on(table.patientId),
    index('idx_session_packages_clinic').on(table.clinicId),
  ],
);

export const packageConsumptions = pgTable(
  'package_consumptions',
  {
    packageId: text('package_id')
      .notNull()
      .references(() => sessionPackages.id),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    appointmentId: text('appointment_id').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    // Uma consulta consome no máximo uma sessão (idempotência da conclusão reparadora).
    uniqueIndex('uq_package_consumption_appointment').on(table.appointmentId),
    index('idx_package_consumptions_clinic').on(table.clinicId),
  ],
);

export const invoices = pgTable(
  'invoices',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    appointmentId: text('appointment_id'),
    // Fatura da venda de um pacote de sessões — base da liberação da comissão
    // das sessões consumidas. Null em faturas avulsas/de consulta e nas de
    // pacote vendidas antes do vínculo existir.
    sessionPackageId: text('session_package_id').references(
      () => sessionPackages.id,
    ),
    description: text('description').notNull(),
    amountCents: integer('amount_cents').notNull(),
    status: text('status').notNull(),
    issuedAt: timestamp('issued_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    dueDate: timestamp('due_date', { withTimezone: true, mode: 'date' }),
    paidAt: timestamp('paid_at', { withTimezone: true, mode: 'date' }),
    paymentMethod: text('payment_method'),
    // Desconto sobre o valor da fatura (0 = sem desconto) e o motivo.
    discountCents: integer('discount_cents').notNull().default(0),
    discountReason: text('discount_reason'),
  },
  (table) => [
    index('idx_invoices_status').on(table.status),
    index('idx_invoices_issued_at').on(table.issuedAt),
    // Portal do paciente e filtros por paciente.
    index('idx_invoices_patient').on(table.patientId),
    index('idx_invoices_clinic').on(table.clinicId),
    index('idx_invoices_session_package').on(table.sessionPackageId),
  ],
);

// Recebimentos de uma fatura (parciais ou total) — imutáveis. A fatura vira
// `paid` quando a soma alcança o valor líquido. Faturas pagas antes desta
// tabela existir ganham um recebimento `legacy-<id>` na migração.
export const invoicePayments = pgTable(
  'invoice_payments',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id),
    amountCents: integer('amount_cents').notNull(),
    method: text('method').notNull(),
    paidAt: timestamp('paid_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    // Pagador distinto do paciente (#326): CPF cifrado em repouso (ADR-025).
    payerName: text('payer_name'),
    payerCpf: text('payer_cpf'),
  },
  (table) => [
    index('idx_invoice_payments_invoice').on(table.invoiceId),
    index('idx_invoice_payments_clinic').on(table.clinicId),
  ],
);

// Catálogo de taxonomias de enfermagem (NANDA-I/NOC/NIC) — populado por importação
// licenciada (scripts/import-taxonomy.ts), unicidade por (code, edition).
export const nursingDiagnoses = pgTable(
  'nursing_diagnoses',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull(),
    label: text('label').notNull(),
    domain: text('domain').notNull(),
    class: text('class').notNull(),
    definition: text('definition'),
    edition: text('edition').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    uniqueIndex('uq_nursing_diagnoses_code_edition').on(
      table.code,
      table.edition,
    ),
    index('idx_nursing_diagnoses_label').on(table.label),
  ],
);

export const nursingOutcomes = pgTable(
  'nursing_outcomes',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull(),
    label: text('label').notNull(),
    domain: text('domain').notNull(),
    class: text('class').notNull(),
    edition: text('edition').notNull(),
    // Escala Likert 1–5 do resultado, âncoras 1→5 (ver NocScale).
    scaleAnchor1: text('scale_anchor_1').notNull(),
    scaleAnchor2: text('scale_anchor_2').notNull(),
    scaleAnchor3: text('scale_anchor_3').notNull(),
    scaleAnchor4: text('scale_anchor_4').notNull(),
    scaleAnchor5: text('scale_anchor_5').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    uniqueIndex('uq_nursing_outcomes_code_edition').on(
      table.code,
      table.edition,
    ),
    index('idx_nursing_outcomes_label').on(table.label),
  ],
);

export const nursingInterventions = pgTable(
  'nursing_interventions',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull(),
    label: text('label').notNull(),
    domain: text('domain').notNull(),
    class: text('class').notNull(),
    edition: text('edition').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    uniqueIndex('uq_nursing_interventions_code_edition').on(
      table.code,
      table.edition,
    ),
    index('idx_nursing_interventions_label').on(table.label),
  ],
);

// Catálogo de diagnósticos da própria clínica (#954): cadastro um a um ou CSV, só no banco e no
// escopo da empresa (RLS clinic_isolation com FORCE). A taxonomia NANDA-I não entra no repositório.
export const clinicDiagnoses = pgTable(
  'clinic_nursing_diagnoses',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    code: text('code'),
    label: text('label').notNull(),
    domain: text('domain'),
    class: text('class'),
    edition: text('edition'),
    definition: text('definition'),
    // Cuidados para paciente e família sugeridos ao plano (PRO-RN-55). Texto da clínica, sem dado
    // de paciente: fica em claro como a definição.
    familyCare: text('family_care'),
    active: boolean('active').notNull().default(true),
    // Versão da edição (#1080): sobe a cada edição gravada; trava otimista contra edição simultânea.
    version: integer('version').notNull().default(0),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_clinic_nursing_diagnoses_clinic_label').on(
      table.clinicId,
      table.label,
    ),
  ],
);

// Ligações sugeridas NANDA→NOC/NIC — priorizam o subset curado na busca, não restringem.
export const taxonomyLinkages = pgTable(
  'taxonomy_linkages',
  {
    diagnosisCode: text('diagnosis_code').notNull(),
    role: text('role').notNull(),
    targetCode: text('target_code').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.diagnosisCode, table.role, table.targetCode],
    }),
    index('idx_taxonomy_linkages_diagnosis').on(table.diagnosisCode),
  ],
);

// Plano de cuidados (SAE) — raiz do agregado diagnóstico→resultado→intervenção.
export const carePlans = pgTable(
  'care_plans',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    conditionId: text('condition_id').references(() => clinicalConditions.id),
    professionalId: text('professional_id').references(() => professionals.id),
    status: text('status').notNull(),
    // Metas do plano (#966, PRO-RN-56): lista em JSON cifrado (padrão do ADR-116), lida e gravada
    // inteira pelo repositório de metas. O repositório do plano não toca nesta coluna.
    goals: text('goals'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_care_plans_patient').on(table.patientId),
    index('idx_care_plans_condition').on(table.conditionId),
    index('idx_care_plans_clinic').on(table.clinicId),
  ],
);

export const carePlanDiagnoses = pgTable(
  'care_plan_diagnoses',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    carePlanId: text('care_plan_id')
      .notNull()
      .references(() => carePlans.id),
    // Nulo no diagnóstico digitado à mão ou do catálogo da clínica sem código (#954).
    diagnosisCode: text('diagnosis_code'),
    // Título (cifrado) gravado no plano quando vem do catálogo da clínica ou é digitado à mão (#954).
    diagnosisLabel: text('diagnosis_label'),
    type: text('type').notNull(),
    // Etiologia ("relacionado a").
    relatedFactors: text('related_factors'),
    // Sinais/sintomas ("evidenciado por") — ausente em diagnóstico de risco.
    definingCharacteristics: text('defining_characteristics'),
    // Cuidados para paciente e família (cifrado), copiados do catálogo e ajustáveis (PRO-RN-55).
    familyCare: text('family_care'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_care_plan_diagnoses_plan').on(table.carePlanId),
    index('idx_care_plan_diagnoses_clinic').on(table.clinicId),
  ],
);

export const carePlanOutcomes = pgTable(
  'care_plan_outcomes',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    carePlanId: text('care_plan_id')
      .notNull()
      .references(() => carePlans.id),
    outcomeCode: text('outcome_code').notNull(),
    baselineScore: integer('baseline_score').notNull(),
    targetScore: integer('target_score').notNull(),
    deadline: timestamp('deadline', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_care_plan_outcomes_plan').on(table.carePlanId),
    check(
      'chk_care_plan_outcomes_baseline_score',
      sql`${table.baselineScore} BETWEEN 1 AND 5`,
    ),
    check(
      'chk_care_plan_outcomes_target_score',
      sql`${table.targetScore} BETWEEN 1 AND 5`,
    ),
    index('idx_care_plan_outcomes_clinic').on(table.clinicId),
  ],
);

export const carePlanInterventions = pgTable(
  'care_plan_interventions',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    carePlanId: text('care_plan_id')
      .notNull()
      .references(() => carePlans.id),
    interventionCode: text('intervention_code').notNull(),
    frequency: text('frequency').notNull(),
    priority: text('priority').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_care_plan_interventions_plan').on(table.carePlanId),
    index('idx_care_plan_interventions_clinic').on(table.clinicId),
  ],
);

// Receituário de enfermagem emitido (#956, ADR-116): conteúdo congelado na emissão, cifrado
// como um JSON só. `content` nulo = anonimizado pela retenção (o número e a data ficam).
export const nursingPrescriptions = pgTable(
  'nursing_prescriptions',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    carePlanId: text('care_plan_id')
      .notNull()
      .references(() => carePlans.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    issuedBy: text('issued_by').notNull(),
    content: text('content'),
    issuedAt: timestamp('issued_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_nursing_prescriptions_plan').on(
      table.carePlanId,
      table.issuedAt,
    ),
    index('idx_nursing_prescriptions_patient').on(
      table.clinicId,
      table.patientId,
    ),
    // Alvo da chave composta de `prescription_signatures` (#958, mesmo padrão do ADR-110).
    uniqueIndex('uq_nursing_prescriptions_id_clinic').on(
      table.id,
      table.clinicId,
    ),
  ],
);

/**
 * Assinatura ICP-Brasil do receituário (#958, ADR-119). Uma por receituário
 * (a chave é o próprio receituário). O PDF assinado e o Subject do certificado
 * (que traz o CPF da signatária) vão cifrados com a chave de dados (ADR-006):
 * o volume do servidor não tem cifra de disco (ADR-015). A retenção zera o PDF
 * e tira o CPF do Subject (EQP-RN-08); número, datas e hashes ficam.
 */
export const prescriptionSignatures = pgTable(
  'prescription_signatures',
  {
    prescriptionId: text('prescription_id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    signedBy: text('signed_by').notNull(),
    signedPdf: text('signed_pdf'),
    signedPdfSha256: text('signed_pdf_sha256').notNull(),
    signerCertSubject: text('signer_cert_subject').notNull(),
    signerCertSerial: text('signer_cert_serial').notNull(),
    signerCertIssuer: text('signer_cert_issuer').notNull(),
    signaturePolicy: text('signature_policy').notNull(),
    pscProvider: text('psc_provider').notNull(),
    signedAt: timestamp('signed_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    tsaTimestampAt: timestamp('tsa_timestamp_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    index('idx_prescription_signatures_clinic').on(
      table.clinicId,
      table.signedAt,
    ),
    // Chave composta com a empresa: a assinatura não aponta para receituário de
    // outra empresa (a FK do Postgres não passa pela RLS).
    foreignKey({
      name: 'fk_prescription_signatures_prescription_clinic',
      columns: [table.prescriptionId, table.clinicId],
      foreignColumns: [nursingPrescriptions.id, nursingPrescriptions.clinicId],
    }),
  ],
);

/**
 * Registro do curativo em etapas (#963, T1). As etapas vão cifradas num JSON
 * só (`content`), como o receituário (ADR-116): é dado de saúde e nunca é
 * consultado por partes. Grava uma vez; corrigir é registrar outro.
 */
export const dressingRecords = pgTable(
  'dressing_records',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    appointmentId: text('appointment_id')
      .notNull()
      .references(() => appointments.id),
    conditionId: text('condition_id').references(() => clinicalConditions.id),
    professionalId: text('professional_id').references(() => professionals.id),
    content: text('content'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_dressing_records_appointment').on(table.appointmentId),
    uniqueIndex('uq_dressing_records_id_clinic').on(table.id, table.clinicId),
    index('idx_dressing_records_patient').on(
      table.clinicId,
      table.patientId,
      table.createdAt,
    ),
  ],
);

// Insumos usados em cada etapa do curativo (#963, T2). Sem texto clínico, como
// o movimento de estoque da consulta: não é cifrado e fica na anonimização.
export const dressingRecordItems = pgTable(
  'dressing_record_items',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    dressingRecordId: text('dressing_record_id').notNull(),
    position: integer('position').notNull(),
    role: text('role').notNull(),
    supplyId: text('supply_id').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (table) => [
    // Chaves compostas com a empresa: o item não aponta para curativo nem insumo
    // de outra empresa (a FK do Postgres não passa pela RLS).
    foreignKey({
      name: 'fk_dressing_record_items_record_clinic',
      columns: [table.dressingRecordId, table.clinicId],
      foreignColumns: [dressingRecords.id, dressingRecords.clinicId],
    }),
    foreignKey({
      name: 'fk_dressing_record_items_supply_clinic',
      columns: [table.supplyId, table.clinicId],
      foreignColumns: [supplies.id, supplies.clinicId],
    }),
    index('idx_dressing_record_items_record').on(
      table.dressingRecordId,
      table.position,
    ),
    index('idx_dressing_record_items_supply').on(table.supplyId),
    // Índice líder em clinic_id: a política de RLS filtra toda consulta por ele.
    index('idx_dressing_record_items_clinic').on(table.clinicId),
  ],
);

// Reavaliação de resultado NOC — append-only (integridade de prontuário).
export const outcomeEvaluations = pgTable(
  'outcome_evaluations',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    outcomeId: text('outcome_id')
      .notNull()
      .references(() => carePlanOutcomes.id),
    score: integer('score').notNull(),
    professionalId: text('professional_id').references(() => professionals.id),
    notes: text('notes'),
    evaluatedAt: timestamp('evaluated_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_outcome_evaluations_outcome').on(table.outcomeId),
    check('chk_outcome_evaluations_score', sql`${table.score} BETWEEN 1 AND 5`),
    index('idx_outcome_evaluations_clinic').on(table.clinicId),
  ],
);

// Execução de intervenção NIC prescrita — append-only.
export const interventionRecords = pgTable(
  'intervention_records',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    interventionId: text('intervention_id')
      .notNull()
      .references(() => carePlanInterventions.id),
    professionalId: text('professional_id').references(() => professionals.id),
    notes: text('notes'),
    performedAt: timestamp('performed_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('idx_intervention_records_intervention').on(table.interventionId),
    index('idx_intervention_records_clinic').on(table.clinicId),
  ],
);

/**
 * Vínculo Profissional↔Paciente (R4, RBAC-17..21) — nunca revogado uma vez
 * criado. Concedido por: cadastro do paciente pelo Profissional, criação de
 * agendamento ou de nota de evolução com esse profissional.
 */
export const professionalPatientLinks = pgTable(
  'professional_patient_links',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    professionalId: text('professional_id')
      .notNull()
      .references(() => professionals.id),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    uniqueIndex('uq_professional_patient_links').on(
      table.professionalId,
      table.patientId,
    ),
    index('idx_professional_patient_links_professional').on(
      table.professionalId,
    ),
    index('idx_professional_patient_links_clinic').on(table.clinicId),
  ],
);

/**
 * Livro de repasses: fechamento mensal por profissional (um por mês). O valor
 * de cada item é congelado no pagamento — mudar a regra depois não recalcula
 * o que já foi pago.
 */
export const commissionPayouts = pgTable(
  'commission_payouts',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    professionalId: text('professional_id')
      .notNull()
      .references(() => professionals.id),
    // Mês fechado (YYYY-MM): paga o que foi liberado até o fim dele.
    period: text('period').notNull(),
    totalCents: integer('total_cents').notNull(),
    paidAt: timestamp('paid_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    paymentMethod: text('payment_method').notNull(),
    notes: text('notes'),
    // Regra vigente no fechamento (retrato para o comprovante) — mudar a regra
    // do profissional depois não altera o que o documento mostra.
    ruleKind: text('rule_kind'),
    ruleValue: integer('rule_value'),
    // `active` | `cancelled`: repasse registrado por engano é cancelado, nunca
    // apagado — a trilha continua, as sessões voltam ao saldo.
    status: text('status').notNull().default('active'),
    cancelledAt: timestamp('cancelled_at', {
      withTimezone: true,
      mode: 'date',
    }),
    cancelledBy: text('cancelled_by'),
    cancelReason: text('cancel_reason'),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    // Um fechamento ATIVO por profissional/mês — cancelado libera o refechamento.
    uniqueIndex('uq_commission_payouts_active_period')
      .on(table.clinicId, table.professionalId, table.period)
      .where(sql`${table.status} = 'active'`),
    index('idx_commission_payouts_professional').on(table.professionalId),
    index('idx_commission_payouts_clinic').on(table.clinicId),
  ],
);

export const commissionPayoutItems = pgTable(
  'commission_payout_items',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    payoutId: text('payout_id')
      .notNull()
      .references(() => commissionPayouts.id),
    professionalId: text('professional_id')
      .notNull()
      .references(() => professionals.id),
    appointmentId: text('appointment_id').notNull(),
    // `session` = repasse da sessão; `reversal` = estorno de sessão já paga
    // cuja fatura foi cancelada depois (valor negativo).
    kind: text('kind').notNull(),
    procedure: text('procedure').notNull(),
    sessionDate: timestamp('session_date', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    baseCents: integer('base_cents').notNull(),
    commissionCents: integer('commission_cents').notNull(),
    // Falso quando o repasse foi cancelado: a sessão volta ao saldo a pagar.
    active: boolean('active').notNull().default(true),
  },
  (table) => [
    // Uma sessão é paga no máximo uma vez entre os repasses ativos (e
    // estornada no máximo uma vez).
    uniqueIndex('uq_commission_payout_items_active_appointment')
      .on(table.appointmentId, table.kind)
      .where(sql`${table.active}`),
    index('idx_commission_payout_items_payout').on(table.payoutId),
    index('idx_commission_payout_items_professional').on(table.professionalId),
    index('idx_commission_payout_items_clinic').on(table.clinicId),
  ],
);

/**
 * Janelas de rate limit compartilhadas entre réplicas (issue #77): limites
 * por IP ou por clínica e o teto diário do canal de e-mail compartilhado
 * (ADR-125). Tabela de sistema, sem `clinic_id`: a chave é `<limite>:<sujeito>`.
 */
export const rateLimitWindows = pgTable(
  'rate_limit_windows',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    resetAt: timestamp('reset_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [index('idx_rate_limit_windows_reset_at').on(table.resetAt)],
);

/**
 * Canal de comunicação de uma clínica (C1, ADR-011): a credencial com que os
 * e-mails dela saem. Sem linha, vale o canal compartilhado, se ligado (ADR-125);
 * senão, a clínica não envia. A chave fica cifrada com a chave de dados (ADR-006) e nunca
 * volta por API; `secret_last4` é o que a tela mostra.
 */
export const clinicChannels = pgTable(
  'clinic_channels',
  {
    id: text('id').primaryKey(),
    clinicId: text('clinic_id')
      .notNull()
      .references(() => clinics.id),
    channel: text('channel').notNull(),
    provider: text('provider').notNull(),
    sender: text('sender').notNull(),
    encryptedSecret: text('encrypted_secret').notNull(),
    secretLast4: text('secret_last4').notNull(),
    lastStatus: text('last_status'),
    lastStatusAt: timestamp('last_status_at', {
      withTimezone: true,
      mode: 'date',
    }),
    lastError: text('last_error'),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    updatedBy: text('updated_by').notNull(),
  },
  (table) => [
    // Um canal de cada tipo por clínica; o upsert do repositório usa este alvo.
    uniqueIndex('uq_clinic_channels_clinic_channel').on(
      table.clinicId,
      table.channel,
    ),
    check('clinic_channels_channel_check', sql`${table.channel} IN ('email')`),
    check(
      'clinic_channels_provider_check',
      sql`${table.provider} IN ('resend')`,
    ),
    check(
      'clinic_channels_last_status_check',
      sql`${table.lastStatus} IS NULL OR ${table.lastStatus} IN ('ok', 'failed')`,
    ),
  ],
);

/**
 * Última execução de cada job agendado (#212): sem empresa, de plataforma. O
 * alerta "lembretes sem rodar há 26 h" lê daqui. A migração grava a linha
 * dos lembretes com a hora dela: a contagem começa na migração.
 */
export const jobRuns = pgTable('job_runs', {
  job: text('job').primaryKey(),
  lastRunAt: timestamp('last_run_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
});

/**
 * Releases implantadas (ADR-066): uma linha por versão semver, gravada de forma idempotente no
 * boot de cada implantação. Tabela de plataforma, sem empresa; `notes` é texto curto e nunca
 * leva dado de paciente.
 */
export const appReleases = pgTable('app_releases', {
  id: text('id').primaryKey(),
  version: text('version').notNull().unique(),
  gitSha: text('git_sha'),
  releasedAt: timestamp('released_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
  notes: text('notes'),
});

/**
 * Pedidos de acesso de quem ainda não é cliente (DEV-274, ADR-126). O
 * `clinic_id` é nulo até a aprovação, então a política do RLS esconde o pedido
 * de toda empresa e só o escopo de sistema o lê. E-mail, CPF, telefone e
 * observação ficam cifrados; `email_hash` é o índice cego do e-mail.
 */
export const accessRequests = pgTable(
  'access_requests',
  {
    id: text('id').primaryKey(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    emailHash: text('email_hash').notNull(),
    registry: text('registry').notNull(),
    status: text('status').notNull(),
    cpf: text('cpf'),
    phone: text('phone'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    confirmedAt: timestamp('confirmed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    decidedAt: timestamp('decided_at', { withTimezone: true, mode: 'date' }),
    decidedBy: text('decided_by'),
    /** Empresa criada na aprovação. */
    clinicId: text('clinic_id').references(() => clinics.id),
    refusalNote: text('refusal_note'),
    /** SHA-256 do link que confirma o e-mail; some na confirmação. */
    confirmationHash: text('confirmation_hash'),
    confirmationExpiresAt: timestamp('confirmation_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    // Um pedido aberto por e-mail: dois envios simultâneos não viram dois pedidos.
    uniqueIndex('uq_access_requests_open_email')
      .on(table.emailHash)
      .where(sql`${table.status} IN ('pending', 'confirmed')`),
    uniqueIndex('uq_access_requests_confirmation').on(table.confirmationHash),
    index('idx_access_requests_status').on(table.status, table.createdAt),
    index('idx_access_requests_clinic').on(table.clinicId),
    check(
      'access_requests_status_check',
      sql`${table.status} IN ('pending', 'confirmed', 'approved', 'refused')`,
    ),
    // CPF e telefone só existem enquanto o pedido espera decisão.
    check(
      'access_requests_contact_check',
      sql`(${table.status} = 'confirmed') = (${table.cpf} IS NOT NULL) AND (${table.status} = 'confirmed') = (${table.phone} IS NOT NULL)`,
    ),
  ],
);
