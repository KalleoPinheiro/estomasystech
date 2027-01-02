import type { SoloModeDto } from '@/lib/dto';
import { STAFF_PAGES, type StaffPage } from '@/lib/staff-pages';

/** Item de menu: a tela, o nome dela para esta pessoa e o que está esperando. */
export interface StaffMenuItem {
  href: StaffPage['href'];
  label: string;
  /** Pendências que fizeram o item subir para o menu (DEV-273). */
  count?: number;
}

export interface StaffMenu {
  main: StaffMenuItem[];
  /** Vai sob «Mais»; vazio para quem vê o menu completo. */
  more: StaffMenuItem[];
}

/** Atendendo sozinha, Repasses mostra o que ela recebeu: o nome acompanha. */
export const SOLO_PAYOUTS_LABEL = 'Recebimentos';

const SOLO_MAIN: readonly StaffPage['href'][] = [
  '/',
  '/agenda',
  '/pacientes',
  '/faturamento',
  '/repasses',
  '/procedimentos',
  '/materiais',
  '/relatorios',
  '/configuracoes',
];

/** Posição em que as pendências entram: logo depois de Hoje, Agenda e Pacientes. */
const PENDING_POSITION = 3;

export function staffPageLabel(page: StaffPage, solo: boolean): string {
  return solo && page.href === '/repasses' ? SOLO_PAYOUTS_LABEL : page.label;
}

/** O que espera por ela e, no menu curto, ficaria escondido sob «Mais». */
export function soloPending(solo: SoloModeDto): StaffMenuItem[] {
  const items: StaffMenuItem[] = [
    { href: '/triagem', label: 'Triagem', count: solo.pendingTriage },
    {
      href: '/pedidos-titular',
      label: 'Pedidos do titular',
      count: solo.pendingDataRequests,
    },
  ];
  return items.filter((item) => item.count);
}

/**
 * Menu da equipe (DEV-273): completo para todos, e curto para quem atende
 * sozinha. Nenhuma tela some: o que não é do dia a dia fica sob «Mais», e
 * pedido do titular ou foto esperando volta ao menu. Esconder é só UX; quem
 * pode abrir cada tela continua sendo a matriz de autorização (`can`).
 */
export function staffMenuFor(
  can: (api: string) => boolean,
  solo?: SoloModeDto | null,
): StaffMenu {
  const pages = STAFF_PAGES.filter((page) => can(page.api));
  const item = (page: StaffPage): StaffMenuItem => ({
    href: page.href,
    label: staffPageLabel(page, Boolean(solo)),
  });
  if (!solo) return { main: pages.map(item), more: [] };

  const pending = soloPending(solo);
  const raised = new Set(pending.map(({ href }) => href));
  const main = SOLO_MAIN.flatMap((href) =>
    pages.filter((page) => page.href === href).map(item),
  );
  main.splice(PENDING_POSITION, 0, ...pending);
  return {
    main,
    more: pages
      .filter(({ href }) => !SOLO_MAIN.includes(href) && !raised.has(href))
      .map(item),
  };
}
