import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { confirmIfPossibleDuplicate } from '../../../e2e/support/possible-duplicate';
import { abbreviatePatientName as shown } from '../../../src/lib/patient-name';
import type { Fluxo } from './tipos';

/**
 * Exemplo e prova da skill: a recepção cadastra um paciente pela tela, o encontra na lista e abre o
 * prontuário. Mesmo caminho de `e2e/pacientes.spec.ts` e `e2e/pacientes-acoes-linha.spec.ts`, com
 * nome e telefone fictícios.
 */
const fluxo: Fluxo = {
  titulo: 'Cadastrar um paciente pela tela e abrir o prontuário dele',
  async passos({ page, print, largura }) {
    const nome = `Paciente Sintético ${randomBytes(3).toString('hex')}`;
    const telefone = largura >= 768 ? '11900001280' : '11900000360';
    await page.goto('/pacientes');
    const novo = page.getByRole('button', { name: '+ Novo paciente' });
    await expect(novo).toBeVisible();
    await print('lista-de-pacientes');

    await novo.click();
    await page.getByLabel('Nome completo *').fill(nome);
    await page.getByLabel('Telefone *').fill(telefone);
    await print('formulario-preenchido');
    await page.getByRole('button', { name: 'Salvar' }).click();

    const celula = page.getByRole('cell', { name: shown(nome) });
    await confirmIfPossibleDuplicate(page, celula);
    await expect(celula).toBeVisible();
    await print('paciente-na-lista');

    const linha = page.getByRole('row').filter({ has: celula });
    await linha.getByTestId('patient-row-actions').getByRole('link', { name: 'Prontuário' }).click();
    await page.waitForURL(/\/pacientes\/[^/?]+/);
    await expect(page.getByText(nome).first()).toBeVisible();
    await print('prontuario-do-paciente');
  },
};

export default fluxo;
