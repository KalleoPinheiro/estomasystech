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

const openPayouts = async () =>
  renderToStaticMarkup(await PayoutsPage()).replace(/\u00a0/g, ' ');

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
    expect(html).toMatch(/Você recebeu<\/p><p[^>]*>R\$ 120,00/);
    expect(html).toMatch(/Falta receber<\/p><p[^>]*>R\$ 70,00/);
    expect(html.indexOf('Seu resultado em')).toBeLessThan(
      html.indexOf('Ver fechamento e histórico de repasses'),
    );
    expect(html).toContain('Repasses registrados');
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
