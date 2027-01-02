import { beforeEach, describe, expect, it } from 'vitest';
import { Invoice } from '@/domain/billing/invoice';
import { Money } from '@/domain/shared/money';
import { InMemoryInvoiceRepository } from '@/infrastructure/persistence/in-memory/in-memory-invoice-repository';
import {
  applyInvoiceAction,
  invoiceActionSchema,
} from '@/lib/server/invoice-actions';

describe('Feature: ano do pagamento digitado errado (DEV-275)', () => {
  let invoices: InMemoryInvoiceRepository;
  let id: string;

  beforeEach(async () => {
    invoices = new InMemoryInvoiceRepository();
    const invoice = Invoice.create({
      patientId: 'patient-1',
      description: 'Curativo',
      amount: Money.fromCents(8_000),
    });
    await invoices.save(invoice);
    id = invoice.id;
  });

  const act = (body: unknown) =>
    applyInvoiceAction(invoices, id, invoiceActionSchema.parse(body));

  describe.each([
    { action: 'pay', method: 'pix' },
    { action: 'pay_partial', amountCents: 3_000, method: 'pix' },
  ])('$action', (body) => {
    it('Dado 15/01/0202, Quando registra, Então recusa e nada é gravado', async () => {
      expect(() =>
        act({ ...body, paidAt: '0202-01-15T15:00:00.000Z' }),
      ).toThrow('A data do pagamento deve ser a partir de 01/01/2000');
      expect((await invoices.findById(id))?.payments).toEqual([]);
    });

    it('Dado um recebimento antigo de verdade, Quando registra, Então aceita', async () => {
      const paidAt = '2000-01-01T14:00:00.000Z';
      const updated = await act({ ...body, paidAt });
      expect(updated.payments[0].paidAt.toISOString()).toBe(paidAt);
    });
  });
});
