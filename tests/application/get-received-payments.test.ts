import { describe, expect, it } from 'vitest';
import { GetReceivedPayments } from '@/application/billing/get-received-payments';
import { Invoice } from '@/domain/billing/invoice';
import { Money } from '@/domain/shared/money';
import { InMemoryInvoiceRepository } from '@/infrastructure/persistence/in-memory/in-memory-invoice-repository';

const invoiceOf = (cents: number) =>
  Invoice.create({
    patientId: 'patient-1',
    description: 'Curativo',
    amount: Money.fromCents(cents),
  });

describe('Feature: recebimentos do período (DEV-272)', () => {
  const from = new Date('2031-01-01T03:00:00.000Z');
  const to = new Date('2031-02-01T03:00:00.000Z');

  it('Dados recebimentos dentro e fora do período, Quando soma, Então conta do primeiro instante até antes do fim, parciais inclusive', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const receive = (invoice: Invoice, cents: number, paidAt: Date) =>
      invoice.registerPayment({
        amount: Money.fromCents(cents),
        method: 'pix',
        paidAt,
      });
    const before = new Date(from.getTime() - 1);
    await invoices.save(
      receive(receive(invoiceOf(1_000), 100, before), 20, from),
    );
    await invoices.save(
      receive(
        receive(invoiceOf(1_000), 3, new Date(to.getTime() - 1)),
        500,
        to,
      ),
    );
    await invoices.save(invoiceOf(9_000));

    expect(await new GetReceivedPayments(invoices).execute({ from, to })).toBe(
      23,
    );
  });

  it('Dada fatura cancelada com recebimento antigo, Quando soma, Então não conta', async () => {
    const invoices = new InMemoryInvoiceRepository();
    await invoices.save(
      Invoice.restore({
        id: 'cancelada',
        patientId: 'patient-1',
        description: 'Curativo',
        amount: Money.fromCents(1_000),
        status: 'cancelled',
        issuedAt: from,
        paidAt: null,
        paymentMethod: null,
        payments: [
          {
            id: 'recebimento',
            amount: Money.fromCents(1_000),
            method: 'pix',
            paidAt: from,
          },
        ],
      }),
    );

    expect(await new GetReceivedPayments(invoices).execute({ from, to })).toBe(
      0,
    );
  });
});
