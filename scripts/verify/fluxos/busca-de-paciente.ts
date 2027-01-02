import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { createPatient } from '../../../e2e/support/api';
import { shown } from '../../../e2e/support/patient-name';
import type { Fluxo } from './tipos';

/** DEV-269: a busca de paciente funciona igual com o termo no corpo do pedido, fora da URL. */
const fluxo: Fluxo = {
  titulo: 'Busca de paciente sem o termo no endereço',
  async passos({ page, print }) {
    const sufixo = randomBytes(3).toString('hex');
    const paciente = await createPatient(page.request, {
      fullName: `Paciente Sintético ${sufixo}`,
    });
    const enderecos: string[] = [];
    page.on('request', (r) => enderecos.push(decodeURIComponent(r.url())));

    await page.goto('/pacientes');
    const resposta = page.waitForResponse((r) =>
      r.url().endsWith('/api/patients/search'),
    );
    await page
      .getByRole('searchbox', { name: /Buscar por nome, email ou telefone/ })
      .fill(sufixo);
    expect((await resposta).ok()).toBe(true);
    await expect(
      page
        .locator('#conteudo-principal')
        .getByText(shown(paciente.fullName))
        .first(),
    ).toBeVisible();
    await print('lista-de-pacientes');

    await page.goto('/faturamento');
    await page.getByRole('button', { name: /Nova fatura/ }).click();
    await page.getByLabel(/^Paciente/).fill(paciente.fullName);
    await expect(
      page.getByRole('button', { name: paciente.fullName, exact: true }),
    ).toBeVisible();
    await print('nova-fatura');

    expect(enderecos.filter((url) => url.includes(sufixo))).toEqual([]);
  },
};

export default fluxo;
