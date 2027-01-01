import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Invoice } from '@/domain/billing/invoice';
import { Money } from '@/domain/shared/money';
import { InMemoryInvoiceRepository } from '@/infrastructure/persistence/in-memory/in-memory-invoice-repository';
import {
  applyInvoiceAction,
  INVOICE_AUDIT_DETAIL,
  invoiceActionSchema,
} from '@/lib/server/invoice-actions';

const NOW = new Date('2027-01-10T15:00:00.000Z');
const YESTERDAY = '2027-01-09T15:00:00.000Z';
const PAYER = { payerName: ' Ana Pagadora ', payerCpf: ' 529.982.247-25 ' };

describe('Feature: ações sobre a fatura com data do pagamento (DEV-272)', () => {
  let invoices: InMemoryInvoiceRepository;
  let id: string;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    invoices = new InMemoryInvoiceRepository();
    const invoice = Invoice.create({
      patientId: 'patient-1',
      description: 'Curativo',
      amount: Money.fromCents(10_000),
    });
    await invoices.save(invoice);
    id = invoice.id;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Passa pelo contrato de entrada, como a rota e a Server Action. */
  const act = (body: unknown) =>
    applyInvoiceAction(invoices, id, invoiceActionSchema.parse(body));

  it('Dada a data de ontem, Quando quita, Então o recebimento e a quitação ficam com essa data', async () => {
    const paid = await act({ action: 'pay', method: 'pix', paidAt: YESTERDAY });

    expect(paid.status).toBe('paid');
    expect(paid.paidAt?.toISOString()).toBe(YESTERDAY);
    expect(paid.payments[0].paidAt.toISOString()).toBe(YESTERDAY);
  });

  it('Dada a data de ontem, Quando recebe parte, Então o recebimento fica com essa data', async () => {
    const partial = await act({
      action: 'pay_partial',
      amountCents: 4_000,
      method: 'cash',
      paidAt: YESTERDAY,
    });

    expect(partial.status).toBe('pending');
    expect(partial.payments[0]).toMatchObject({ method: 'cash' });
    expect(partial.payments[0].paidAt.toISOString()).toBe(YESTERDAY);
  });

  it.each([
    { action: 'pay', method: 'pix' },
    { action: 'pay_partial', amountCents: 4_000, method: 'pix' },
  ])(
    'Dado $action sem data, Quando registra, Então vale o momento do registro',
    async (body) => {
      expect((await act(body)).payments[0].paidAt).toEqual(NOW);
    },
  );

  it('Dado o próprio instante atual, Quando registra, Então aceita', async () => {
    const paid = await act({
      action: 'pay',
      method: 'pix',
      paidAt: NOW.toISOString(),
    });
    expect(paid.status).toBe('paid');
  });

  it.each([
    { action: 'pay', method: 'pix' },
    { action: 'pay_partial', amountCents: 4_000, method: 'pix' },
  ])(
    'Dada data futura em $action, Quando registra, Então recusa e nada é gravado',
    async (body) => {
      expect(() =>
        act({ ...body, paidAt: '2027-01-11T15:00:00.000Z' }),
      ).toThrow('A data do pagamento não pode ser futura');
      expect((await invoices.findById(id))?.payments).toEqual([]);
    },
  );

  it('Dada data que não é data, Quando valida, Então recusa', () => {
    expect(
      invoiceActionSchema.safeParse({
        action: 'pay',
        method: 'pix',
        paidAt: 'ontem',
      }).success,
    ).toBe(false);
  });

  it('Dado outro pagador, Quando registra, Então guarda nome e CPF normalizados', async () => {
    const paid = await act({ action: 'pay', method: 'pix', ...PAYER });
    expect(paid.payments[0].payer).toEqual({
      name: 'Ana Pagadora',
      cpf: '52998224725',
    });
  });

  it.each([
    {},
    { payerName: null, payerCpf: null },
    { payerName: '  ', payerCpf: '  ' },
  ])(
    'Dado pagador em branco (%o), Quando registra, Então foi o paciente',
    async (payer) => {
      const paid = await act({ action: 'pay', method: 'pix', ...payer });
      expect(paid.payments[0].payer).toBeNull();
    },
  );

  it.each([{ payerName: PAYER.payerName }, { payerCpf: PAYER.payerCpf }])(
    'Dado só um dado do pagador (%o), Quando registra, Então pede os dois',
    (payer) => {
      expect(() => act({ action: 'pay', method: 'pix', ...payer })).toThrow(
        'Informe nome e CPF do pagador, ou deixe os dois em branco',
      );
    },
  );

  it('Dado desconto e cancelamento, Quando aplica, Então cada ação faz só o seu', async () => {
    const discounted = await act({
      action: 'discount',
      amountCents: 1_000,
      reason: 'Acordo',
    });
    expect(discounted.discount).toMatchObject({ reason: 'Acordo' });
    expect(discounted.netAmount.cents).toBe(9_000);
    expect((await act({ action: 'cancel' })).status).toBe('cancelled');
  });

  it.each([
    { action: 'pay_partial', amountCents: 0, method: 'pix' },
    { action: 'pay_partial', amountCents: 1_000_000_001, method: 'pix' },
    { action: 'discount', amountCents: -1, reason: 'x' },
    { action: 'discount', amountCents: 1_000_000_001, reason: 'x' },
    { action: 'discount', amountCents: 1, reason: 'x'.repeat(201) },
    { action: 'pay', method: 'pix', payerName: 'x'.repeat(201) },
    { action: 'pay', method: 'pix', payerCpf: '1'.repeat(21) },
  ])(
    'Dada entrada fora do limite (%o), Quando valida, Então recusa',
    (body) => {
      expect(invoiceActionSchema.safeParse(body).success).toBe(false);
    },
  );

  it.each([
    { action: 'pay_partial', amountCents: 1_000_000_000, method: 'pix' },
    { action: 'discount', amountCents: 0, reason: 'x'.repeat(200) },
    { action: 'discount', amountCents: 1_000_000_000, reason: 'x' },
    { action: 'pay', method: 'pix', payerName: 'x'.repeat(200) },
    { action: 'pay', method: 'pix', payerCpf: '1'.repeat(20) },
  ])('Dada entrada no limite (%o), Quando valida, Então aceita', (body) => {
    expect(invoiceActionSchema.safeParse(body).success).toBe(true);
  });

  it('Dada cada ação, Então a auditoria diz o que aconteceu', () => {
    expect(INVOICE_AUDIT_DETAIL).toEqual({
      pay: 'quitada',
      pay_partial: 'pagamento parcial',
      discount: 'desconto',
      cancel: 'cancelada',
    });
  });
});
