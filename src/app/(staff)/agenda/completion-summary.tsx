'use client';

import { Button } from '@still-void/ui/react';
import Link from 'next/link';
import type { CompletionBilling } from '@/application/appointments/describe-completion-billing';
import { Modal } from '@/components/modal';
import {
  formatCurrency,
  INVOICE_STATUS_LABELS,
  invoiceReference,
  PAYMENT_METHOD_LABELS,
} from '@/lib/format';

/** O que a conclusão devolve para a tela mostrar o dinheiro daquele atendimento. */
export interface CompletionReceipt {
  billing: CompletionBilling;
  /** A conta já abre o Faturamento: só então o atalho aparece. */
  canOpenBilling: boolean;
}

type InvoiceBilling = Extract<CompletionBilling, { kind: 'invoice' }>;

function paymentText(invoice: InvoiceBilling): string {
  if (invoice.status === 'cancelled') return 'Fatura cancelada';
  if (!invoice.paymentMethod) {
    return invoice.status === 'paid'
      ? INVOICE_STATUS_LABELS.paid
      : 'Pagamento ainda não registrado';
  }
  const method = PAYMENT_METHOD_LABELS[invoice.paymentMethod];
  return invoice.status === 'paid'
    ? method
    : `${method}, recebido ${formatCurrency(invoice.paidCents)} (falta ${formatCurrency(invoice.netAmountCents - invoice.paidCents)})`;
}

/** Pares rótulo e valor do resumo, na ordem em que aparecem. */
function summaryRows(billing: CompletionBilling): Array<[string, string]> {
  if (billing.kind === 'invoice') {
    return [
      ['Valor', formatCurrency(billing.netAmountCents)],
      ['Pagamento', paymentText(billing)],
      ['Fatura', invoiceReference(billing.invoiceId)],
    ];
  }
  if (billing.kind === 'package') {
    return [
      ['Valor', formatCurrency(billing.priceCents)],
      [
        'Fatura',
        'Não gerada: a sessão foi descontada do plano de acompanhamento, cobrado na venda do plano.',
      ],
    ];
  }
  return [
    ['Valor', formatCurrency(0)],
    ['Fatura', 'Não gerada: a consulta é pro bono, sem valor a cobrar.'],
  ];
}

/** Depois de concluir: valor, pagamento e fatura da consulta, ou por que não há fatura. */
export function CompletionSummaryModal({
  receipt: { billing, canOpenBilling },
  onClose,
}: {
  receipt: CompletionReceipt;
  onClose: () => void;
}) {
  return (
    <Modal title="Consulta concluída" onClose={onClose}>
      <dl className="flex flex-col gap-3 text-sm" data-completion-summary>
        {summaryRows(billing).map(([label, value]) => (
          <div key={label}>
            <dt className="text-ink-3">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" variant="accent" onClick={onClose}>
          Entendi
        </Button>
        {canOpenBilling && billing.kind === 'invoice' && (
          <Link
            href="/faturamento"
            className="inline-flex min-h-11 items-center font-medium text-accent-ink text-sm hover:underline"
          >
            Abrir o Faturamento
          </Link>
        )}
      </div>
    </Modal>
  );
}
