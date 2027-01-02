// @vitest-environment jsdom

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountsSection } from '@/app/(staff)/configuracoes/accounts-section';
import { EmailChannelSection } from '@/app/(staff)/configuracoes/email-channel-section';
import { emailChannelLabel } from '@/app/plataforma/clinic-labels';
import { ClinicEmailChannelSection } from '@/app/plataforma/clinicas/[id]/clinic-email-channel-section';
import NewClinicPage from '@/app/plataforma/clinicas/nova/page';
import { StaffIdentityProvider } from '@/lib/staff-access';
import { renderWithToast } from '../support/render-with-toast';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const CHANNEL = {
  provider: 'resend',
  sender: 'Clínica X <contato@clinicax.test>',
  secretLast4: '1234',
  lastStatus: null,
  lastStatusAt: null,
  lastError: null,
};

const ok = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => ({ success: true, data, error: null }),
});

const mockApi = (answers: Record<string, unknown>) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      ok(
        url === '/api/auth/identity'
          ? {
              clinicLabel: 'Clínica X',
              account: {
                email: 'admin@x.test',
                role: 'company_admin',
                roleLabel: 'Admin',
              },
            }
          : (answers[url] ?? []),
      ),
    ),
  );

const asAdmin = (section: React.ReactNode) =>
  renderWithToast(<StaffIdentityProvider>{section}</StaffIdentityProvider>);

/** ADR-125: as telas dizem por onde o e-mail sai. */
describe('Feature: telas com o canal compartilhado ligado', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('Dada clínica sem canal próprio, Quando abre Canal de e-mail, Então diz que os e-mails saem pelo EstomaSysTech', async () => {
    mockApi({ '/api/settings/email-channel': { channel: null, shared: true } });
    asAdmin(<EmailChannelSection />);

    expect(
      await screen.findByText(/saem pelo EstomaSysTech, com o nome dela/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Nenhum canal configurado/),
    ).not.toBeInTheDocument();
  });

  it('Dada clínica com canal próprio, Quando vai remover, Então o aviso diz que passa ao EstomaSysTech', async () => {
    mockApi({
      '/api/settings/email-channel': { channel: CHANNEL, shared: true },
    });
    asAdmin(<EmailChannelSection />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Remover canal' }),
    );

    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      'passam a sair pelo EstomaSysTech, com um limite por dia',
    );
    expect(
      screen.queryByText(/saem pelo EstomaSysTech, com o nome dela/),
    ).not.toBeInTheDocument();
  });

  it('Quando abre Nova conta, Então promete o convite por e-mail', async () => {
    mockApi({ '/api/settings/email-channel': { channel: null, shared: true } });
    asAdmin(<AccountsSection />);

    fireEvent.click(await screen.findByText('+ Nova conta'));

    expect(
      await screen.findByText(/recebe um e-mail de convite/),
    ).toBeInTheDocument();
  });

  it.each([
    [{ channel: null, shared: true }, 'O e-mail não saiu'],
    [{ channel: CHANNEL }, 'O e-mail não saiu'],
    [{ channel: null }, 'E-mail desativado nesta clínica'],
  ])(
    'Dado o canal %j, Quando o convite não sai, Então o aviso diz "%s"',
    async (channel, notice) => {
      mockApi({
        '/api/settings/email-channel': channel,
        '/api/accounts': [
          {
            id: 'c1',
            email: 'nova@x.test',
            role: 'atendente',
            active: true,
            passwordSet: false,
            professionalId: null,
          },
        ],
        '/api/accounts/c1/resend-invite': {
          delivered: false,
          inviteUrl: 'https://app.test/definir-senha?token=t',
        },
      });
      asAdmin(<AccountsSection />);

      fireEvent.click(
        await screen.findByRole('button', { name: 'Reenviar convite' }),
      );

      expect(
        await screen.findByText(`${notice} — envie o link manualmente.`),
      ).toBeInTheDocument();
    },
  );

  it('Quando abre Nova clínica, Então diz que o convite sai por e-mail e que o link é a reserva', () => {
    renderWithToast(<NewClinicPage />);

    expect(
      screen.getByText(
        /sai por e-mail quando o envio está ligado; se não sair/,
      ),
    ).toBeInTheDocument();
  });

  it('Quando a plataforma vê a clínica, Então mostra "plataforma" e esconde provedor e teste', () => {
    const channel = {
      configured: false,
      provider: null,
      lastStatus: null,
      lastStatusAt: null,
      shared: true as const,
    };
    renderWithToast(<ClinicEmailChannelSection channel={channel} />);

    expect(emailChannelLabel(channel).status).toBe('completed');
    expect(screen.getByText('E-mail: plataforma')).toBeInTheDocument();
    expect(screen.getByText(/saem pela conta da/)).toBeInTheDocument();
    expect(screen.queryByText(/Nunca testado/)).not.toBeInTheDocument();
  });

  it('Dado convite entregue, Quando cria a clínica, Então diz para quem foi e não mostra link', async () => {
    mockApi({
      '/api/platform/clinics': {
        clinic: { id: 'nova-1', name: 'Clínica Nova' },
        admin: { email: 'ana@nova.test', delivered: true, inviteUrl: null },
      },
    });
    renderWithToast(<NewClinicPage />);
    const values = {
      'Razão social': 'Clínica Nova',
      CNPJ: '12.345.678/0001-95',
      'Telefone/WhatsApp de contato': '11 3333-4444',
      'E-mail de contato': 'contato@nova.test',
      'E-mail do primeiro admin': 'ana@nova.test',
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByLabelText(label, { exact: false }), {
        target: { value },
      });
    }
    fireEvent.click(
      screen.getByRole('button', { name: 'Criar clínica e convidar admin' }),
    );

    expect(
      await screen.findByText(/O convite foi enviado para ana@nova.test/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Se não chegar, reenvie/)).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Link de convite do primeiro admin'),
    ).not.toBeInTheDocument();
  });
});
