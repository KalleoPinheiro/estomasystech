import { beforeAll, describe, expect, it } from 'vitest';
import { Invoice } from '@/domain/billing/invoice';
import { Money } from '@/domain/shared/money';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import type { PayoutsResponseDto } from '@/lib/dto';
import { getSoloResultFor } from '@/lib/server/data/solo-result';
import {
  buildPatient,
  buildProfessional,
  buildUserAccount,
} from '../../support/builders';
import { ensureClinic } from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const CLINIC = 'clinica-resultado-268';
const EMAIL = 'admin@resultado-268.test';
const UNLINKED = 'sem-vinculo@resultado-268.test';

const own = buildProfessional({ fullName: 'Enf. Resultado' });
const other = buildProfessional({ fullName: 'Enf. Outra' });

const sessionOf = (overrides: Partial<Session> = {}) =>
  ({
    role: 'company_admin',
    subject: EMAIL,
    clinicId: CLINIC,
    professionalId: null,
    ...overrides,
  }) as Session;

/** Só o que a função lê do quadro: o mês e quem está ativa. */
const payoutsOf = (...rows: { professionalId: string; active: boolean }[]) =>
  ({ period: '2031-05', rows }) as unknown as PayoutsResponseDto;

const row = (professional: { id: string }, active = true) => ({
  professionalId: professional.id,
  active,
});

describe('Feature: resultado do mês de quem atende sozinha (DEV-268)', () => {
  beforeAll(async () => {
    await ensureClinic(CLINIC);
    const repos = await getRepositories(clinicScope(CLINIC));
    await repos.professionals.save(own);
    const account = { clinicId: CLINIC };
    await repos.userAccounts.save(
      buildUserAccount({ ...account, email: EMAIL, professionalId: own.id }),
    );
    await repos.userAccounts.save(
      buildUserAccount({ ...account, email: UNLINKED, professionalId: null }),
    );
    const patient = buildPatient();
    await repos.patients.save(patient);
    const issued = (id: string, cents: number) =>
      Invoice.restore({
        id,
        patientId: patient.id,
        description: 'Curativo',
        amount: Money.fromCents(cents),
        status: 'pending',
        issuedAt: new Date('2031-05-10T15:00:00.000Z'),
        paidAt: null,
        paymentMethod: null,
      });
    await repos.invoices.save(
      issued('26800000-0000-4000-8000-000000000011', 12_000).markPaid('pix'),
    );
    await repos.invoices.save(
      issued('26800000-0000-4000-8000-000000000012', 7_000),
    );
  });

  it('Dada a única profissional ativa ligada à conta Admin, Quando lê o mês, Então traz o recebido e o que falta', async () => {
    expect(await getSoloResultFor(sessionOf(), payoutsOf(row(own)))).toEqual({
      receivedCents: 12_000,
      receivableCents: 7_000,
    });
  });

  it('Dada outra profissional inativa, Quando lê o mês, Então ela não conta', async () => {
    expect(
      await getSoloResultFor(
        sessionOf(),
        payoutsOf(row(other, false), row(own)),
      ),
    ).not.toBeNull();
  });

  it.each([
    ['duas ativas', sessionOf(), payoutsOf(row(own), row(other))],
    ['ninguém ativo', sessionOf(), payoutsOf(row(own, false))],
    [
      'a ativa não é a da conta',
      sessionOf(),
      payoutsOf(row(own, false), row(other)),
    ],
    [
      'conta Admin sem vínculo',
      sessionOf({ subject: UNLINKED }),
      payoutsOf(row(own)),
    ],
    [
      'papel sem visão da empresa',
      sessionOf({ role: 'atendente' }),
      payoutsOf(row(own)),
    ],
  ])(
    'Dado %s, Quando lê o mês, Então não há resultado individual',
    async (_case, session, payouts) => {
      expect(await getSoloResultFor(session, payouts)).toBeNull();
    },
  );
});
