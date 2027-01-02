// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FirstStepsCard,
  TeamGrewNotice,
} from '@/app/(staff)/_hoje/practice-notes';
import { SettingsIndex } from '@/app/(staff)/configuracoes/settings-index';
import { SoloResult } from '@/app/(staff)/repasses/solo-result';
import { StaffNav } from '@/app/(staff)/staff-nav';
import { MAIN_CONTENT_ID } from '@/components/app-shell/skip-link';
import type { PayoutStatementDto, SidebarIdentityDto } from '@/lib/dto';
import {
  FIRST_STEPS_HIDDEN_COOKIE,
  isRememberedOnDevice,
  rememberOnDevice,
} from '@/lib/practice-cookies';
import { StaffIdentityProvider } from '@/lib/staff-access';
import { identityFor } from '../support/staff-identity';

const nav = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const soloIdentity = (
  pendingTriage = 0,
  pendingDataRequests = 0,
): SidebarIdentityDto => ({
  ...identityFor('company_admin'),
  solo: { pendingTriage, pendingDataRequests },
});

const fetchMock = vi.fn();
const answer = (data: unknown, ok = true) => ({
  ok,
  status: ok ? 200 : 500,
  json: async () => ({ success: ok, data, error: ok ? null : 'falhou' }),
});

beforeEach(() => {
  nav.pathname = '/';
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rememberOnDevice(FIRST_STEPS_HIDDEN_COOKIE, null);
});

const shell = (identity: SidebarIdentityDto) => (
  <StaffIdentityProvider initialIdentity={identity}>
    <StaffNav />
  </StaffIdentityProvider>
);

const setVisibility = (value: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(value);
  fireEvent(document, new Event('visibilitychange'));
};

const triageLink = () => screen.getByRole('link', { name: /^Triagem/ });

describe('Feature: repasse devido a colega desativada (DEV-273)', () => {
  const row = (overrides: Partial<PayoutStatementDto>) =>
    ({
      professionalId: 'own',
      professionalName: 'Enf. Dona',
      active: true,
      payableCents: 9_000,
      pendingCents: 0,
      ...overrides,
    }) as PayoutStatementDto;
  const colleague = {
    professionalId: 'ex',
    professionalName: 'Enf. Colega',
    active: false,
  };

  const open = (...rows: PayoutStatementDto[]) =>
    render(
      <SoloResult
        result={{ receivedCents: 30_000, receivableCents: 0 }}
        receivedInMonthCents={30_000}
        rows={rows}
        period="2026-12"
      >
        <p>quadro</p>
      </SoloResult>,
    );

  it('Dada a colega desativada com valor liberado, Quando abre, Então avisa quem e quanto antes do resultado, com o quadro aberto', () => {
    const { container } = open(
      row({}),
      row({ ...colleague, payableCents: 4_000 }),
    );

    const notice = screen.getByRole('region', { name: 'Repasse a pagar' });
    expect(notice).toHaveTextContent(
      /Enf\. Colega \(cadastro desativado\): R\$\s40,00/,
    );
    expect(notice).not.toHaveTextContent('Enf. Dona');
    expect(container.textContent?.indexOf('Repasse a pagar')).toBeLessThan(
      container.textContent?.indexOf('Seu resultado em') ?? 0,
    );
    const board = container.querySelector('details');
    expect(board).toHaveAttribute('open');
    expect(
      screen.getByRole('link', { name: 'Ir para o fechamento' }),
    ).toHaveAttribute('href', `#${board?.id}`);
    expect(screen.queryByText(/você não precisa fechar repasse/)).toBeNull();
  });

  it('Dado o mês já fechado para a colega, Quando abre, Então aponta o fechamento seguinte e não manda registrar aqui', () => {
    const { container } = open(
      row({}),
      row({
        ...colleague,
        payableCents: 4_000,
        closedPayout: {} as PayoutStatementDto['closedPayout'],
      }),
    );

    expect(
      screen.getByRole('region', { name: 'Repasse a pagar' }),
    ).toHaveTextContent(/R\$\s40,00/);
    expect(
      screen.getByRole('link', { name: 'Ir para Janeiro de 2027' }),
    ).toHaveAttribute('href', '/repasses?month=2027-01');
    expect(
      screen.queryByRole('link', { name: 'Ir para o fechamento' }),
    ).toBeNull();
    expect(screen.queryByText(/registrar o pagamento aqui/)).toBeNull();
    expect(container.querySelector('details')).not.toHaveAttribute('open');
  });

  it('Dado nada devido a quem saiu, Quando abre, Então não há aviso e o quadro segue recolhido', () => {
    const { container } = open(
      row({}),
      row({ ...colleague, payableCents: 0 }),
      row({ ...colleague, professionalId: 'estorno', payableCents: -500 }),
    );

    expect(screen.queryByText('Repasse a pagar')).toBeNull();
    expect(container.querySelector('details')).not.toHaveAttribute('open');
    expect(
      screen.getByText(/você não precisa fechar repasse/),
    ).toBeInTheDocument();
  });
});

describe('Feature: pendência que chega com o sistema aberto (DEV-273)', () => {
  it('Dada a carga, Quando o menu monta, Então nada é pedido à API', () => {
    render(shell(soloIdentity()));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Dada a foto que chega durante o uso, Quando troca de tela, Então Triagem sobe ao menu com o número', async () => {
    const identity = soloIdentity();
    const { rerender } = render(shell(identity));
    expect(triageLink().closest('details')).not.toBeNull();

    fetchMock.mockResolvedValue(answer(soloIdentity(1)));
    nav.pathname = '/pacientes';
    rerender(shell(identity));

    expect(await screen.findByLabelText('1 esperando você')).toBeVisible();
    expect(triageLink().closest('details')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('Dada a aba em segundo plano, Quando ela volta, Então relê; ao sair, não', async () => {
    render(shell(soloIdentity()));
    fetchMock.mockResolvedValue(answer(soloIdentity(0, 2)));

    setVisibility('hidden');
    expect(fetchMock).not.toHaveBeenCalled();
    setVisibility('visible');

    expect(await screen.findByLabelText('2 esperando você')).toBeVisible();
  });

  it('Dada a falha da releitura, Quando troca de tela, Então o menu fica como estava', async () => {
    const identity = soloIdentity(3);
    const { rerender } = render(shell(identity));
    fetchMock.mockResolvedValue(answer(null, false));
    nav.pathname = '/agenda';
    rerender(shell(identity));
    await act(async () => {});

    expect(fetchMock).toHaveBeenCalled();
    expect(screen.getByLabelText('3 esperando você')).toBeVisible();
  });

  it('Dado o layout refeito pelo servidor, Quando a releitura era anterior, Então vale o dado do servidor', async () => {
    const first = soloIdentity();
    const { rerender } = render(shell(first));
    fetchMock.mockResolvedValue(answer(soloIdentity(1)));
    nav.pathname = '/triagem';
    rerender(shell(first));
    await screen.findByLabelText('1 esperando você');

    rerender(shell(soloIdentity(0)));
    expect(screen.queryByLabelText(/esperando você/)).toBeNull();
  });

  it('Dada a resposta que chega depois de outra troca de tela, Quando resolve, Então é descartada', async () => {
    const identity = soloIdentity();
    let late: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        late = resolve;
      }),
    );
    const { rerender } = render(shell(identity));
    nav.pathname = '/agenda';
    rerender(shell(identity));
    fetchMock.mockResolvedValue(answer(soloIdentity(0)));
    nav.pathname = '/pacientes';
    rerender(shell(identity));
    await act(async () => late(answer(soloIdentity(7))));

    expect(screen.queryByLabelText('7 esperando você')).toBeNull();
  });

  it('Dadas duas voltas à aba, Quando a resposta antiga chega por último, Então vale a mais nova', async () => {
    let old: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        old = resolve;
      }),
    );
    render(shell(soloIdentity()));
    setVisibility('visible');
    fetchMock.mockResolvedValue(answer(soloIdentity(2)));
    setVisibility('visible');
    await screen.findByLabelText('2 esperando você');
    await act(async () => old(answer(soloIdentity(0))));

    expect(screen.getByLabelText('2 esperando você')).toBeVisible();
  });

  it('Dada a identidade que o servidor não leu, Quando a busca a recupera e ela troca de tela, Então também relê', async () => {
    const withoutSeed = (
      <StaffIdentityProvider>
        <StaffNav />
      </StaffIdentityProvider>
    );
    fetchMock.mockResolvedValueOnce(answer(soloIdentity()));
    const { rerender } = render(withoutSeed);
    await screen.findByRole('link', { name: 'Recebimentos' });

    fetchMock.mockResolvedValue(answer(soloIdentity(1)));
    nav.pathname = '/agenda';
    rerender(
      <StaffIdentityProvider>
        <StaffNav />
      </StaffIdentityProvider>,
    );
    expect(await screen.findByLabelText('1 esperando você')).toBeVisible();
  });

  it('Dada a equipe com mais gente, Quando troca de tela, Então não há chamada nova', () => {
    const team = identityFor('company_admin');
    const { rerender } = render(shell(team));
    nav.pathname = '/agenda';
    rerender(shell(team));
    setVisibility('visible');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Feature: o teclado não perde o lugar (DEV-273)', () => {
  it('Dado o foco num link de «Mais», Quando entra na tela dele, Então o foco continua nele e a lista abre', async () => {
    const identity = soloIdentity();
    fetchMock.mockResolvedValue(answer(identity));
    const { rerender } = render(shell(identity));
    const more = screen.getByText('Mais').closest('details');
    const link = screen.getByRole('link', { name: 'Auditoria' });
    link.focus();

    nav.pathname = '/auditoria';
    await act(async () => rerender(shell(identity)));

    expect(link).toBeInTheDocument();
    expect(link).toHaveFocus();
    expect(more).toHaveAttribute('open');

    nav.pathname = '/agenda';
    await act(async () => rerender(shell(identity)));
    expect(more).not.toHaveAttribute('open');
  });

  it('Dada a lista aberta, Quando ela a fecha, Então fica fechada', () => {
    nav.pathname = '/auditoria';
    render(shell(soloIdentity()));
    const more = screen
      .getByText('Mais')
      .closest('details') as HTMLDetailsElement;
    more.open = false;
    fireEvent(more, new Event('toggle'));
    expect(more).not.toHaveAttribute('open');
  });

  it('Dado o foco em Triagem sob «Mais», Quando a foto chega e o link sobe, Então o foco vai junto', async () => {
    const identity = soloIdentity();
    const { rerender } = render(shell(identity));
    triageLink().focus();
    fetchMock.mockResolvedValue(answer(soloIdentity(1)));
    nav.pathname = '/triagem';
    rerender(shell(identity));

    await screen.findByLabelText('1 esperando você');
    await waitFor(() => expect(triageLink()).toHaveFocus());
  });

  it('Dado o foco em outro lugar, Quando a foto chega em Triagem, Então o menu não o rouba', async () => {
    const identity = soloIdentity();
    nav.pathname = '/triagem';
    render(shell(identity));
    const agenda = screen.getByRole('link', { name: 'Agenda' });
    agenda.focus();
    fetchMock.mockResolvedValue(answer(soloIdentity(1)));
    setVisibility('visible');

    await screen.findByLabelText('1 esperando você');
    expect(agenda).toHaveFocus();
  });

  it('Dado o foco em Triagem a partir de outra tela, Quando a foto chega, Então o foco vai junto', async () => {
    nav.pathname = '/agenda';
    render(shell(soloIdentity()));
    (screen.getByText('Mais').closest('details') as HTMLDetailsElement).open =
      true;
    triageLink().focus();
    fetchMock.mockResolvedValue(answer(soloIdentity(1)));
    setVisibility('visible');

    await screen.findByLabelText('1 esperando você');
    await waitFor(() => expect(triageLink()).toHaveFocus());
  });

  it('Dado que o menu não tinha o foco, Quando a foto chega em Triagem, Então ele não o pega', async () => {
    nav.pathname = '/triagem';
    render(shell(soloIdentity()));
    triageLink().focus();
    triageLink().blur();
    fetchMock.mockResolvedValue(answer(soloIdentity(1)));
    setVisibility('visible');

    await screen.findByLabelText('1 esperando você');
    expect(document.body).toHaveFocus();
  });

  it('Dado o aviso da equipe, Quando diz «Entendi», Então o foco vai para o conteúdo', () => {
    render(
      <main id={MAIN_CONTENT_ID} tabIndex={-1}>
        <TeamGrewNotice />
      </main>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(screen.getByRole('main')).toHaveFocus();
  });
});

describe('Feature: ocultar e trazer de volta os primeiros passos (DEV-273)', () => {
  const STEPS = { schedule: true, procedures: false, email: false };

  it('Dado o cartão, Quando oculta, Então o foco fica na frase que diz onde ele volta', () => {
    render(<FirstStepsCard steps={STEPS} professionalId="prof-1" />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Ocultar neste aparelho' }),
    );

    const note = screen.getByText(/Primeiros passos ocultos neste aparelho/);
    expect(note).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Configurações' })).toHaveAttribute(
      'href',
      '/configuracoes',
    );
    expect(isRememberedOnDevice(FIRST_STEPS_HIDDEN_COOKIE)).toBe(true);
  });

  const SHOW = 'Mostrar os primeiros passos na tela Hoje';
  const settings = (identity: SidebarIdentityDto) =>
    render(
      <StaffIdentityProvider initialIdentity={identity}>
        <SettingsIndex />
      </StaffIdentityProvider>,
    );

  it('Dados os passos ocultos, Quando pede para mostrar em Configurações, Então a lembrança some e o foco segue para Hoje', () => {
    rememberOnDevice(FIRST_STEPS_HIDDEN_COOKIE, 'prof-1');
    settings(soloIdentity());
    fireEvent.click(screen.getByRole('button', { name: SHOW }));

    expect(isRememberedOnDevice(FIRST_STEPS_HIDDEN_COOKIE)).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent(
      'O que ainda falta configurar volta a aparecer na tela Hoje.',
    );
    const link = screen.getByRole('link', { name: 'Ir para Hoje' });
    expect(link).toHaveAttribute('href', '/');
    expect(link).toHaveFocus();
  });

  it('Dado nada oculto, ou uma equipe, Quando abre Configurações, Então o botão não existe', () => {
    settings(soloIdentity());
    expect(screen.queryByRole('button', { name: SHOW })).toBeNull();
    cleanup();

    rememberOnDevice(FIRST_STEPS_HIDDEN_COOKIE, 'prof-1');
    settings(identityFor('company_admin'));
    expect(screen.queryByRole('button', { name: SHOW })).toBeNull();
  });
});
