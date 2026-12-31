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
const failure = (error: string, status: number) => ({
  ok: false,
  status,
  json: async () => ({ success: false, data: null, error }),
});

const ANA = {
  id: 'p-ana',
  fullName: 'Ana Sintética',
  registry: 'COREN-SP 1',
  active: true,
};
const BIA = {
  id: 'p-bia',
  fullName: 'Bia Sintética',
  registry: null,
  active: true,
};
const INATIVA = { ...ANA, id: 'p-ina', fullName: 'Inativa', active: false };

interface Mocks {
  me: Record<string, unknown>;
  professionals?: unknown;
  link?: unknown;
}

const account = (overrides: Record<string, unknown>) => ({
  email: 'dona@clinica.test',
  role: 'company_admin',
  mfa: { policy: 'optional', enrolled: false },
  ...overrides,
});

function mockFetch({
  me,
  professionals = ok([ANA, BIA, INATIVA]),
  link,
}: Mocks) {
  let current = me;
  const fn = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url === '/api/me') return ok(current);
    if (url === '/api/professionals') return professionals;
    if (url === '/api/me/professional') {
      if (link) return link;
      const professional = { fullName: ANA.fullName, registry: ANA.registry };
      current = { ...current, professional };
      return ok(professional);
    }
    return ok(null);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

const urls = (fn: ReturnType<typeof mockFetch>) =>
  fn.mock.calls.map(([u]) => u);
const CARD = 'Meu cadastro profissional';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Feature: cartão "Meu cadastro profissional" em Minha conta (DEV-254)', () => {
  it('Dado admin sem vínculo, Quando escolhe e confirma, Então liga só com o profissional e mostra o cadastro sem opção de troca', async () => {
    const fn = mockFetch({ me: account({ professional: null }) });
    render(<OwnAccountPage />);

    expect(await screen.findByText(CARD)).toBeInTheDocument();
    const select = await screen.findByLabelText('Profissional');
    // Só ativos, e nada escolhido de antemão: a ligação não se desfaz pela tela.
    expect(screen.queryByText(/Inativa/)).not.toBeInTheDocument();
    expect(select).toHaveValue('');
    expect(screen.getByText(/não se desfaz/)).toBeInTheDocument();
    expect(screen.getByText(/registros antigos não mudam/)).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Ligar à minha conta' });
    expect(confirm).toBeDisabled();

    fireEvent.change(select, { target: { value: ANA.id } });
    fireEvent.click(confirm);

    expect(await screen.findByText('Ana Sintética')).toBeInTheDocument();
    expect(screen.getByText(/COREN-SP 1/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Profissional')).not.toBeInTheDocument();
    const call = fn.mock.calls.find(([url]) => url === '/api/me/professional');
    expect(call?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      professionalId: ANA.id,
    });
  });

  it('Dada recusa do servidor, Quando confirma, Então mostra o motivo e deixa tentar de novo', async () => {
    mockFetch({
      me: account({ professional: null }),
      link: failure('Este profissional já tem outra conta ativa.', 409),
    });
    render(<OwnAccountPage />);

    fireEvent.change(await screen.findByLabelText('Profissional'), {
      target: { value: BIA.id },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Ligar à minha conta' }),
    );

    expect(
      await screen.findByText('Este profissional já tem outra conta ativa.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Ligar à minha conta' }),
      ).toBeEnabled(),
    );
  });

  it('Dado admin já ligado a cadastro sem registro, Quando abre, Então mostra o nome e não busca profissionais', async () => {
    const fn = mockFetch({
      me: account({ professional: { fullName: BIA.fullName, registry: null } }),
    });
    render(<OwnAccountPage />);

    expect(await screen.findByText('Bia Sintética')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ligar/ })).toHaveTextContent(
      'Ligar segundo fator',
    );
    expect(urls(fn)).not.toContain('/api/professionals');
  });

  it('Dada clínica sem profissional ativo, Quando abre, Então aponta para Profissionais', async () => {
    mockFetch({
      me: account({ professional: null }),
      professionals: ok([INATIVA]),
    });
    render(<OwnAccountPage />);

    expect(
      await screen.findByRole('link', { name: 'Profissionais' }),
    ).toHaveAttribute('href', '/profissionais');
    expect(screen.queryByLabelText('Profissional')).not.toBeInTheDocument();
  });

  it('Dada falha ao listar profissionais, Quando abre, Então mostra o erro no cartão', async () => {
    mockFetch({
      me: account({ professional: null }),
      professionals: failure('Lista indisponível', 500),
    });
    render(<OwnAccountPage />);

    expect(await screen.findByText('Lista indisponível')).toBeInTheDocument();
  });

  it.each(['atendente', 'profissional', 'super_admin'])(
    'Dado papel %s, Quando abre Minha conta, Então o cartão não aparece',
    async (role) => {
      const fn = mockFetch({ me: account({ role }) });
      render(<OwnAccountPage />);

      expect(await screen.findByText('dona@clinica.test')).toBeInTheDocument();
      expect(screen.queryByText(CARD)).not.toBeInTheDocument();
      expect(urls(fn)).not.toContain('/api/professionals');
    },
  );
});
