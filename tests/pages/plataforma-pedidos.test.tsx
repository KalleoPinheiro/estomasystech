// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlatformPage from '@/app/plataforma/page';
import { AccessRequests } from '@/app/plataforma/pedidos/access-requests';
import AccessRequestsPage from '@/app/plataforma/pedidos/page';
import { PlatformHeader } from '@/app/plataforma/platform-header';
import type { AccessRequestDto } from '@/lib/dto';
import { renderWithToast } from '../support/render-with-toast';
import { resolveServerTree } from '../support/server-page';

const mocks = vi.hoisted(() => ({
  listAccessRequests: vi.fn(),
  countAccessRequests: vi.fn(),
}));
vi.mock('@/lib/server/session', () => ({
  requirePlatformPage: async () => ({ role: 'super_admin' }),
}));
vi.mock('@/lib/server/data/platform', () => ({
  ...mocks,
  listPlatformClinics: async () => [],
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/plataforma/pedidos',
}));

const request = (over: Partial<AccessRequestDto> = {}): AccessRequestDto => ({
  id: 'p1',
  fullName: 'Maria Fictícia',
  email: 'maria@exemplo.test',
  registry: 'COREN-SP 123456',
  status: 'confirmed',
  cpfMasked: '***.***.247-**',
  phone: '(11) 98888-7777',
  confirmedAt: '2027-01-10T12:00:00.000Z',
  decidedAt: null,
  createdClinicId: null,
  refusalNote: null,
  ...over,
});

const reply = (data: unknown, error: string | null = null) => ({
  ok: error === null,
  status: error === null ? 200 : 409,
  json: async () => ({ success: error === null, data, error }),
});

const LIST = '/api/platform/access-requests';
let rows: AccessRequestDto[];
let onPost: (url: string, body: unknown) => unknown;
const posts: { url: string; body: unknown }[] = [];

beforeEach(() => {
  rows = [request()];
  posts.length = 0;
  onPost = () => reply({ notified: true });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return reply(rows);
      const body = init.body ? JSON.parse(init.body as string) : null;
      posts.push({ url, body });
      return onPost(url, body);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = async (button: 'Aprovar' | 'Recusar') => {
  renderWithToast(<AccessRequests />);
  fireEvent.click(await screen.findByRole('button', { name: button }));
  return within(await screen.findByRole('dialog'));
};

describe('Feature: tela de pedidos de acesso (DEV-274)', () => {
  it('Dado um pedido à espera, Quando aprovar, Então pede a conferência do COREN antes e mostra o link se o e-mail não saiu', async () => {
    onPost = () => {
      rows = [request({ status: 'approved', createdClinicId: 'c1' })];
      return reply({
        clinicId: 'c1',
        email: 'maria@exemplo.test',
        delivered: false,
        inviteUrl: 'https://app.test/definir-senha?token=x',
      });
    };
    const dialog = await open('Aprovar');
    expect(dialog.getByText(/COREN-SP 123456 está\s+ativo/)).toBeVisible();
    expect(posts).toEqual([]);

    fireEvent.click(dialog.getByRole('button', { name: 'Conferi, aprovar' }));

    expect(await screen.findByLabelText('Link de convite')).toHaveValue(
      'https://app.test/definir-senha?token=x',
    );
    expect(posts).toEqual([{ url: `${LIST}/p1/approve`, body: null }]);
    const notice = screen.getByText(/o convite não saiu por e-mail/);
    expect(notice).toBeVisible();
    expect(notice).toHaveFocus();
    expect(
      screen.getByRole('link', { name: 'Abrir a conta criada' }),
    ).toHaveAttribute('href', '/plataforma/clinicas/c1');
    expect(await screen.findByText('Aprovado')).toBeVisible();
    expect(screen.getByText('Nenhum pedido à espera.')).toBeVisible();
  });

  it('Dado o convite enviado, Quando aprovar, Então confirma sem mostrar link', async () => {
    onPost = () =>
      reply({
        clinicId: 'c1',
        email: 'maria@exemplo.test',
        delivered: true,
        inviteUrl: null,
      });
    const dialog = await open('Aprovar');
    fireEvent.click(dialog.getByRole('button', { name: 'Conferi, aprovar' }));

    expect(
      await screen.findByText(
        'Conta criada. O convite foi enviado para maria@exemplo.test.',
      ),
    ).toBeVisible();
    expect(screen.queryByLabelText('Link de convite')).toBeNull();
  });

  it.each([
    [true, '  registro inativo ', 'registro inativo', /foi avisada por e-mail/],
    [false, '', null, /O aviso por e-mail não saiu/],
  ])(
    'Dado o aviso enviado = %s, Quando recusar, Então manda a observação e diz se o aviso saiu',
    async (notified, typed, note, message) => {
      onPost = () => reply({ notified });
      const dialog = await open('Recusar');
      fireEvent.change(dialog.getByLabelText(/Observação só para você/), {
        target: { value: typed },
      });
      fireEvent.click(dialog.getByRole('button', { name: 'Recusar pedido' }));

      expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
      expect(posts).toEqual([{ url: `${LIST}/p1/refuse`, body: { note } }]);
    },
  );

  it.each(['Aprovar', 'Recusar'] as const)(
    'Dado o diálogo de %s, Quando cancelar, Então nada é enviado',
    async (button) => {
      const dialog = await open(button);
      fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(posts).toEqual([]);
    },
  );

  it.each(['Aprovar', 'Recusar'] as const)(
    'Dado o diálogo de %s, Quando fechar no X, Então nada é enviado',
    async (button) => {
      const dialog = await open(button);
      fireEvent.click(dialog.getByRole('button', { name: 'Fechar' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(posts).toEqual([]);
    },
  );

  it('Dado erro do servidor, Quando decidir, Então mostra a mensagem no pedido e libera os botões', async () => {
    onPost = () => reply(null, 'Já existe profissional autônoma com este CPF');
    const dialog = await open('Aprovar');
    fireEvent.click(dialog.getByRole('button', { name: 'Conferi, aprovar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe profissional autônoma com este CPF',
    );
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeEnabled();
  });

  it('Dados pedidos decididos, Quando abrir, Então mostra situação, observação e a conta criada', async () => {
    rows = [
      request({
        id: 'r',
        status: 'refused',
        refusalNote: 'registro inativo',
        decidedAt: '2027-01-11T12:00:00.000Z',
      }),
    ];
    renderWithToast(<AccessRequests />);

    expect(await screen.findByText('Recusado')).toBeVisible();
    expect(screen.getByText('registro inativo')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Abrir a conta' })).toBeNull();
  });

  it('Dada a leitura no servidor, Quando abrir a página, Então a lista vem no HTML sem chamar /api', async () => {
    mocks.listAccessRequests.mockResolvedValue([
      request({ confirmedAt: null, phone: null }),
    ]);
    renderWithToast(
      (await resolveServerTree(await AccessRequestsPage())) as ReactElement,
    );

    expect(
      screen.getByRole('heading', { name: 'Maria Fictícia' }),
    ).toBeVisible();
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('Dada falha de leitura no servidor, Quando abrir a página, Então a tela busca por /api', async () => {
    mocks.listAccessRequests.mockRejectedValue(new Error('banco fora'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithToast(
      (await resolveServerTree(await AccessRequestsPage())) as ReactElement,
    );

    expect(
      await screen.findByRole('heading', { name: 'Maria Fictícia' }),
    ).toBeVisible();
  });

  it.each([
    [3, 'Pedidos de acesso (3)'],
    [0, 'Pedidos de acesso'],
  ])(
    'Dados %i pedidos à espera, Quando abrir /plataforma, Então o atalho diz "%s"',
    async (total, name) => {
      mocks.countAccessRequests.mockResolvedValue(total);
      renderWithToast(
        (await resolveServerTree(await PlatformPage())) as ReactElement,
      );

      expect(screen.getByRole('link', { name })).toHaveAttribute(
        'href',
        '/plataforma/pedidos',
      );
    },
  );

  it('Dada a tela de pedidos, Quando abrir, Então o menu marca Clínicas', () => {
    renderWithToast(<PlatformHeader />);

    expect(
      screen.getAllByRole('link', { current: 'page' })[0],
    ).toHaveTextContent('Clínicas');
  });
});
