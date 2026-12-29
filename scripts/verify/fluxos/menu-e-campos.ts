import { expect } from '@playwright/test';
import type { Fluxo } from './tipos';

/**
 * O que vem pronto da `@still-void/ui` (DEV-222): menu lateral (coluna no desktop, gaveta no
 * celular), marca, filtro da agenda e campos de data e hora dos formulários.
 */
const fluxo: Fluxo = {
  titulo: 'Abrir o menu da equipe e os campos de data e hora',
  async passos({ page, print, largura }) {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    await print('hoje');

    if (largura < 1024) {
      await page.locator('.sv-app-sidebar-trigger').click();
      const gaveta = page.getByRole('dialog', { name: 'Navigation' });
      await expect(gaveta.getByRole('link', { name: 'Pacientes' })).toBeVisible();
      await print('menu-aberto');
      await page.keyboard.press('Escape');
      await expect(gaveta).toBeHidden();
    }

    await page.goto('/agenda');
    await page.getByRole('button', { name: '+ Nova consulta' }).click();
    const consulta = page.getByRole('dialog', { name: 'Nova consulta' });
    await consulta.getByLabel('Data *').fill('2030-03-15');
    await consulta.getByLabel('Início *').fill('14:30');
    await print('nova-consulta');

    await page.goto('/pacientes');
    await page.getByRole('button', { name: '+ Novo paciente' }).click();
    const paciente = page.getByRole('dialog', { name: 'Novo paciente' });
    await paciente.getByLabel('Data de nascimento').fill('1958-07-21');
    await print('novo-paciente');
  },
};

export default fluxo;
