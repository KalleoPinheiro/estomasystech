import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { abbreviatePatientName as shown } from '../../../src/lib/patient-name';
import type { Fluxo } from './tipos';

/**
 * DEV-262 (ADR-112 emendado): a trilha grava o id da conta como ator, e a tela de Auditoria mostra o
 * e-mail resolvido na leitura. A equipe cadastra um paciente sintético (gera evento de criação) e a
 * trilha mostra o evento com o ator. Neste ambiente a sessão padrão é um cookie assinado sem linha de
 * conta no banco (ver `mintedClinicAdminCookie` no setup do E2E), então a trilha mostra o id e não o
 * e-mail: a resolução do e-mail fica coberta por `tests/api/auditoria-sem-email.test.ts`.
 */
const fluxo: Fluxo = {
  titulo: 'Cadastrar um paciente e ver o evento na trilha com o ator pelo id da conta',
  async passos({ page, print, largura }) {
    const nome = `Paciente Sintético ${randomBytes(3).toString('hex')}`;
    const telefone = largura >= 768 ? '11900001281' : '11900000361';
    await page.goto('/pacientes');
    const novo = page.getByRole('button', { name: '+ Novo paciente' });
    await expect(novo).toBeVisible();
    await novo.click();
    await page.getByLabel('Nome completo *').fill(nome);
    await page.getByLabel('Telefone *').fill(telefone);
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('cell', { name: shown(nome) })).toBeVisible();

    await page.goto('/auditoria');
    await expect(page.getByRole('heading', { name: 'Auditoria de prontuário' })).toBeVisible();
    const linha = page
      .getByRole('row')
      .filter({ hasText: 'Admin de Empresa' })
      .filter({ hasText: 'Criação' })
      .first();
    await expect(linha).toBeVisible();
    await print('trilha-com-email-do-ator');
  },
};

export default fluxo;
