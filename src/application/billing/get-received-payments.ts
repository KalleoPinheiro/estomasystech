import type { InvoiceRepository } from '@/domain/billing/invoice-repository';

/**
 * Recebido pelo dia do pagamento (DEV-272): soma os recebimentos do período,
 * parciais inclusive, qualquer que seja o mês da fatura.
 */
export class GetReceivedPayments {
  constructor(private readonly invoices: InvoiceRepository) {}

  async execute(input: { from: Date; to: Date }): Promise<number> {
    return this.invoices.sumPaymentsReceived(input);
  }
}
