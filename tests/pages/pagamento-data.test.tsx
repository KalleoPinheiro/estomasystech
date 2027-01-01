// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvoicesList } from '@/app/(staff)/faturamento/invoices-list';
import type { InvoiceDto } from '@/lib/dto';
import { renderWithToast } from '../support/render-with-toast';

const updateInvoice = vi.hoisted(() => vi.fn());
vi.mock('@/app/(staff)/faturamento/billing-actions', () => ({ updateInvoice }));

const invoice: InvoiceDto = {
  id: 'inv-272',
  patientId: 'pat-1',
  patientName: 'Paciente Sintético',
  appointmentId: null,
  description: 'Curativo',
  amountCents: 9_000,
  status: 'pending',
  issuedAt: '2027-01-02T12:00:00.000Z',
  dueDate: null,
  paidAt: null,
  paymentMethod: null,
  discountCents: 0,
  discountReason: null,
  netAmountCents: 9_000,
  paidCents: 0,
  balanceCents: 9_000,
  payments: [],
};

describe('Feature: data ao registrar o pagamento (DEV-272)', () => {
  beforeEach(() => {
    vi.stubEnv('APP_TIMEZONE', 'America/Sao_Paulo');
    // 22h30 do dia 9 em São Paulo, já dia 10 em UTC.
    vi.useFakeTimers({
      toFake: ['Date'],
      now: new Date('2027-01-10T01:30:00.000Z'),
    });
    updateInvoice.mockReset();
    updateInvoice.mockResolvedValue({
      success: true,
      data: invoice,
      error: null,
    });
    renderWithToast(
      <InvoicesList
        initialInvoices={[invoice]}
        initialCursor={null}
        status=""
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Receber' }));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const dateField = () => screen.getByLabelText('Data do pagamento');
  const setDate = (value: string) =>
    fireEvent.change(dateField(), { target: { value } });
  const confirm = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Pix' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirmar recebimento' }),
    );
  };

  it('Dado o formulário aberto, Quando não mexe na data, Então ela é hoje na clínica e o servidor grava o momento do registro', async () => {
    expect(dateField()).toHaveValue('2027-01-09');
    expect(dateField()).toHaveAttribute('max', '2027-01-09');
    confirm();

    await waitFor(() =>
      expect(updateInvoice).toHaveBeenCalledWith({
        id: 'inv-272',
        change: { action: 'pay', method: 'pix' },
      }),
    );
  });

  it('Dado o Pix de ontem, Quando escolhe o dia, Então confirma mostrando a data e envia o dia certo', async () => {
    setDate('2027-01-08');
    fireEvent.click(screen.getByRole('button', { name: 'Pix' }));
    expect(
      screen.getByRole('region', { name: 'Confirmar recebimento' }),
    ).toHaveTextContent('(pago em 08/01/2027) e quitar a fatura');
    confirm();

    await waitFor(() =>
      expect(updateInvoice).toHaveBeenCalledWith({
        id: 'inv-272',
        change: {
          action: 'pay',
          method: 'pix',
          paidAt: '2027-01-08T15:00:00.000Z',
        },
      }),
    );
  });

  it('Dado pagamento parcial de ontem, Quando registra, Então a data vai junto', async () => {
    fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), {
      target: { value: '30' },
    });
    setDate('2027-01-08');
    confirm();

    await waitFor(() =>
      expect(updateInvoice).toHaveBeenCalledWith({
        id: 'inv-272',
        change: {
          action: 'pay_partial',
          amountCents: 3_000,
          method: 'pix',
          paidAt: '2027-01-08T15:00:00.000Z',
        },
      }),
    );
  });

  it('Dada data futura, Quando escolhe, Então avisa e não deixa registrar', () => {
    setDate('2027-01-10');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'A data do pagamento não pode ser futura.',
    );
    expect(screen.getByRole('button', { name: 'Pix' })).toBeDisabled();
  });

  it('Dada data apagada, Quando tenta registrar, Então as formas ficam desabilitadas', () => {
    setDate('');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pix' })).toBeDisabled();
  });
});
