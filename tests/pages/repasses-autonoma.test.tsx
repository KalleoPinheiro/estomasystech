import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import PayoutsPage from '@/app/(staff)/repasses/page';
import { Invoice } from '@/domain/billing/invoice';
import type { Professional } from '@/domain/professional/professional';
import { Money } from '@/domain/shared/money';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import * as monthSummary from '@/lib/server/data/month-summary';
import {
  buildPatient,
  buildProfessional,
  buildUserAccount,
} from '../support/builders';
import { ensureClinic } from '../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const current = vi.hoisted(() => ({ session: null as unknown }));

vi.mock('@/lib/server/session', () => ({
  requireStaffPageFor: async () => current.session,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/app/(staff)/repasses/payout-actions', () => ({
  closePayout: vi.fn(),
  cancelPayout: vi.fn(),
}));

const openPayouts = async (month?: string) =>
  renderToStaticMarkup(
    await PayoutsPage({ searchParams: Promise.resolve({ month }) }),
  ).replace(/\u00a0/g, ' ');

const signIn = (
  clinicId: string,
  email: string,
  overrides: Partial<Session> = {},
) => {
  current.session = {
    role: 'company_admin',
    subject: email,
    clinicId,
    professionalId: null,
    ...overrides,
  };
};

/** Empresa própria do cenário: uma profissional, a conta Admin e duas faturas do mês. */
const seedClinic = async (clinicId: string, linked: boolean) => {
  await ensureClinic(clinicId);
  const repos = await getRepositories(clinicScope(clinicId));
  const professional = buildProfessional({ fullName: `Enf. ${clinicId}` });
  await repos.professionals.save(professional);
  const email = `admin@${clinicId}.test`;
  await repos.userAccounts.save(
    buildUserAccount({
      email,
      clinicId,
      professionalId: linked ? professional.id : null,
    }),
  );
  const patient = buildPatient();
  await repos.patients.save(patient);
  const bill = (cents: number) =>
    Invoice.create({
      patientId: patient.id,
      description: 'Curativo',
      amount: Money.fromCents(cents),
    });
  await repos.invoices.save(bill(12_000).markPaid('pix'));
  await repos.invoices.save(bill(7_000));
  return { repos, professional, email };
};

describe('Feature: Repasses para quem atende sozinha (DEV-268)', () => {
  const SOLO = 'clinica-solo-268';
  let solo: Awaited<ReturnType<typeof seedClinic>>;
  let second: Professional;

  beforeAll(async () => {
    solo = await seedClinic(SOLO, true);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Dada a única profissional ativa ligada à conta Admin, Quando abre, Então vê primeiro o que recebeu e o que falta receber', async () => {
    signIn(SOLO, solo.email);

    const html = await openPayouts();

    expect(html).toContain('Seu resultado em');
    expect(html).toMatch(
      /Recebido das faturas de [^<]+<\/p><p[^>]*>R\$ 120,00/,
    );
    expect(html).toMatch(
      /Falta receber das faturas de [^<]+<\/p><p[^>]*>R\$ 70,00/,
    );
    expect(html.indexOf('Seu resultado em')).toBeLessThan(
      html.indexOf('Ver fechamento e histórico de repasses'),
    );
    expect(html).toContain('Repasses registrados');
  });

  it('Dada a fatura emitida em um mês e paga no seguinte, Quando abre cada mês, Então o valor conta no mês da emissão e a tela diz isso', async () => {
    const clinicId = 'clinica-virada-268';
    const { repos, email } = await seedClinic(clinicId, true);
    const patient = buildPatient();
    await repos.patients.save(patient);
    await repos.invoices.save(
      Invoice.restore({
        id: '26800000-0000-4000-8000-000000000001',
        patientId: patient.id,
        description: 'Curativo',
        amount: Money.fromCents(15_000),
        status: 'pending',
        issuedAt: new Date('2020-12-20T15:00:00.000Z'),
        paidAt: null,
        paymentMethod: null,
      }).markPaid('pix', new Date('2021-01-05T15:00:00.000Z')),
    );
    signIn(clinicId, email);

    const issued = await openPayouts('2020-12');
    const paid = await openPayouts('2021-01');

    expect(issued).toMatch(
      /Recebido das faturas de dezembro de 2020<\/p><p[^>]*>R\$ 150,00/,
    );
    expect(paid).toMatch(
      /Recebido das faturas de janeiro de 2021<\/p><p[^>]*>R\$ 0,00/,
    );
    expect(issued).toContain(
      'Conta pelo mês em que a fatura foi emitida, não pelo dia do pagamento.',
    );
  });

  it('Dada a profissional sem regra de repasse, Quando abre o quadro, Então ele explica o valor zerado', async () => {
    signIn(SOLO, solo.email);

    expect(await openPayouts()).toContain(
      'Profissional sem regra de repasse fica com valor zerado',
    );
  });

  it('Dada falha ao somar o mês, Quando abre, Então avisa o erro e mantém o quadro de repasses', async () => {
    signIn(SOLO, solo.email);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(monthSummary, 'buildMonthSummary').mockRejectedValue(
      new Error('falhou'),
    );

    const html = await openPayouts();

    expect(html).not.toContain('Seu resultado em');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Repasses registrados');
  });

  it('Dada a própria profissional com papel de Profissional, Quando abre, Então vê o extrato dela, sem o resultado da empresa', async () => {
    signIn(SOLO, 'prof@solo.test', {
      role: 'profissional',
      professionalId: solo.professional.id,
    });

    const html = await openPayouts();

    expect(html).toContain('Meus repasses');
    expect(html).not.toContain('Seu resultado em');
    expect(html).toContain('Seu cadastro não tem regra de repasse');
  });

  it('Dada a única profissional sem ligação com a conta Admin, Quando abre, Então mantém a visão da clínica', async () => {
    const other = await seedClinic('clinica-sem-vinculo-268', false);
    signIn('clinica-sem-vinculo-268', other.email);

    expect(await openPayouts()).not.toContain('Seu resultado em');
  });

  it('Dada uma segunda profissional, Quando ela está ativa, Então volta a visão da clínica; inativada, o resultado reaparece', async () => {
    second = buildProfessional({ fullName: 'Enf. Segunda' });
    await solo.repos.professionals.save(second);
    signIn(SOLO, solo.email);
    expect(await openPayouts()).not.toContain('Seu resultado em');

    await solo.repos.professionals.save(second.deactivate());
    expect(await openPayouts()).toContain('Seu resultado em');
  });
});
