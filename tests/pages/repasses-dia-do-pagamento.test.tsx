import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import PayoutsPage from '@/app/(staff)/repasses/page';
import { Invoice } from '@/domain/billing/invoice';
import { Money } from '@/domain/shared/money';
import { getRepositories } from '@/infrastructure/container';
import { clinicScope } from '@/lib/auth/tenant-scope';
import {
  buildPatient,
  buildProfessional,
  buildUserAccount,
} from '../support/builders';
import { ensureClinic } from '../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const CLINIC = 'clinica-dia-do-pagamento-272';
const EMAIL = 'admin@dia-do-pagamento-272.test';

vi.mock('@/lib/server/session', () => ({
  requireStaffPageFor: async () => ({
    role: 'company_admin',
    subject: 'admin@dia-do-pagamento-272.test',
    clinicId: 'clinica-dia-do-pagamento-272',
    professionalId: null,
  }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/app/(staff)/repasses/payout-actions', () => ({
  closePayout: vi.fn(),
  cancelPayout: vi.fn(),
}));

const openPayouts = async (month: string) =>
  renderToStaticMarkup(
    await PayoutsPage({ searchParams: Promise.resolve({ month }) }),
  ).replace(/\u00a0/g, ' ');

const byPayment = (month: string, value: string) =>
  new RegExp(
    `Recebido em ${month}, pelo dia do pagamento</p><p[^>]*>${value.replace('$', '\\$')}<`,
  );

describe('Feature: Repasses de quem atende sozinha, pelo dia do pagamento (DEV-272)', () => {
  beforeAll(async () => {
    await ensureClinic(CLINIC);
    const repos = await getRepositories(clinicScope(CLINIC));
    const professional = buildProfessional({ fullName: 'Enf. Sintética' });
    await repos.professionals.save(professional);
    await repos.userAccounts.save(
      buildUserAccount({
        email: EMAIL,
        clinicId: CLINIC,
        professionalId: professional.id,
      }),
    );
    const patient = buildPatient();
    await repos.patients.save(patient);
    await repos.invoices.save(
      Invoice.restore({
        id: '27200000-0000-4000-8000-000000000001',
        patientId: patient.id,
        description: 'Curativo',
        amount: Money.fromCents(15_000),
        status: 'pending',
        issuedAt: new Date('2020-12-20T15:00:00.000Z'),
        paidAt: null,
        paymentMethod: null,
      }).markPaid('pix', new Date('2021-01-05T15:00:00.000Z')),
    );
  });

  it('Dada a fatura de dezembro paga em janeiro, Quando abre janeiro, Então o valor aparece pelo dia do pagamento', async () => {
    const january = await openPayouts('2021-01');

    expect(january).toMatch(byPayment('janeiro de 2021', 'R$ 150,00'));
    expect(january).toMatch(
      /Recebido das faturas de janeiro de 2021<\/p><p[^>]*>R\$ 0,00/,
    );
  });

  it('Dada a mesma fatura, Quando abre dezembro, Então o valor segue só na visão pelo mês da fatura', async () => {
    const december = await openPayouts('2020-12');

    expect(december).toMatch(byPayment('dezembro de 2020', 'R$ 0,00'));
    expect(december).toMatch(
      /Recebido das faturas de dezembro de 2020<\/p><p[^>]*>R\$ 150,00/,
    );
  });
});
