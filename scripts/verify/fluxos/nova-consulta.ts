import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { createPatient } from '../../../e2e/support/api';
import { businessDay, ymdToDateInput } from '../../../e2e/support/dates';
import { pickPatient } from '../../../e2e/support/patient-picker';
import type { Fluxo } from './tipos';

/**
 * DEV-256: com uma só profissional ativa (a da semente), a nova consulta já abre com ela escolhida e
 * o campo segue editável. A consulta é marcada sem ninguém tocar no campo Profissional.
 */
const fluxo: Fluxo = {
  titulo: 'Marcar consulta com a única profissional ativa já selecionada',
  async passos({ page, seed, print, largura }) {
    const paciente = await createPatient(page.request, {
      fullName: `Paciente Sintético ${randomBytes(3).toString('hex')}`,
    });
    await page.goto('/agenda');
    await page.getByRole('button', { name: '+ Nova consulta' }).click();
    const form = page.getByRole('dialog', { name: 'Nova consulta' });
    const profissional = form.getByLabel(/^Profissional/);
    await expect(profissional).toHaveValue(seed.professionalId);
    await print('formulario-ja-com-a-profissional');

    // Editável: tira a atribuição e devolve.
    await profissional.selectOption('');
    await expect(profissional).toHaveValue('');
    await profissional.selectOption(seed.professionalId);

    await pickPatient(form, paciente.fullName);
    await form.getByLabel('Procedimento *').fill('Curativo simples');
    await form.getByLabel('Valor (R$) *').fill('90');
    // Cada largura usa um horário próprio: as duas passadas dividem o banco.
    await form.getByLabel('Data *').fill(ymdToDateInput(businessDay(60)));
    await form.getByLabel('Início *').fill(largura >= 768 ? '14:00' : '10:00');
    await print('formulario-preenchido');

    const resposta = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().includes('/agenda'),
    );
    await form.getByRole('button', { name: 'Agendar consulta' }).click();
    await resposta;
    await expect(form).toBeHidden();
    await print('consulta-marcada');
  },
};

export default fluxo;
