import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { createProfessional } from '../../../e2e/support/api';
import type { Fluxo } from './tipos';

/** #1256: pausa de almoço e horário do profissional digitados e exibidos em 24h. */
const fluxo: Fluxo = {
  titulo: 'Hora em 24h nas Configurações e no horário do profissional',
  async passos({ page, print }) {
    const profissional = await createProfessional(page.request, {
      fullName: `Aa Enf. Sintética ${randomBytes(3).toString('hex')}`,
    });

    await page.goto('/configuracoes/horarios');
    const pausa = page.getByRole('checkbox', { name: 'Pausa para almoço' });
    await expect(pausa).toBeVisible();
    if (!(await pausa.isChecked())) await pausa.check();
    const fim = page.getByLabel('Fim da pausa');
    await fim.fill('');
    await fim.pressSequentially('1330');
    await expect(fim).toHaveValue('13:30');
    await page.getByRole('button', { name: 'Salvar grade' }).click();
    await expect(page.getByText(/Grade salva/).first()).toBeVisible();
    await print('pausa-de-almoco');

    await page.goto('/profissionais');
    await page
      .getByRole('row')
      .filter({ hasText: profissional.fullName })
      .getByRole('button', { name: 'Horários' })
      .click();
    const janela = page.getByRole('dialog', { name: /^Horários/ });
    await janela.getByRole('checkbox', { name: 'Quarta' }).check();
    const fimDaQuarta = janela.getByLabel('Quarta: fim');
    await fimDaQuarta.fill('');
    await fimDaQuarta.pressSequentially('1630');
    await expect(fimDaQuarta).toHaveValue('16:30');
    await print('horario-do-profissional');
    await janela.getByRole('button', { name: 'Salvar horários' }).click();
    await expect(janela).toBeHidden();
  },
};

export default fluxo;
