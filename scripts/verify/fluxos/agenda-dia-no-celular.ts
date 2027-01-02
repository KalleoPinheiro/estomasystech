import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { changeAppointmentStatus } from '../../../e2e/support/api';
import { createTodayAppointment } from '../../../e2e/support/today-appointment';
import type { Fluxo } from './tipos';

/** AGE-RN-35: a Agenda abre no Dia no celular e no Mês no computador. */
const fluxo: Fluxo = {
  titulo: 'Agenda abre no Dia no celular',
  async passos({ page, print, largura }) {
    const celular = largura < 768;
    const hoje = await createTodayAppointment(page.request, {
      fullName: `Paciente Sintético ${randomBytes(3).toString('hex')}`,
      procedure: 'Troca de curativo',
    });
    // A gravação usa a janela de 360 px de um navegador de computador: o aviso de celular vai à mão.
    if (celular) await page.setExtraHTTPHeaders({ 'sec-ch-ua-mobile': '?1' });

    await page.goto('/agenda');
    const visoes = page
      .locator('#conteudo-principal')
      .getByRole('group', { name: 'Visão da agenda' });
    await expect(
      visoes.getByRole('button', {
        name: celular ? 'Dia' : 'Mês',
        exact: true,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    await print('agenda-ao-abrir');

    await visoes
      .getByRole('button', { name: celular ? 'Mês' : 'Dia', exact: true })
      .click();
    await expect(page).toHaveURL(celular ? /visao=mes/ : /visao=dia/);
    await page.reload();
    await expect(
      visoes.getByRole('button', {
        name: celular ? 'Mês' : 'Dia',
        exact: true,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    await print('visao-escolhida-depois-de-recarregar');

    await changeAppointmentStatus(page.request, hoje.id, 'cancel');
  },
};

export default fluxo;
