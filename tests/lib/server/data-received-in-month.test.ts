import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Invoice } from '@/domain/billing/invoice';
import { Money } from '@/domain/shared/money';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { getReceivedInMonthFor } from '@/lib/server/data/solo-result';
import { buildPatient } from '../../support/builders';
import { ensureClinic } from '../../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const CLINIC = 'clinica-recebido-272';
const OTHER = 'clinica-vizinha-272';

const received = (period: string, clinicId = CLINIC) =>
  getReceivedInMonthFor(
    {
      role: 'company_admin',
      subject: 'admin@recebido-272.test',
      clinicId,
      professionalId: null,
    } as Session,
    period,
  );

/** Fatura de 20/12/2030 com os recebimentos dados, em centavos e instante. */
const seed = async (
  clinicId: string,
  payments: [number, string][],
  status: 'pending' | 'cancelled' = 'pending',
) => {
  await ensureClinic(clinicId);
  const repos = await getRepositories(clinicScope(clinicId));
  const patient = buildPatient();
  await repos.patients.save(patient);
  await repos.invoices.save(
    Invoice.restore({
      id: crypto.randomUUID(),
      patientId: patient.id,
      description: 'Curativo',
      amount: Money.fromCents(100_000),
      status,
      issuedAt: new Date('2030-12-20T15:00:00.000Z'),
      paidAt: null,
      paymentMethod: null,
      payments: payments.map(([cents, paidAt]) => ({
        id: crypto.randomUUID(),
        amount: Money.fromCents(cents),
        method: 'pix',
        paidAt: new Date(paidAt),
      })),
    }),
  );
};

describe('Feature: recebido pelo dia do pagamento (DEV-272)', () => {
  beforeAll(async () => {
    vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
    await seed(CLINIC, [
      [1_000, '2030-12-21T15:00:00.000Z'],
      // 31/12 às 23h30 em São Paulo, já janeiro em UTC.
      [200, '2031-01-01T02:30:00.000Z'],
      // Primeiro instante de janeiro em São Paulo.
      [30, '2031-01-01T03:00:00.000Z'],
    ]);
    await seed(CLINIC, [
      [4, '2031-01-15T15:00:00.000Z'],
      [50_000, '2031-02-01T03:00:00.000Z'],
    ]);
    await seed(CLINIC, [[9_999, '2031-01-15T15:00:00.000Z']], 'cancelled');
    await seed(OTHER, [[7, '2031-01-15T15:00:00.000Z']]);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('Dados recebimentos parciais em meses diferentes, Quando soma, Então cada um conta no mês em que foi pago, no fuso da clínica', async () => {
    expect(await received('2030-12')).toBe(1_200);
    expect(await received('2031-01')).toBe(34);
    expect(await received('2031-02')).toBe(50_000);
  });

  it('Dado mês sem recebimento, Quando soma, Então é zero', async () => {
    expect(await received('2031-03')).toBe(0);
  });

  it('Dada outra empresa, Quando soma, Então só vê os recebimentos dela', async () => {
    expect(await received('2031-01', OTHER)).toBe(7);
  });
});
