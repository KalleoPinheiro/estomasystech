'use client';

import { Button, Checkbox, Input } from '@still-void/ui/react';
import { useState } from 'react';
import { ErrorAlert } from '@/components/feedback';
import { SafeForm } from '@/components/safe-form';
import { normalizeCpf } from '@/domain/shared/cpf';
import type { InvoiceDto } from '@/lib/dto';
import {
  formatCurrency,
  formatDate,
  PAYMENT_METHOD_LABELS,
} from '@/lib/format';
import { PaymentDateField, usePaymentDate } from './payment-date-field';

export interface PayerValues {
  name: string;
  cpf: string;
}

const toReais = (cents: number) => (cents / 100).toFixed(2);
const toCents = (reais: string) => Math.round(Number(reais) * 100);

function validatePayerCpf(payer: PayerValues): string | null {
  try {
    normalizeCpf(payer.cpf);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'CPF inválido';
  }
}

function OtherPayerFields({
  payerError,
  payerName,
  payerCpf,
  onNameChange,
  onCpfChange,
}: {
  payerError: string | null;
  payerName: string;
  payerCpf: string;
  onNameChange: (value: string) => void;
  onCpfChange: (value: string) => void;
}) {
  return (
    <>
      {payerError && <ErrorAlert message={payerError} />}
      <label className="font-medium text-sm">
        Nome do pagador *
        <Input
          required
          value={payerName}
          onChange={(e) => onNameChange(e.target.value)}
          className="mt-1"
        />
      </label>
      <label className="font-medium text-sm">
        CPF do pagador *
        <Input
          required
          inputMode="numeric"
          autoComplete="off"
          placeholder="000.000.000-00"
          value={payerCpf}
          onChange={(e) => onCpfChange(e.target.value)}
          className="mt-1"
        />
      </label>
      <p className="text-ink-3 text-xs">
        O recibo sai no nome do pagador, para ele usar no IRPF.
      </p>
    </>
  );
}

function PaymentMethodButtons({
  method,
  disabled,
  onSelect,
}: {
  method: string | null;
  disabled: boolean;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {Object.entries(PAYMENT_METHOD_LABELS).map(([key, label]) => (
        <Button
          key={key}
          type="button"
          disabled={disabled}
          aria-pressed={method === key}
          onClick={() => onSelect(key)}
          variant={method === key ? 'accent' : 'outline'}
          className="hover:bg-accent-soft"
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

function PaymentConfirmation({
  cents,
  method,
  otherPayer,
  payerName,
  patientName,
  partial,
  balanceCents,
  paidAt,
  busy,
  onConfirm,
}: {
  cents: number;
  method: string;
  otherPayer: boolean;
  payerName: string;
  patientName?: string;
  partial: boolean;
  balanceCents: number;
  /** Só quando o pagamento não é de hoje. */
  paidAt?: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  return (
    <section
      aria-label="Confirmar recebimento"
      className="flex flex-col gap-2 rounded-md border border-border p-3 text-sm"
    >
      <p>
        Receber <strong>{formatCurrency(cents)}</strong> em{' '}
        <strong>{PAYMENT_METHOD_LABELS[method] ?? method}</strong> de{' '}
        {payerLabel(otherPayer, payerName, patientName ?? 'paciente')}
        {paidAt && ` (pago em ${formatDate(paidAt)})`}
        {partial
          ? `; fica faltando ${formatCurrency(balanceCents - cents)}.`
          : ' e quitar a fatura.'}
      </p>
      <Button type="button" disabled={busy} onClick={onConfirm}>
        Confirmar recebimento
      </Button>
    </section>
  );
}

/**
 * Recebimento: valor (padrão = saldo) e forma. Receber menos que o saldo é
 * pagamento parcial — a fatura continua pendente pelo restante.
 */
export function PaymentForm({
  invoice,
  onPay,
}: {
  invoice: InvoiceDto;
  onPay: (
    amountCents: number,
    method: string,
    payer: PayerValues | null,
    /** Ausente = pago agora. */
    paidAt?: string,
  ) => Promise<void>;
}) {
  const [amount, setAmount] = useState(toReais(invoice.balanceCents));
  const [busy, setBusy] = useState(false);
  const [otherPayer, setOtherPayer] = useState(false);
  const [payerName, setPayerName] = useState('');
  const [payerCpf, setPayerCpf] = useState('');
  const [payerError, setPayerError] = useState<string | null>(null);
  const [method, setMethod] = useState<string | null>(null);
  const date = usePaymentDate();
  const cents = toCents(amount);
  const partial = cents > 0 && cents < invoice.balanceCents;
  const overBalance = cents > invoice.balanceCents;
  const invalidAmount = !(cents > 0) || overBalance;
  const blocked = invalidAmount || !date.valid;

  const pay = async () => {
    if (!method) return;
    const payer = otherPayer ? { name: payerName, cpf: payerCpf } : null;
    const validationError = payer ? validatePayerCpf(payer) : null;
    if (validationError) {
      setPayerError(validationError);
      return;
    }
    setPayerError(null);
    setBusy(true);
    try {
      await onPay(cents, method, payer, ...date.paidAt());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-2 text-sm">
        {invoice.patientName} — saldo de{' '}
        <strong>{formatCurrency(invoice.balanceCents)}</strong>
        {invoice.paidCents > 0 &&
          ` (já recebido ${formatCurrency(invoice.paidCents)})`}
      </p>
      <label className="font-medium text-sm">
        Valor recebido (R$)
        <Input
          type="number"
          min="0.01"
          step="0.01"
          max={toReais(invoice.balanceCents)}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="mt-1"
        />
      </label>
      {overBalance && (
        <p role="alert" className="text-danger text-xs">
          Valor maior que o saldo: o máximo é{' '}
          {formatCurrency(invoice.balanceCents)}.
        </p>
      )}
      {partial && (
        <p className="text-warning text-xs">
          Pagamento parcial: fica faltando{' '}
          {formatCurrency(invoice.balanceCents - cents)}.
        </p>
      )}
      <PaymentDateField date={date} />
      <label className="flex items-center gap-2 font-medium text-sm">
        <Checkbox
          checked={otherPayer}
          onChange={(e) => setOtherPayer(e.target.checked)}
        />
        Quem pagou não é o paciente
      </label>
      {otherPayer && (
        <OtherPayerFields
          payerError={payerError}
          payerName={payerName}
          payerCpf={payerCpf}
          onNameChange={setPayerName}
          onCpfChange={setPayerCpf}
        />
      )}
      <PaymentMethodButtons
        method={method}
        disabled={busy || blocked}
        onSelect={setMethod}
      />
      {method && !blocked && (
        <PaymentConfirmation
          cents={cents}
          method={method}
          otherPayer={otherPayer}
          payerName={payerName}
          patientName={invoice.patientName}
          partial={partial}
          balanceCents={invoice.balanceCents}
          paidAt={date.paidAt()[0]}
          busy={busy}
          onConfirm={() => void pay()}
        />
      )}
    </div>
  );
}

const payerLabel = (otherPayer: boolean, payerName: string, patient: string) =>
  otherPayer && payerName.trim() ? payerName.trim() : patient;

/** Desconto com motivo (substitui o anterior; zero remove). */
export function DiscountForm({
  invoice,
  onSave,
}: {
  invoice: InvoiceDto;
  onSave: (amountCents: number, reason: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState(toReais(invoice.discountCents));
  const [reason, setReason] = useState(invoice.discountReason ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const cents = toCents(amount);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(cents, reason);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao aplicar desconto');
      setSaving(false);
    }
  };

  return (
    <SafeForm onSubmit={handleSubmit} className="flex flex-col gap-3">
      {error && <ErrorAlert message={error} />}
      <p className="text-ink-2 text-sm">
        {invoice.patientName} — fatura de {formatCurrency(invoice.amountCents)}
      </p>
      <label className="font-medium text-sm">
        Desconto (R$)
        <Input
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="mt-1"
        />
      </label>
      <label className="font-medium text-sm">
        Motivo *
        <Input
          required
          maxLength={200}
          placeholder="Ex.: fidelidade, cortesia parcial"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1"
        />
      </label>
      <p className="text-ink-3 text-xs">
        Valor a cobrar:{' '}
        {formatCurrency(Math.max(invoice.amountCents - cents, 0))}
      </p>
      <Button type="submit" variant="accent" disabled={saving}>
        {saving ? 'Salvando…' : 'Aplicar desconto'}
      </Button>
    </SafeForm>
  );
}
