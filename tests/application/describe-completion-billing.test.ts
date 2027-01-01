import { beforeEach, describe, expect, it } from 'vitest';
import { CompleteAppointment } from '@/application/appointments/complete-appointment';
import { DescribeCompletionBilling } from '@/application/appointments/describe-completion-billing';
import { SessionPackage } from '@/domain/billing/package';
import { Money } from '@/domain/shared/money';
import { InMemoryAppointmentRepository } from '@/infrastructure/persistence/in-memory/in-memory-appointment-repository';
import { InMemoryInvoiceRepository } from '@/infrastructure/persistence/in-memory/in-memory-invoice-repository';
import { InMemorySessionPackageRepository } from '@/infrastructure/persistence/in-memory/in-memory-package-repository';
import { buildAppointment } from '../support/builders';

describe('Feature: cobrança gerada ao concluir a consulta (DEV-268)', () => {
  let appointments: InMemoryAppointmentRepository;
  let invoices: InMemoryInvoiceRepository;
  let packages: InMemorySessionPackageRepository;

  beforeEach(() => {
    appointments = new InMemoryAppointmentRepository();
    invoices = new InMemoryInvoiceRepository();
    packages = new InMemorySessionPackageRepository();
  });

  const complete = async (
    priceCents: number,
    procedureId: string | null = null,
  ) => {
    const appointment = buildAppointment({
      patientId: 'patient-1',
      procedureId,
      price: Money.fromCents(priceCents),
    });
    await appointments.save(appointment);
    return new CompleteAppointment(
      appointments,
      invoices,
      undefined,
      packages,
    ).execute({ id: appointment.id });
  };

  const describeBilling = (completed: Awaited<ReturnType<typeof complete>>) =>
    new DescribeCompletionBilling(invoices, packages).execute(completed);

  const invoiceOf = async (appointmentId: string) => {
    const invoice = await invoices.findByAppointmentId(appointmentId);
    if (!invoice) throw new Error('A conclusão não gerou a fatura');
    return invoice;
  };

  it('Dada consulta com valor, Quando conclui, Então descreve a fatura pendente sem forma de pagamento', async () => {
    const completed = await complete(9_000);

    expect(await describeBilling(completed)).toEqual({
      kind: 'invoice',
      invoiceId: (await invoiceOf(completed.id)).id,
      status: 'pending',
      netAmountCents: 9_000,
      paidCents: 0,
      paymentMethod: null,
    });
  });

  it('Dada a fatura com desconto e quitada, Quando descreve, Então traz o valor líquido, o recebido e a forma', async () => {
    const completed = await complete(9_000);
    const invoice = await invoiceOf(completed.id);
    await invoices.save(
      invoice
        .applyDiscount(Money.fromCents(1_000), 'combinado')
        .markPaid('credit_card'),
    );

    expect(await describeBilling(completed)).toMatchObject({
      status: 'paid',
      netAmountCents: 8_000,
      paidCents: 8_000,
      paymentMethod: 'credit_card',
    });
  });

  it('Dados dois recebimentos parciais, Quando descreve, Então segue pendente com a forma do último', async () => {
    const completed = await complete(9_000);
    const invoice = await invoiceOf(completed.id);
    await invoices.save(
      invoice
        .registerPayment({ amount: Money.fromCents(2_000), method: 'cash' })
        .registerPayment({ amount: Money.fromCents(3_000), method: 'pix' }),
    );

    expect(await describeBilling(completed)).toMatchObject({
      status: 'pending',
      paidCents: 5_000,
      paymentMethod: 'pix',
    });
  });

  it('Dados três recebimentos parciais, Quando descreve, Então a forma é a do último, não a do segundo', async () => {
    const completed = await complete(9_000);
    const invoice = await invoiceOf(completed.id);
    const amount = Money.fromCents(1_000);
    await invoices.save(
      invoice
        .registerPayment({ amount, method: 'cash' })
        .registerPayment({ amount, method: 'pix' })
        .registerPayment({ amount, method: 'debit_card' }),
    );

    expect(await describeBilling(completed)).toMatchObject({
      paymentMethod: 'debit_card',
    });
  });

  it('Dada sessão coberta por plano de acompanhamento, Quando conclui, Então diz que o plano cobriu, sem fatura', async () => {
    await packages.save(
      SessionPackage.create({
        patientId: 'patient-1',
        procedureId: 'proc-1',
        totalSessions: 2,
        priceCents: 15_000,
      }),
    );

    const completed = await complete(9_000, 'proc-1');

    expect(await describeBilling(completed)).toEqual({
      kind: 'package',
      priceCents: 9_000,
    });
  });

  it('Dada consulta de valor zero sem plano, Quando conclui, Então descreve como pro bono', async () => {
    expect(await describeBilling(await complete(0))).toEqual({
      kind: 'pro_bono',
    });
  });
});
