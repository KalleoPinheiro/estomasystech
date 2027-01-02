import type { UserRole } from '@/domain/auth/user-role';
import type { SoloModeDto } from '@/lib/dto';
import {
  type StaffMenuItem,
  soloPending,
  staffPageLabel,
} from '@/lib/staff-menu';
import { STAFF_PAGES, type StaffPage } from '@/lib/staff-pages';

/**
 * Atalhos da barra inferior do celular (#428). O iOS limita a 5 itens, então o
 * que não cabe vai para "Mais" (`/mais`). Cada atalho aponta para uma tela de
 * `STAFF_PAGES`: a permissão continua vindo da matriz de autorização.
 */
export const MORE_HREF = '/mais';

export interface BottomNavItem {
  href: string;
  label: string;
  /** Rota de API de que a tela depende; `null` no "Mais", que todo papel abre. */
  api: string | null;
  /** O atalho exibe o contador de fotos aguardando triagem. */
  triageCount?: true;
}

const page = (href: StaffPage['href'], label?: string): BottomNavItem => {
  const found = STAFF_PAGES.find((p) => p.href === href) as StaffPage;
  return { href, label: label ?? found.label, api: found.api };
};

const HOJE = page('/');
const AGENDA = page('/agenda');
const PACIENTES = page('/pacientes');
const FATURAS = page('/faturamento', 'Faturas');
const TRIAGEM: BottomNavItem = { ...page('/triagem'), triageCount: true };
const MAIS: BottomNavItem = { href: MORE_HREF, label: 'Mais', api: null };

const BOTTOM_NAV_BY_ROLE: Partial<Record<UserRole, readonly BottomNavItem[]>> =
  {
    company_admin: [HOJE, AGENDA, PACIENTES, FATURAS, MAIS],
    atendente: [HOJE, AGENDA, PACIENTES, MAIS],
    profissional: [HOJE, AGENDA, TRIAGEM, PACIENTES, MAIS],
  };

/** Papel ainda desconhecido (identidade carregando ou conta de sistema). */
const DEFAULT_BOTTOM_NAV: readonly BottomNavItem[] = [
  HOJE,
  AGENDA,
  PACIENTES,
  MAIS,
];

export function bottomNavFor(role: UserRole | null): readonly BottomNavItem[] {
  return (role && BOTTOM_NAV_BY_ROLE[role]) || DEFAULT_BOTTOM_NAV;
}

export interface MoreGroup {
  title: string;
  pages: readonly StaffMenuItem[];
}

type MoreLayout = readonly { title: string; hrefs: readonly string[] }[];

const MORE_LAYOUT: MoreLayout = [
  {
    title: 'Atendimento',
    hrefs: [
      '/triagem',
      '/parceiros',
      '/profissionais',
      '/procedimentos',
      '/materiais',
    ],
  },
  {
    title: 'Gestão',
    hrefs: [
      '/faturamento',
      '/relatorios',
      '/repasses',
      '/auditoria',
      '/pedidos-titular',
    ],
  },
  { title: 'Conta', hrefs: ['/configuracoes', '/minha-conta'] },
];

/** A mesma divisão do menu curto de quem atende sozinha (DEV-273). */
const SOLO_MORE_LAYOUT: MoreLayout = [
  {
    title: 'Seu trabalho',
    hrefs: [
      '/faturamento',
      '/repasses',
      '/procedimentos',
      '/materiais',
      '/relatorios',
    ],
  },
  {
    title: 'De vez em quando',
    hrefs: [
      '/triagem',
      '/parceiros',
      '/profissionais',
      '/auditoria',
      '/pedidos-titular',
    ],
  },
  { title: 'Conta', hrefs: ['/configuracoes', '/minha-conta'] },
];

/**
 * Grupos da tela "Mais": tudo que o papel pode abrir e que não está na barra
 * inferior dele. Grupo sem item some. Para quem atende sozinha, o que está
 * esperando por ela vem primeiro (DEV-273).
 */
export function moreGroupsFor(
  role: UserRole | null,
  can: (api: string) => boolean,
  solo?: SoloModeDto | null,
): MoreGroup[] {
  const inBar = new Set(bottomNavFor(role).map((item) => item.href));
  const pending = solo ? soloPending(solo) : [];
  const raised = new Set<string>(pending.map(({ href }) => href));
  const layout = solo ? SOLO_MORE_LAYOUT : MORE_LAYOUT;
  const groups = layout.map(({ title, hrefs }) => ({
    title,
    pages: STAFF_PAGES.filter(
      (p) =>
        hrefs.includes(p.href) &&
        !inBar.has(p.href) &&
        !raised.has(p.href) &&
        can(p.api),
    ).map((p) => ({
      href: p.href,
      label: staffPageLabel(p, Boolean(solo)),
    })),
  }));
  return [{ title: 'Esperando você', pages: pending }, ...groups].filter(
    (group) => group.pages.length > 0,
  );
}
