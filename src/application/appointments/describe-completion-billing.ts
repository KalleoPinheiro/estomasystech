import type { InvoiceStatus, PaymentMethod } from '@/domain/billing/invoice';
import type { InvoiceRepository } from '@/domain/billing/invoice-repository';
import type { SessionPackageRepository } from '@/domain/billing/package';
import type { Appointment } from '@/domain/scheduling/appointment';

/** O que a conclusão da consulta gerou de cobrança (DEV-268). */
export type CompletionBilling =
  | {
      kind: 'invoice';
      invoiceId: string;
      status: InvoiceStatus;
      /** Valor a cobrar, já com desconto. */
      netAmountCents: number;
      paidCents: number;
      /** Forma do último recebimento; `null` enquanto nada foi recebido. */
      paymentMethod: PaymentMethod | null;
    }
  /** Sessão coberta por plano de acompanhamento: a cobrança foi a da venda do plano. */
  | { kind: 'package'; priceCents: number }
  /** Consulta de valor zero (pro bono): não há o que cobrar. */
  | { kind: 'pro_bono' };

/**
 * Lê a cobrança de uma consulta já concluída, na mesma ordem em que
 * `CompleteAppointment` decide: fatura da consulta, sessão do plano, pro bono.
 * Só lê: nenhuma regra de cobrança mora aqui.
 */
export class DescribeCompletionBilling {
  constructor(
    private readonly invoices: InvoiceRepository,
    private readonly packages: SessionPackageRepository,
  ) {}

  async execute(completed: Appointment): Promise<CompletionBilling> {
    const invoice = await this.invoices.findByAppointmentId(completed.id);
    if (invoice) {
      return {
        kind: 'invoice',
        invoiceId: invoice.id,
        status: invoice.status,
        netAmountCents: invoice.netAmount.cents,
        paidCents: invoice.paid.cents,
        paymentMethod:
          invoice.paymentMethod ?? invoice.payments.at(-1)?.method ?? null,
      };
    }
    if (await this.packages.wasConsumedBy(completed.id)) {
      return { kind: 'package', priceCents: completed.price.cents };
    }
    return { kind: 'pro_bono' };
  }
}
