// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvoicesList } from '@/app/(staff)/faturamento/invoices-list';
import type { InvoiceDto } from '@/lib/dto';
import { renderWithToast } from '../support/render-with-toast';

const updateInvoice = vi.hoisted(() => vi.fn());
vi.mock('@/app/(staff)/faturamento/billing-actions', () => ({ updateInvoice }));

const invoice: InvoiceDto = {
  id: 'inv-275',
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

describe('Feature: ano errado e virada do dia no pagamento (DEV-275)', () => {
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

  it('Dada a janela aberta antes da meia-noite, Quando confirma depois dela, Então envia o dia mostrado', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Pix' }));
    // 00h00min01 do dia 10 em São Paulo.
    vi.setSystemTime(new Date('2027-01-10T03:00:01.000Z'));
    expect(dateField()).toHaveValue('2027-01-09');
    confirm();

    await waitFor(() =>
      expect(updateInvoice).toHaveBeenCalledWith({
        id: 'inv-275',
        change: {
          action: 'pay',
          method: 'pix',
          paidAt: '2027-01-09T15:00:00.000Z',
        },
      }),
    );
  });

  it('Dada a janela aberta antes da meia-noite, Quando escolhe o dia novo, Então ele vale como hoje', async () => {
    vi.setSystemTime(new Date('2027-01-10T03:00:01.000Z'));
    setDate('2027-01-10');
    expect(screen.queryByRole('alert')).toBeNull();
    confirm();

    await waitFor(() =>
      expect(updateInvoice).toHaveBeenCalledWith({
        id: 'inv-275',
        change: { action: 'pay', method: 'pix' },
      }),
    );
  });

  it('Dado o ano 0202, Quando sai do campo, Então avisa e não deixa registrar', () => {
    expect(dateField()).toHaveAttribute('min', '2000-01-01');
    setDate('0202-01-15');
    // Ainda digitando (2027 passa por 0202): bloqueia, mas não acusa erro.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pix' })).toBeDisabled();

    fireEvent.blur(dateField());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Confira o ano: a data do pagamento deve ser a partir de 01/01/2000.',
    );

    setDate('2027-01-08');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pix' })).toBeEnabled();
  });

  it('Dado o primeiro dia aceito, Quando escolhe, Então deixa registrar', () => {
    setDate('2000-01-01');
    fireEvent.blur(dateField());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pix' })).toBeEnabled();
  });
});
