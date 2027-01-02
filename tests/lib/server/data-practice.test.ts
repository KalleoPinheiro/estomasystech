import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ClinicChannel } from '@/domain/clinic/clinic-channel';
import { ClinicalCondition } from '@/domain/clinical/clinical-condition';
import { ConditionPhoto } from '@/domain/clinical/condition-photo';
import { DataSubjectRequest } from '@/domain/patient/data-subject-request';
import type { Professional } from '@/domain/professional/professional';
import { DEFAULT_SCHEDULE_CONFIG } from '@/domain/scheduling/schedule-config';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { readFirstSteps } from '@/lib/server/data/first-steps';
import { buildSidebarIdentity } from '@/lib/server/data/identity';
import { getPractice, getSoloMode } from '@/lib/server/data/practice';
import {
  buildPatient,
  buildProcedure,
  buildProfessional,
  buildUserAccount,
} from '../../support/builders';
import { ensureClinic } from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const logged = vi.hoisted(() => vi.fn());
vi.mock('@/lib/log-error', () => ({ logError: logged }));

const triage = vi.hoisted(() => ({ fails: false }));
vi.mock('@/lib/server/data/triage', async (original) => {
  const real = await original<typeof import('@/lib/server/data/triage')>();
  return {
    ...real,
    countLinkedTriageQueue: async (session: Session) => {
      if (triage.fails) throw new Error('banco fora');
      return real.countLinkedTriageQueue(session);
    },
  };
});

const SOLO = 'clinica-sozinha-273';
const TEAM = 'clinica-equipe-273';
const EMAIL: Record<string, string> = {
  [SOLO]: 'admin@sozinha-273.test',
  [TEAM]: 'a@equipe-273.test',
};
const own: Record<string, Professional> = {
  [SOLO]: buildProfessional({ fullName: 'Enf. Sozinha' }),
  [TEAM]: buildProfessional({ fullName: 'Enf. Dona' }),
};

const sessionOf = (clinicId: string, overrides: Partial<Session> = {}) =>
  ({
    role: 'company_admin',
    subject: EMAIL[clinicId],
    clinicId,
    professionalId: null,
    ...overrides,
  }) as Session;

describe('Feature: modo de quem atende sozinha, lido no servidor (DEV-273)', () => {
  beforeAll(async () => {
    for (const clinicId of [SOLO, TEAM]) {
      await ensureClinic(clinicId);
      const repos = await getRepositories(clinicScope(clinicId));
      await repos.professionals.save(own[clinicId]);
      await repos.userAccounts.save(
        buildUserAccount({
          clinicId,
          email: EMAIL[clinicId],
          professionalId: own[clinicId].id,
        }),
      );
    }
    const team = await getRepositories(clinicScope(TEAM));
    await team.professionals.save(buildProfessional());
  });

  afterEach(() => {
    logged.mockClear();
    triage.fails = false;
  });

  it('Dada a única profissional ativa, Quando lê o modo, Então é solo e sem pendência', async () => {
    expect(await getPractice(sessionOf(SOLO))).toEqual({
      kind: 'solo',
      professionalId: own[SOLO].id,
      solo: { pendingTriage: 0, pendingDataRequests: 0 },
    });
  });

  it('Dada a empresa com duas profissionais ativas, Quando lê o modo, Então é equipe e o menu fica completo', async () => {
    expect(await getPractice(sessionOf(TEAM))).toEqual({
      kind: 'team',
      professionalId: own[TEAM].id,
    });
    expect(await getSoloMode(sessionOf(TEAM))).toBeNull();
    expect(await buildSidebarIdentity(sessionOf(TEAM))).not.toHaveProperty(
      'solo',
    );
  });

  it.each(['atendente', 'profissional'] as const)(
    'Dado o papel %s na empresa dela, Quando lê o modo, Então nada muda para ele',
    async (role) => {
      const session = sessionOf(SOLO, { role, professionalId: own[SOLO].id });
      expect(await getPractice(session)).toBeNull();
      expect(await getSoloMode(session)).toBeNull();
    },
  );

  it('Dada a conta Admin sem cadastro profissional, Quando lê o modo, Então é null', async () => {
    const session = sessionOf(SOLO, { subject: 'outra@sozinha-273.test' });
    expect(await getPractice(session)).toBeNull();
    expect(logged).not.toHaveBeenCalled();
  });

  it('Dada falha de leitura, Quando lê o modo, Então vai ao log e vale o menu completo', async () => {
    triage.fails = true;
    expect(await getPractice(sessionOf(SOLO))).toBeNull();
    expect(logged).toHaveBeenCalledWith(
      'Modo de quem atende sozinha: falha de leitura',
      expect.any(Error),
    );
  });

  it('Dada empresa sem nada configurado, Quando lê os primeiros passos, Então nenhum está pronto; e cada um se marca com o dado real', async () => {
    const session = sessionOf(SOLO);
    const repos = await getRepositories(clinicScope(SOLO));
    expect(await readFirstSteps(session)).toEqual({
      schedule: false,
      procedures: false,
      email: false,
    });

    await repos.scheduleConfig.save(DEFAULT_SCHEDULE_CONFIG);
    await repos.procedures.save(buildProcedure().deactivate());
    expect(await readFirstSteps(session)).toEqual({
      schedule: true,
      procedures: false,
      email: false,
    });

    await repos.procedures.save(buildProcedure());
    await repos.clinicChannels.save(
      ClinicChannel.configure({
        clinicId: SOLO,
        channel: 'email',
        provider: 'resend',
        sender: 'contato@sozinha-273.test',
        apiKey: 're_chave_sintetica_273',
        by: EMAIL[SOLO],
      }),
    );
    expect(await readFirstSteps(session)).toEqual({
      schedule: true,
      procedures: true,
      email: true,
    });
  });

  it('Dada foto e pedido do titular esperando, Quando lê a identidade, Então as contagens chegam ao menu', async () => {
    const repos = await getRepositories(clinicScope(SOLO));
    const patient = buildPatient();
    await repos.patients.save(patient);
    const condition = ClinicalCondition.create({
      patientId: patient.id,
      kind: 'wound',
      title: 'Ferida',
    });
    await repos.conditions.save(condition);
    for (const patientNote of ['primeira', 'segunda']) {
      await repos.conditionPhotos.save(
        ConditionPhoto.create({
          conditionId: condition.id,
          contentType: 'image/png',
          sizeBytes: 100,
          origin: 'patient',
          patientNote,
        }),
      );
    }
    await repos.dataSubjectRequests.save(
      DataSubjectRequest.create({
        patientId: patient.id,
        kind: 'correction',
        details: 'Corrigir telefone',
      }),
    );

    expect((await buildSidebarIdentity(sessionOf(SOLO))).solo).toEqual({
      pendingTriage: 2,
      pendingDataRequests: 1,
    });
  });
});
