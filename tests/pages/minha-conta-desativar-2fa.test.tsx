// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OwnAccountPage from '@/app/(staff)/minha-conta/page';

const ok = (data: unknown) => ({
  ok: true,
  json: async () => ({ success: true, data, error: null }),
});
const failure = (error: string, status = 400) => ({
  ok: false,
  status,
  json: async () => ({ success: false, data: null, error }),
});

const ME = (role: string, enrolled: boolean) => ({
  email: 'ana@clinica.com',
  role,
  mfa: { policy: 'optional', enrolled },
});

function mockFetch(me: unknown, disable: unknown = ok({ mfaDisabled: true })) {
  const fn = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url === '/api/me') return me;
    if (url === '/api/me/mfa/disable') return disable;
    return ok(null);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

const callsTo = (fn: ReturnType<typeof mockFetch>, url: string) =>
  fn.mock.calls.filter(([called]) => called === url);

const DISABLE = 'Desativar verificação em duas etapas';

async function openDialog() {
  fireEvent.click(await screen.findByRole('button', { name: DISABLE }));
  return screen.findByRole('dialog');
}

function fillAndSubmit(dialog: HTMLElement) {
  const password = dialog.querySelector(
    'input[type="password"]',
  ) as HTMLInputElement;
  const code = dialog.querySelector('input[name="code"]') as HTMLInputElement;
  fireEvent.change(password, { target: { value: 'senha-atual-1' } });
  fireEvent.change(code, { target: { value: ' 123456 ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Desativar' }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Feature: Minha conta — desativar o próprio segundo fator (#1090)', () => {
  it('Dado 2FA ativo, Quando confirmar com senha e código, Então chama a API e recarrega a conta', async () => {
    const fn = mockFetch(ok(ME('atendente', true)));
    render(<OwnAccountPage />);

    const dialog = await openDialog();
    expect(dialog).toHaveTextContent(/é o recomendado/);
    expect(dialog).not.toHaveTextContent(/LGPD/);
    fillAndSubmit(dialog);

    await waitFor(() =>
      expect(callsTo(fn, '/api/me/mfa/disable')).toHaveLength(1),
    );
    const [, init] = callsTo(fn, '/api/me/mfa/disable')[0];
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      currentPassword: 'senha-atual-1',
      code: '123456',
    });
    await waitFor(() => expect(callsTo(fn, '/api/me')).toHaveLength(2));
  });

  it('Dado senha ou código errado, Quando confirmar, Então mostra o erro e o diálogo continua', async () => {
    mockFetch(
      ok(ME('atendente', true)),
      failure('Senha ou código inválido. Confira e tente de novo.'),
    );
    render(<OwnAccountPage />);

    fillAndSubmit(await openDialog());

    expect(
      await screen.findByText(
        'Senha ou código inválido. Confira e tente de novo.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desativar' })).toBeEnabled();
  });

  it('Dado o diálogo aberto, Quando escolher manter ativo, Então fecha sem chamar a API', async () => {
    const fn = mockFetch(ok(ME('company_admin', true)));
    render(<OwnAccountPage />);

    const dialog = await openDialog();
    expect(dialog).toHaveTextContent(/administrador.*LGPD/);
    fireEvent.click(screen.getByRole('button', { name: 'Manter ativo' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(callsTo(fn, '/api/me/mfa/disable')).toHaveLength(0);
  });

  it('Dado o diálogo aberto, Quando apertar Esc, Então fecha sem chamar a API', async () => {
    const fn = mockFetch(ok(ME('atendente', true)));
    render(<OwnAccountPage />);

    const dialog = await openDialog();
    fireEvent.keyDown(dialog, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(callsTo(fn, '/api/me/mfa/disable')).toHaveLength(0);
  });

  it.each(['company_admin', 'super_admin'])(
    'Dado %s sem 2FA, Quando abrir Minha conta, Então vê a recomendação e o botão de ligar',
    async (role) => {
      mockFetch(ok(ME(role, false)));
      render(<OwnAccountPage />);

      expect(await screen.findByText('Recomendado.')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Ligar segundo fator' }),
      ).toBeInTheDocument();
    },
  );

  it('Dado atendente sem 2FA, Quando abrir Minha conta, Então não há aviso de administrador nem botão de desativar', async () => {
    mockFetch(ok(ME('atendente', false)));
    render(<OwnAccountPage />);

    await screen.findByRole('button', { name: 'Ligar segundo fator' });
    expect(screen.queryByText('Recomendado.')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: DISABLE }),
    ).not.toBeInTheDocument();
  });
});
