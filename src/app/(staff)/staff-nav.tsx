'use client';

import { headerClasses, Skeleton } from '@still-void/ui/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  STAFF_PAGES,
  useStaffAccess,
  useStaffIdentity,
} from '@/lib/staff-access';

/** Itens do menu mais longo (Admin) — o espaço reservado enquanto o papel carrega. */
const LOADING_ITEMS = 14;

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

/**
 * Navegação do staff com os links do design system (`sv-header__link`, que já
 * garante o alvo mínimo de 24px da WCAG 2.5.8) e estado ativo derivado da rota.
 * No toque cada link tem 44px (`globals.css`, DEV-249) e o espaço entre eles sai,
 * para a lista não crescer demais; o esqueleto ocupa a mesma altura por item.
 * Só lista as telas que o papel da sessão pode usar (#199) — Atendente e
 * Profissional não caem mais em telas que respondem 403.
 */
export function StaffNav() {
  const pathname = usePathname();
  const can = useStaffAccess();
  const loading = useStaffIdentity()?.loading ?? false;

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

  return (
    <nav className="flex flex-col gap-3 max-lg:gap-0 pointer-coarse:gap-0">
      {STAFF_PAGES.filter((item) => can(item.api)).map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={active ? headerClasses.linkActive : headerClasses.link}
            aria-current={active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
