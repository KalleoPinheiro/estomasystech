import { ThemeProvider } from '@still-void/ui/react/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StaffLayoutClient } from '@/app/(staff)/staff-layout-client';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * #544, DEV-222: o HTML do servidor já traz o menu lateral no fluxo da página.
 * Se ele só entrasse depois da hidratação, o conteúdo saltaria 224 px para a
 * direita em todo desktop (CLS ~0,18). Desde a `@still-void/ui@3.6.0` quem
 * garante isso é o `SidebarProvider`, sem espaço reservado pelo app.
 */
describe('Feature: menu lateral no HTML do servidor (CLS, #544)', () => {
  it('Dado o layout da equipe, Quando renderiza no servidor, Então o menu sai como <aside> antes do conteúdo', () => {
    const html = renderToString(
      <ThemeProvider>
        <StaffLayoutClient initialVersion={null}>
          <p>conteúdo da tela</p>
        </StaffLayoutClient>
      </ThemeProvider>,
    );

    const aside = html.search(/<aside[^>]*class="[^"]*\bsv-app-sidebar\b/);
    expect(aside).toBeGreaterThan(-1);
    expect(aside).toBeLessThan(html.indexOf('conteúdo da tela'));
    expect(html).not.toMatch(/sv-app-shell[^>]*data-mobile/);
  });
});
