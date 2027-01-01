// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CompletionReceipt,
  CompletionSummaryModal,
} from '@/app/(staff)/agenda/completion-summary';
import type { AppointmentDto } from '@/lib/dto';
import { renderAgenda, resetAgenda } from '../support/agenda-app';
import { renderWithToast } from '../support/render-with-toast';

const complete = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', async () => {
  const { agenda } = await import('../support/agenda-app');
  return {
    useRouter: () => agenda.router,
    useParams: () => ({}),
    usePathname: () => '/agenda',
  };
});
vi.mock('@/app/(staff)/agenda/agenda-actions', async () => {
  const { legacyActions } = await import('../support/agenda-app');
  return { ...legacyActions, completeAppointment: complete };
});
vi.mock('@/lib/server/session', async () => {
  const { agenda } = await import('../support/agenda-app');
  return { requireStaffPage: agenda.requireStaffPage };
});
vi.mock('@/lib/server/data/appointments', async () => {
  const { agenda } = await import('../support/agenda-app');
  return {
    listAppointmentsFor: agenda.listAppointmentsFor,
    countAppointmentsFor: agenda.countAppointmentsFor,
  };
});
vi.mock('@/lib/server/data/professionals', async () => {
  const { agenda } = await import('../support/agenda-app');
  return { listProfessionalOptions: agenda.listProfessionalOptions };
});
vi.mock('@/lib/server/data/schedule', async () => {
  const { agenda } = await import('../support/agenda-app');
  return {
    loadScheduleConfig: agenda.loadScheduleConfig,
    listClosuresFor: agenda.listClosuresFor,
  };
});
vi.mock('@/lib/server/data/waitlist', async () => {
  const { agenda } = await import('../support/agenda-app');
  return { listWaitlistFor: agenda.listWaitlistFor };
});

const invoice = {
  kind: 'invoice',
  invoiceId: '1a2b3c4d-0000-4000-8000-000000000000',
  status: 'pending',
  netAmountCents: 9_000,
  paidCents: 0,
  paymentMethod: null,
} as const;

const show = (
  billing: CompletionReceipt['billing'],
  canOpenBilling = false,
) => {
  const onClose = vi.fn();
  renderWithToast(
    <CompletionSummaryModal
      receipt={{ billing, canOpenBilling }}
      onClose={onClose}
    />,
  );
  return onClose;
};

/** Valor ao lado do rótulo, com o espaço rígido da moeda normalizado. */
const textFor = (label: string) =>
  screen
    .getByText(label, { selector: 'dt' })
    .nextElementSibling?.textContent?.replace(/\u00a0/g, ' ');

afterEach(cleanup);

describe('Feature: resumo do dinheiro ao concluir a consulta (DEV-268)', () => {
  it('Dada a fatura pendente, Quando mostra o resumo, Então traz valor, referência e que o pagamento não foi registrado', () => {
    show(invoice);

    expect(textFor('Valor')).toBe('R$ 90,00');
    expect(textFor('Pagamento')).toBe('Pagamento ainda não registrado');
    expect(textFor('Fatura')).toBe('FAT-1A2B3C4D');
  });

  it.each([
    [
      'paga no Pix',
      { status: 'paid', paidCents: 9_000, paymentMethod: 'pix' },
      'Pix',
    ],
    [
      'paga sem forma guardada (histórico)',
      { status: 'paid', paidCents: 9_000 },
      'Paga',
    ],
    [
      'com pagamento parcial',
      { paidCents: 4_000, paymentMethod: 'cash' },
      'Dinheiro, recebido R$ 40,00 (falta R$ 50,00)',
    ],
    ['cancelada', { status: 'cancelled' }, 'Fatura cancelada'],
  ] as const)(
    'Dada a fatura %s, Quando mostra o resumo, Então o pagamento diz isso',
    (_caso, change, expected) => {
      show({ ...invoice, ...change });

      expect(textFor('Pagamento')).toBe(expected);
    },
  );

  it('Dada sessão do plano, Quando mostra o resumo, Então explica por que não há fatura', () => {
    show({ kind: 'package', priceCents: 9_000 }, true);

    expect(textFor('Valor')).toBe('R$ 90,00');
    expect(textFor('Fatura')).toContain('plano de acompanhamento');
    expect(screen.queryByText('Abrir o Faturamento')).not.toBeInTheDocument();
  });

  it('Dada consulta pro bono, Quando mostra o resumo, Então explica por que não há fatura', () => {
    show({ kind: 'pro_bono' });

    expect(textFor('Valor')).toBe('R$ 0,00');
    expect(textFor('Fatura')).toContain('pro bono');
  });

  it('Dado quem não acessa o Faturamento, Quando mostra o resumo, Então não oferece o atalho', () => {
    show(invoice, false);

    expect(screen.queryByText('Abrir o Faturamento')).not.toBeInTheDocument();
  });

  it('Dado quem acessa o Faturamento, Quando mostra o resumo, Então oferece o atalho', () => {
    show(invoice, true);

    expect(
      screen.getByRole('link', { name: 'Abrir o Faturamento' }),
    ).toHaveAttribute('href', '/faturamento');
  });

  describe('Cenário: na Agenda', () => {
    const consulta: AppointmentDto = {
      id: 'appt-1',
      patientId: 'pat-1',
      patientName: 'Paciente Sintético',
      startsAt: new Date().toISOString(),
      endsAt: new Date(Date.now() + 3_600_000).toISOString(),
      procedure: 'Curativo',
      priceCents: 9_000,
      notes: null,
      status: 'confirmed',
      professionalId: null,
      cancelledBy: null,
      cancelledAt: null,
      cancelReason: null,
      cancelledLate: false,
    };

    beforeEach(() => {
      complete.mockReset();
      resetAgenda({ appointments: [consulta] });
    });

    const concluir = async () => {
      await renderAgenda();
      fireEvent.click(await screen.findByText(/Paciente Sintético/));
      fireEvent.click(await screen.findByText('Concluir + faturar'));
    };

    it('Dado o detalhe aberto, Quando conclui, Então troca o detalhe pelo resumo e o fecha em «Entendi»', async () => {
      complete.mockResolvedValue({
        success: true,
        data: { ...consulta, billing: invoice, canOpenBilling: false },
        error: null,
      });
      await concluir();

      expect(await screen.findByText('Consulta concluída')).toBeInTheDocument();
      expect(screen.queryByText('Detalhes da consulta')).toBeNull();
      expect(textFor('Fatura')).toBe('FAT-1A2B3C4D');

      fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
      await waitFor(() =>
        expect(screen.queryByText('Consulta concluída')).toBeNull(),
      );
    });

    it('Dada a resposta sem cobrança, Quando conclui, Então só fecha o detalhe', async () => {
      complete.mockResolvedValue({
        success: true,
        data: { ...consulta, billing: null, canOpenBilling: false },
        error: null,
      });
      await concluir();

      await waitFor(() =>
        expect(screen.queryByText('Detalhes da consulta')).toBeNull(),
      );
      expect(screen.queryByText('Consulta concluída')).toBeNull();
    });
  });
});
