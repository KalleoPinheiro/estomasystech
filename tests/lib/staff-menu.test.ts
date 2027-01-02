import { describe, expect, it } from 'vitest';
import type { SoloModeDto } from '@/lib/dto';
import { deviceCookie } from '@/lib/practice-cookies';
import { staffMenuFor } from '@/lib/staff-menu';
import { canRoleAccess, STAFF_PAGES } from '@/lib/staff-pages';
import { moreGroupsFor } from '@/lib/staff-shortcuts';

const admin = (api: string) => canRoleAccess(api, 'company_admin');
const NADA: SoloModeDto = { pendingTriage: 0, pendingDataRequests: 0 };
const labels = (items: readonly { label: string }[]) =>
  items.map((item) => item.label);

describe('Feature: menu de quem atende sozinha (DEV-273)', () => {
  it('Dada quem atende sozinha, Quando abre o menu, Então vê o dia a dia e o resto sob «Mais»', () => {
    const { main, more } = staffMenuFor(admin, NADA);

    expect(labels(main)).toEqual([
      'Hoje',
      'Agenda',
      'Pacientes',
      'Faturamento',
      'Recebimentos',
      'Procedimentos',
      'Materiais',
      'Relatórios',
      'Configurações',
    ]);
    expect(labels(more).sort()).toEqual([
      'Auditoria',
      'Minha conta',
      'Parceiros',
      'Pedidos do titular',
      'Profissionais',
      'Triagem',
    ]);
  });

  it.each([[NADA], [{ pendingTriage: 2, pendingDataRequests: 1 }]])(
    'Dadas as pendências %o, Quando monta o menu, Então nenhuma tela some nem se repete',
    (solo) => {
      const { main, more } = staffMenuFor(admin, solo);
      const hrefs = [...main, ...more].map((item) => item.href);

      expect(hrefs.sort()).toEqual(STAFF_PAGES.map((page) => page.href).sort());
    },
  );

  it('Dado foto e pedido esperando, Quando monta o menu, Então os dois sobem depois de Pacientes com o número', () => {
    const { main } = staffMenuFor(admin, {
      pendingTriage: 2,
      pendingDataRequests: 1,
    });

    expect(main.slice(2, 6)).toEqual([
      { href: '/pacientes', label: 'Pacientes' },
      { href: '/triagem', label: 'Triagem', count: 2 },
      { href: '/pedidos-titular', label: 'Pedidos do titular', count: 1 },
      { href: '/faturamento', label: 'Faturamento' },
    ]);
  });

  it('Dada a equipe, Quando monta o menu, Então ele segue completo, com Repasses e sem «Mais»', () => {
    const { main, more } = staffMenuFor(admin);

    expect(labels(main)).toEqual(STAFF_PAGES.map((page) => page.label));
    expect(more).toEqual([]);
  });
});

describe('Feature: tela Mais de quem atende sozinha (DEV-273)', () => {
  it('Dado um pedido esperando, Quando abre a tela Mais, Então ele vem primeiro e não se repete embaixo', () => {
    const groups = moreGroupsFor('company_admin', admin, {
      pendingTriage: 0,
      pendingDataRequests: 1,
    });

    expect(
      groups.map(({ title, pages }) => [title, labels(pages)]),
    ).toMatchObject([
      ['Esperando você', ['Pedidos do titular']],
      [
        'Seu trabalho',
        ['Procedimentos', 'Materiais', 'Recebimentos', 'Relatórios'].sort(
          (a, b) => orderOf(a) - orderOf(b),
        ),
      ],
      ['De vez em quando', expect.not.arrayContaining(['Pedidos do titular'])],
      ['Conta', expect.arrayContaining(['Configurações', 'Minha conta'])],
    ]);
  });

  it('Dada nenhuma pendência, Quando abre a tela Mais, Então o grupo de espera não aparece', () => {
    const titles = moreGroupsFor('company_admin', admin, NADA).map(
      (group) => group.title,
    );

    expect(titles).toEqual(['Seu trabalho', 'De vez em quando', 'Conta']);
  });
});

/** Ordem das telas no menu completo, que a tela Mais segue. */
function orderOf(label: string): number {
  return STAFF_PAGES.findIndex(
    (page) => page.label === (label === 'Recebimentos' ? 'Repasses' : label),
  );
}

describe('Feature: lembrança por aparelho (DEV-273)', () => {
  it('Dado um valor, Então o cookie dura um ano; sem valor, apaga', () => {
    expect(deviceCookie('x', 'prof-1')).toBe(
      'x=prof-1; Path=/; Max-Age=31536000; SameSite=Lax',
    );
    expect(deviceCookie('x', null)).toBe('x=; Path=/; Max-Age=0; SameSite=Lax');
  });
});
