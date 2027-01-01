// @vitest-environment jsdom

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvoicesList } from '@/app/(staff)/faturamento/invoices-list';
import { invoiceReference } from '@/lib/format';
import { renderWithToast } from '../support/render-with-toast';

vi.mock('@/app/(staff)/faturamento/billing-actions', () => ({
  updateInvoice: vi.fn(),
}));

afterEach(cleanup);

describe('Feature: referência da fatura (DEV-268)', () => {
  it('Dada a fatura citada ao concluir a consulta, Quando abre o Faturamento, Então a lista mostra a mesma referência', () => {
    const id = '1a2b3c4d-0000-4000-8000-000000000000';
    renderWithToast(
      <InvoicesList
        initialInvoices={[
          {
            id,
            patientId: 'pat-1',
            patientName: 'Paciente Sintético',
            appointmentId: null,
            description: 'Curativo',
            amountCents: 9_000,
            status: 'pending',
            issuedAt: '2026-07-01T12:00:00.000Z',
            dueDate: null,
            paidAt: null,
            paymentMethod: null,
            discountCents: 0,
            discountReason: null,
            netAmountCents: 9_000,
            paidCents: 0,
            balanceCents: 9_000,
            payments: [],
          },
        ]}
        initialCursor={null}
        status=""
      />,
    );

    expect(invoiceReference(id)).toBe('FAT-1A2B3C4D');
    expect(screen.getByText('FAT-1A2B3C4D')).toBeInTheDocument();
  });
});
