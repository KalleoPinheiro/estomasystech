// @vitest-environment jsdom

import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { ClinicAdminsSection } from '@/app/plataforma/clinicas/[id]/clinic-admins-section';
import type { PlatformClinicDto } from '@/lib/dto';

const CLINIC = {
  id: 'c1',
  status: 'active',
  registrationComplete: true,
} as PlatformClinicDto;
const ADMIN = {
  id: 'a1',
  email: 'admin@x.com',
  active: true,
  passwordSet: false,
};
const LINK = 'https://app.x.com/definir-senha?token=abc';

const reply = (data: unknown) => ({
  ok: true,
  json: async () => ({ success: true, data, error: null }),
});

/** `write` responde ao PATCH e ao POST; a lista tem sempre um admin convidado. */
function setup(write: () => unknown) {
  const sent: { url: string; method?: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!init?.body) return reply([ADMIN]);
      sent.push({
        url,
        method: init.method,
        body: JSON.parse(String(init.body)),
      });
      return write();
    }),
  );
  renderWithToast(<ClinicAdminsSection clinic={CLINIC} />);
  return sent;
}

const resend = async () =>
  fireEvent.click(
    await screen.findByRole('button', { name: 'Reenviar convite' }),
  );

const invite = async () => {
  await screen.findByText(ADMIN.email);
  const input = screen.getByLabelText<HTMLInputElement>(/E-mail do admin/);
  fireEvent.change(input, { target: { value: 'novo@x.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Convidar admin' }));
  return input;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Feature: avisos dos Admins de Empresa na plataforma (#815)', () => {
  it('Dado e-mail entregue, Quando reenviar o convite, Então avisa e não mostra link', async () => {
    const sent = setup(() => reply({ delivered: true, inviteUrl: null }));
    await resend();

    expect(await screen.findByText('Convite reenviado')).toBeTruthy();
    expect(screen.queryByText(/O e-mail não saiu/)).toBeNull();
    expect(sent).toEqual([
      {
        url: '/api/platform/clinics/c1/admins/a1',
        method: 'PATCH',
        body: { action: 'resend-invite' },
      },
    ]);
  });

  it('Dado e-mail que não saiu, Quando reenviar o convite, Então pede para copiar o link e o mostra', async () => {
    setup(() => reply({ delivered: false, inviteUrl: LINK }));
    await resend();

    expect(
      await screen.findByText(
        'O e-mail para admin@x.com não saiu. Copie o link e envie manualmente.',
      ),
    ).toBeTruthy();
    expect(screen.getByDisplayValue(LINK)).toBeTruthy();
  });

  it.each([
    [new Error('Sem rede'), 'Sem rede'],
    ['falha crua', 'Erro na ação'],
  ])(
    'Dado falha %s, Quando reenviar o convite, Então mostra o erro',
    async (failure, message) => {
      setup(() => {
        throw failure;
      });
      await resend();
      expect(await screen.findByText(message)).toBeTruthy();
    },
  );

  it('Dado e-mail entregue, Quando convidar, Então avisa com o e-mail e limpa o campo', async () => {
    setup(() => reply({ email: 'novo@x.com', delivered: true }));
    const input = await invite();

    expect(
      await screen.findByText('Convite enviado para novo@x.com'),
    ).toBeTruthy();
    expect(screen.queryByText(/O e-mail não saiu/)).toBeNull();
    await waitFor(() => expect(input.value).toBe(''));
  });

  it('Dado e-mail que não saiu, Quando convidar, Então mostra o link do novo admin', async () => {
    setup(() =>
      reply({ email: 'novo@x.com', delivered: false, inviteUrl: LINK }),
    );
    await invite();

    expect(
      await screen.findByText(
        'Admin criado. O e-mail para novo@x.com não saiu: copie o link e envie manualmente.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/O e-mail não saiu — envie este link a novo@x\.com/),
    ).toBeTruthy();
    expect(screen.getByDisplayValue(LINK)).toBeTruthy();
  });

  it.each([
    [new Error('E-mail em uso'), 'E-mail em uso'],
    ['falha crua', 'Erro ao convidar admin'],
  ])(
    'Dado falha %s, Quando convidar, Então mostra o erro e mantém o e-mail',
    async (failure, message) => {
      setup(() => {
        throw failure;
      });
      const input = await invite();
      expect(await screen.findByText(message)).toBeTruthy();
      expect(input.value).toBe('novo@x.com');
    },
  );
});
