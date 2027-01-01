import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeAppointment } from '@/app/(staff)/agenda/agenda-actions';
import { Money } from '@/domain/shared/money';
import { getRepositories } from '@/infrastructure/container';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { clinicScope } from '@/lib/auth/tenant-scope';
import { buildAppointment, buildPatient } from '../support/builders';
import { CLINIC_A_ID, ensureTestClinics } from '../support/clinics';
import { sessionToken } from '../support/session';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

const cookieStore = { value: undefined as string | undefined };

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE && cookieStore.value !== undefined
        ? { name, value: cookieStore.value }
        : undefined,
  }),
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn(), forbidden: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/calendar-sync', () => ({ scheduleCalendarSync: vi.fn() }));

const signIn = (role: Parameters<typeof sessionToken>[0]) => {
  cookieStore.value = sessionToken(
    role,
    `${role}@clinica.com`,
    undefined,
    CLINIC_A_ID,
    null,
  );
};

const seed = async (priceCents: number) => {
  const repos = await getRepositories(clinicScope(CLINIC_A_ID));
  const patient = buildPatient();
  await repos.patients.save(patient);
  const appointment = buildAppointment({
    patientId: patient.id,
    price: Money.fromCents(priceCents),
  });
  await repos.appointments.save(appointment);
  return { repos, id: appointment.id };
};

describe('Feature: a conclusão devolve a cobrança (DEV-268)', () => {
  beforeEach(ensureTestClinics);

  it('Dada a atendente, Quando conclui, Então recebe a cobrança gerada, sem atalho para o Faturamento', async () => {
    signIn('atendente');
    const { repos, id } = await seed(9_000);

    const result = await completeAppointment({ id });

    const invoice = await repos.invoices.findByAppointmentId(id);
    expect(result.data).toMatchObject({
      canOpenBilling: false,
      billing: {
        kind: 'invoice',
        invoiceId: invoice?.id,
        status: 'pending',
        netAmountCents: 9_000,
        paymentMethod: null,
      },
    });
  });

  it('Dada a consulta já concluída e paga, Quando a atendente repete a conclusão, Então não recebe dado de pagamento', async () => {
    signIn('atendente');
    const { repos, id } = await seed(9_000);
    await completeAppointment({ id });
    const invoice = await repos.invoices.findByAppointmentId(id);
    if (!invoice) throw new Error('A conclusão não gerou a fatura');
    await repos.invoices.save(invoice.markPaid('pix'));

    const repeated = await completeAppointment({ id });

    expect(repeated.success).toBe(true);
    expect(repeated.data?.billing).toBeNull();
  });

  it('Dada a mesma repetição, Quando é o Admin, Então vê a fatura paga e a forma, com atalho para o Faturamento', async () => {
    signIn('company_admin');
    const { repos, id } = await seed(9_000);
    await completeAppointment({ id });
    const invoice = await repos.invoices.findByAppointmentId(id);
    if (!invoice) throw new Error('A conclusão não gerou a fatura');
    await repos.invoices.save(invoice.markPaid('pix'));

    const repeated = await completeAppointment({ id });

    expect(repeated.data).toMatchObject({
      canOpenBilling: true,
      billing: { kind: 'invoice', status: 'paid', paymentMethod: 'pix' },
    });
  });

  it('Dada consulta pro bono, Quando conclui, Então a resposta diz que não há fatura', async () => {
    signIn('atendente');
    const { id } = await seed(0);

    expect((await completeAppointment({ id })).data?.billing).toEqual({
      kind: 'pro_bono',
    });
  });
});
