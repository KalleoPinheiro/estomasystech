import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import PayoutsPage from '@/app/(staff)/repasses/page';
import { CompleteAppointment } from '@/application/appointments/complete-appointment';
import { Money } from '@/domain/shared/money';
import { TimeSlot } from '@/domain/shared/time-slot';
import { getRepositories } from '@/infrastructure/container';
import type { Session } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import {
  buildAppointment,
  buildPatient,
  buildProfessional,
} from '../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const session = {
  role: 'company_admin',
  subject: 'admin-repasses@clinica.com',
  clinicId: CLINIC_A_ID,
  professionalId: null,
} as unknown as Session;

vi.mock('@/lib/server/session', () => ({
  requireStaffPageFor: async () => session,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/app/(staff)/repasses/payout-actions', () => ({
  closePayout: vi.fn(),
  cancelPayout: vi.fn(),
}));

/** O HTML que o servidor entrega, com os espaços rígidos da moeda normalizados. */
const openPayouts = async (month?: string) =>
  renderToStaticMarkup(
    await PayoutsPage({ searchParams: Promise.resolve({ month }) }),
  ).replace(/\u00a0/g, ' ');

/**
 * Caso da auditoria de 2027-01-01 (DEV-268): sessão concluída, faturada e paga
 * no mês corrente, e Repasses abria no mês anterior, zerado.
 */
describe('Feature: Repasses abre no mês atual (DEV-268)', () => {
  beforeAll(async () => {
    // Quarta-feira no meio do mês; só o relógio é falso, os temporizadores do banco seguem reais.
    vi.useFakeTimers({
      toFake: ['Date'],
      now: new Date('2033-03-16T15:00:00.000Z'),
    });
    await ensureTestClinics();
    const repos = await getRepositories(clinicScope(CLINIC_A_ID));
    const patient = buildPatient();
    const professional = buildProfessional({
      fullName: 'Dra. Repasse Atual',
      commissionPct: 40,
    });
    const appointment = buildAppointment({
      patientId: patient.id,
      professionalId: professional.id,
      price: Money.fromCents(9_000),
      slot: TimeSlot.create(
        new Date('2033-03-16T12:00:00.000Z'),
        new Date('2033-03-16T13:00:00.000Z'),
      ),
    });
    await repos.patients.save(patient);
    await repos.professionals.save(professional);
    await repos.appointments.save(appointment);
    await new CompleteAppointment(repos.appointments, repos.invoices).execute({
      id: appointment.id,
    });
    const invoice = await repos.invoices.findByAppointmentId(appointment.id);
    if (!invoice) throw new Error('A conclusão não gerou a fatura');
    await repos.invoices.save(invoice.markPaid('pix'));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it('Dada a fatura paga no mês corrente, Quando abre Repasses sem escolher o mês, Então mostra o mês atual com o valor da sessão', async () => {
    const html = await openPayouts();

    expect(html).toContain('Fechamento de Março de 2033');
    expect(html).toContain('R$ 36,00');
  });

  it('Dado o mês em andamento, Quando abre Repasses, Então explica que o fechamento vem depois e leva ao mês anterior', async () => {
    const html = await openPayouts();

    expect(html).toContain(
      'O fechamento fica disponível depois que o mês terminar.',
    );
    expect(html).toContain('href="/repasses?month=2033-02"');
    expect(html).toContain('Ir para Fevereiro de 2033');
  });

  it('Dado o mês anterior pedido na URL, Quando abre Repasses, Então respeita o mês e não traz a sessão do mês atual', async () => {
    const html = await openPayouts('2033-02');

    expect(html).toContain('Fechamento de Fevereiro de 2033');
    expect(html).not.toContain('R$ 36,00');
    expect(html).not.toContain('Ir para');
  });
});
