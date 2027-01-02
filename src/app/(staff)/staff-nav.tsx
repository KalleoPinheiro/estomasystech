'use client';

import { Badge, headerClasses, Icon, Skeleton } from '@still-void/ui/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  type FocusEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useStaffAccess, useStaffIdentity } from '@/lib/staff-access';
import { type StaffMenuItem, staffMenuFor } from '@/lib/staff-menu';

/** Itens do menu mais longo (Admin) — o espaço reservado enquanto o papel carrega. */
const LOADING_ITEMS = 14;

const NAV_LIST = 'flex flex-col gap-3 max-lg:gap-0 pointer-coarse:gap-0';

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

/**
 * «Mais» do menu curto: entrar numa tela daqui abre a lista e sair recolhe;
 * depois, abrir e fechar é dela. A lista continua a mesma no DOM, e o foco do
 * teclado fica no link escolhido (DEV-273).
 */
function MoreItems({
  insideMore,
  children,
}: {
  insideMore: boolean;
  children: ReactNode;
}) {
  // O `open` do React fica no valor da montagem, e quem manda depois é o DOM:
  // ouvir `toggle` (assíncrono) reabria a lista com um evento atrasado.
  const [initiallyOpen] = useState(insideMore);
  const details = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    if (details.current) details.current.open = insideMore;
  }, [insideMore]);
  return (
    <details ref={details} open={initiallyOpen} className="group">
      <summary className="flex min-h-6 cursor-pointer items-center gap-1 text-ink-2 text-sm hover:text-ink max-lg:min-h-11 pointer-coarse:min-h-11">
        Mais
        <Icon
          name="chevron-down"
          className="transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className={`${NAV_LIST} mt-3 pl-3 max-lg:mt-0`}>{children}</div>
    </details>
  );
}

/**
 * A pendência que chega com a tela aberta tira o link dela de «Mais» e o põe no
 * menu. Se o foco estava justo nele, vai junto; se não, ninguém mexe no foco.
 */
function useFocusFollowsRaisedItem() {
  const nav = useRef<HTMLElement>(null);
  const focused = useRef<HTMLAnchorElement | null>(null);
  // Sem dependências: só depois do commit dá para ver que o link focado saiu.
  useEffect(() => {
    const link = focused.current;
    if (!link || link.isConnected) return;
    focused.current = null;
    if (document.activeElement !== document.body) return;
    nav.current
      ?.querySelector<HTMLElement>(`a[href="${link.getAttribute('href')}"]`)
      ?.focus({ preventScroll: true });
  });
  return {
    ref: nav,
    onFocus: ({ target }: FocusEvent<HTMLElement>) => {
      focused.current = target instanceof HTMLAnchorElement ? target : null;
    },
    onBlur: ({ target }: FocusEvent<HTMLElement>) => {
      // Trocar de janela também dispara `blur`, mas o foco continua no link.
      if (document.activeElement !== target) focused.current = null;
    },
  };
}

/**
 * Navegação do staff com os links do design system (`sv-header__link`, que já
 * garante o alvo mínimo de 24px da WCAG 2.5.8) e estado ativo derivado da rota.
 * No toque cada link tem 44px (`globals.css`, DEV-249) e o espaço entre eles sai,
 * para a lista não crescer demais; o esqueleto ocupa a mesma altura por item.
 * Só lista as telas que o papel da sessão pode usar (#199) — Atendente e
 * Profissional não caem mais em telas que respondem 403. Quem atende sozinha
 * vê o menu curto, com o resto sob «Mais» (DEV-273).
 */
export function StaffNav() {
  const pathname = usePathname();
  const can = useStaffAccess();
  const state = useStaffIdentity();
  const loading = state?.loading ?? false;
  const { main, more } = staffMenuFor(can, state?.identity?.solo);
  const insideMore = more.some((item) => isActive(pathname, item.href));
  const keepFocus = useFocusFollowsRaisedItem();

  // Até saber o papel, reserva o espaço do menu em vez de mostrar 6 itens e
  // depois acrescentar o resto, o que empurrava a barra toda (#482).
  if (loading) {
    return (
      <nav className="flex flex-col gap-3" aria-busy="true">
        {Array.from({ length: LOADING_ITEMS }, (_, i) => (
          <Skeleton
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders idênticos e estáticos
            key={i}
            className="h-6 w-full max-lg:h-8 pointer-coarse:h-8"
            aria-hidden="true"
          />
        ))}
        <span className="sr-only">Carregando menu…</span>
      </nav>
    );
  }

  const links = (items: readonly StaffMenuItem[]) =>
    items.map((item) => (
      <NavItem
        key={item.href}
        item={item}
        active={isActive(pathname, item.href)}
      />
    ));

  return (
    <nav {...keepFocus} className={NAV_LIST}>
      {links(main)}
      {more.length > 0 && (
        <MoreItems insideMore={insideMore}>{links(more)}</MoreItems>
      )}
    </nav>
  );
}

function NavItem({ item, active }: { item: StaffMenuItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      className={`${active ? headerClasses.linkActive : headerClasses.link}${item.count ? ' inline-flex items-center gap-2' : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      {item.label}
      {item.count && (
        <Badge variant="secondary" aria-label={`${item.count} esperando você`}>
          {item.count}
        </Badge>
      )}
    </Link>
  );
}
