// @vitest-environment jsdom

import { ThemeProvider } from '@still-void/ui/react/client';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithToast } from '@/../tests/support/render-with-toast';
import { PracticeCards } from '@/app/(staff)/_hoje/practice-cards';
import { ClosuresSection } from '@/app/(staff)/configuracoes/closures-section';
import { IdentitySection } from '@/app/(staff)/configuracoes/identity-section';
import SettingsPage from '@/app/(staff)/configuracoes/page';
import MorePage from '@/app/(staff)/mais/page';
import OwnAccountPage from '@/app/(staff)/minha-conta/page';
import { generateMetadata } from '@/app/(staff)/repasses/page';
import { SidebarIdentity } from '@/app/(staff)/staff-layout-client';
import { StaffNav } from '@/app/(staff)/staff-nav';
import { BottomNav } from '@/components/app-shell/bottom-nav';
import { staffDocumentTitle } from '@/components/app-shell/use-staff-document-title';
import type { Session } from '@/lib/auth/session';
import type { SidebarIdentityDto } from '@/lib/dto';
import { StaffIdentityProvider } from '@/lib/staff-access';
import { identityFor } from '../support/staff-identity';

const state = vi.hoisted(() => ({
  pathname: '/',
  cookies: {} as Record<string, string>,
  practice: null as unknown,
  steps: { schedule: false, procedures: false, email: false },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name in state.cookies ? { name, value: state.cookies[name] } : undefined,
  }),
}));
vi.mock('@/lib/server/session', () => ({
  requireStaffPage: async () => ({ role: 'company_admin' }),
  requireStaffPageFor: async () => ({ role: 'company_admin' }),
}));
vi.mock('@/lib/server/data/practice', () => ({
  getPractice: async () => state.practice,
  getSoloMode: async () =>
    (state.practice as { solo?: unknown } | null)?.solo ?? null,
}));
vi.mock('@/lib/server/data/first-steps', () => ({
  readFirstSteps: async () => state.steps,
}));

const soloWith = (pendingTriage = 0, pendingDataRequests = 0) => ({
  kind: 'solo',
  professionalId: 'prof-1',
  solo: { pendingTriage, pendingDataRequests },
});

const identity = (
  overrides: Partial<SidebarIdentityDto> = {},
): SidebarIdentityDto => ({ ...identityFor('company_admin'), ...overrides });

const mount = (ui: ReactElement, overrides?: Partial<SidebarIdentityDto>) =>
  renderWithToast(
    <StaffIdentityProvider initialIdentity={identity(overrides)}>
      {ui}
    </StaffIdentityProvider>,
  );

const SOLO = { solo: { pendingTriage: 0, pendingDataRequests: 0 } };
const PENDING = { solo: { pendingTriage: 2, pendingDataRequests: 1 } };

function stubFetch(data: (url: string) => unknown = () => null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({
        success: true,
        data: data(String(url)),
        error: null,
      }),
    })),
  );
}

const session = { role: 'company_admin' } as Session;
const openCards = async () => render(await PracticeCards({ session }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  state.pathname = '/';
  state.cookies = {};
  state.practice = null;
  state.steps = { schedule: false, procedures: false, email: false };
  for (const name of [
    'estomasystech_passos_ocultos',
    'estomasystech_atendia_sozinha',
  ]) {
    // biome-ignore lint/suspicious/noDocumentCookie: limpeza do jsdom entre os testes
    document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
});

describe('Feature: menu lateral de quem atende sozinha (DEV-273)', () => {
  it('Dada uma tela do dia a dia, Quando vê o menu, Então «Mais» está recolhido e guarda o resto', () => {
    mount(<StaffNav />, SOLO);

    expect(screen.getByRole('link', { name: 'Recebimentos' })).toHaveAttribute(
      'href',
      '/repasses',
    );
    expect(screen.queryByRole('link', { name: 'Repasses' })).toBeNull();
    const more = screen.getByText('Mais').closest('details');
    expect(more).not.toHaveAttribute('open');
    expect(more).toHaveTextContent('Auditoria');
    expect(more).toHaveTextContent('Pedidos do titular');
  });

  it('Dada uma tela de dentro de «Mais», Quando vê o menu, Então a lista está aberta com a tela marcada', () => {
    state.pathname = '/auditoria';
    mount(<StaffNav />, SOLO);

    expect(screen.getByText('Mais').closest('details')).toHaveAttribute('open');
    expect(screen.getByRole('link', { name: 'Auditoria' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('Dadas pendências, Quando vê o menu, Então Triagem e Pedidos do titular sobem com o número', () => {
    mount(<StaffNav />, PENDING);

    const triage = screen.getByRole('link', { name: /^Triagem/ });
    expect(triage).toHaveTextContent('2');
    expect(triage.closest('details')).toBeNull();
    expect(
      screen.getByRole('link', { name: /^Pedidos do titular/ }),
    ).toHaveTextContent('1');
  });

  it('Dada a barra do celular, Quando há pendência, Então «Mais» mostra a soma; sem pendência, nada', () => {
    stubFetch();
    mount(<BottomNav />, PENDING);
    expect(screen.getByLabelText('3 esperando você')).toBeInTheDocument();
    cleanup();

    mount(<BottomNav />, SOLO);
    expect(screen.queryByLabelText(/esperando você/)).toBeNull();
  });

  it('Dada a tela Mais, Quando há foto esperando, Então ela abre a lista com o número', async () => {
    state.practice = soloWith(4);
    render(<ThemeProvider>{await MorePage()}</ThemeProvider>);

    expect(
      screen.getByRole('heading', { name: 'Esperando você' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('4 esperando você')).toBeInTheDocument();
  });

  it('Dada a tela de dinheiro, Quando abre, Então a aba diz Recebimentos só para ela', async () => {
    expect(staffDocumentTitle('/repasses', true)).toBe(
      'Recebimentos — EstomaSysTech',
    );
    expect(staffDocumentTitle('/repasses')).toBe('Repasses — EstomaSysTech');

    expect(await generateMetadata()).toEqual({});
    state.practice = soloWith();
    expect(JSON.stringify(await generateMetadata())).toContain('Recebimentos');
  });
});

describe('Feature: primeiros passos na tela Hoje (DEV-273)', () => {
  it('Dado um item pronto, Quando abre a Hoje, Então mostra o que falta com o caminho de cada um', async () => {
    state.practice = soloWith();
    state.steps = { schedule: true, procedures: false, email: false };
    await openCards();

    expect(screen.getByText(/Faltam 2 itens/)).toHaveTextContent(
      'Você já pode atender enquanto isso.',
    );
    expect(
      screen.getByRole('link', { name: /Cadastrar procedimentos e preços/ }),
    ).toHaveAttribute('href', '/procedimentos');
    expect(
      screen.queryByRole('link', { name: /Conferir seus horários/ }),
    ).toBeNull();
    expect(document.cookie).toContain('estomasystech_atendia_sozinha=prof-1');
  });

  it('Dado que ela oculta, Quando volta à Hoje neste aparelho, Então o cartão não aparece', async () => {
    state.practice = soloWith();
    state.steps = { schedule: true, procedures: true, email: false };
    await openCards();
    expect(screen.getByText(/Falta 1 item/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Ocultar neste aparelho' }),
    );
    expect(screen.queryByText('Para deixar do seu jeito')).toBeNull();
    expect(document.cookie).toContain('estomasystech_passos_ocultos=prof-1');
    cleanup();

    state.cookies = { estomasystech_passos_ocultos: 'prof-1' };
    await openCards();
    expect(screen.queryByText('Para deixar do seu jeito')).toBeNull();
  });

  it('Dado outro cadastro no mesmo aparelho, Quando abre a Hoje, Então a escolha anterior não vale', async () => {
    state.practice = soloWith();
    state.cookies = { estomasystech_passos_ocultos: 'prof-9' };
    await openCards();

    expect(screen.getByText('Para deixar do seu jeito')).toBeInTheDocument();
  });

  it('Dado tudo pronto, Quando abre a Hoje, Então o cartão some', async () => {
    state.practice = soloWith();
    state.steps = { schedule: true, procedures: true, email: true };
    await openCards();

    expect(screen.queryByText('Para deixar do seu jeito')).toBeNull();
  });

  it('Dada a equipe que cresceu, Quando abre a Hoje, Então avisa até ela dizer «Entendi»', async () => {
    state.practice = { kind: 'team', professionalId: 'prof-1' };
    state.cookies = { estomasystech_atendia_sozinha: 'prof-1' };
    // biome-ignore lint/suspicious/noDocumentCookie: estado de quem atendia sozinha
    document.cookie = 'estomasystech_atendia_sozinha=prof-1; Path=/';
    await openCards();

    expect(screen.getByText('Sua equipe cresceu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(screen.queryByText('Sua equipe cresceu')).toBeNull();
    expect(document.cookie).not.toContain('atendia_sozinha');
  });

  it('Dada equipe de sempre ou Admin que não atende, Quando abre a Hoje, Então nada aparece', async () => {
    state.practice = { kind: 'team', professionalId: 'prof-1' };
    expect((await openCards()).container).toBeEmptyDOMElement();
    state.practice = null;
    expect((await openCards()).container).toBeEmptyDOMElement();
  });
});

describe('Feature: textos que falam com ela (DEV-273)', () => {
  it('Dada quem atende sozinha, Quando olha o menu, Então a conta é «Conta principal»', () => {
    mount(<SidebarIdentity />, SOLO);

    expect(screen.getByText('Conta principal')).toBeInTheDocument();
  });

  it('Dado cadastro com CPF, Quando abre Configurações, Então o resumo fala de CPF e COREN', async () => {
    stubFetch();
    mount(<SettingsPage />, { individual: true });

    expect(
      await screen.findByText(
        'Seu nome, CPF e COREN, como saem nos documentos.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Razão social, CNPJ/)).toBeNull();
  });

  it('Dada quem atende sozinha, Quando abre Feriados e Identidade, Então os textos não supõem equipe', async () => {
    stubFetch((url) => (url.includes('closures') ? [] : null));
    mount(<ClosuresSection />, SOLO);
    expect(screen.getByText(/Dias em que você não atende/)).toHaveTextContent(
      'Nenhum agendamento cai nesses dias.',
    );
    cleanup();

    stubFetch(() => identity(SOLO));
    mount(<IdentitySection />, SOLO);
    expect(
      await screen.findByText(/Cor e tema padrão do seu sistema/),
    ).toBeInTheDocument();
  });

  it('Dada quem atende sozinha com segundo fator, Quando abre Minha conta, Então o pedido vai ao suporte', async () => {
    stubFetch((url) =>
      url === '/api/me'
        ? {
            email: 'ana@clinica.com',
            role: 'company_admin',
            mfa: { policy: 'optional', enrolled: true },
          }
        : null,
    );
    mount(<OwnAccountPage />, SOLO);

    expect(
      await screen.findByText(/fale com o suporte do EstomaSysTech/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Aparece no seu menu/)).toBeInTheDocument();
  });
});
