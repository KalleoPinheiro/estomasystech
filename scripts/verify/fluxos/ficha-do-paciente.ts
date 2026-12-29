import { expect } from '@playwright/test';
import { addAssessment, createCarePlan, createCondition, createPatient } from '../../../e2e/support/api';
import type { Fluxo } from './tipos';

/** Abas da ficha: condição com série de avaliações, evolução registrada e plano de cuidados aberto. */
const fluxo: Fluxo = {
  titulo: 'Percorrer condições, evoluções e plano de cuidados na ficha do paciente',
  async passos({ page, print }) {
    const paciente = await createPatient(page.request, { fullName: 'Benedita Moreira Fagundes' });
    const ferida = await createCondition(page.request, paciente.id, { kind: 'wound', title: 'Úlcera venosa perna E' });
    await createCondition(page.request, paciente.id, { kind: 'stoma', title: 'Colostomia terminal' });
    await addAssessment(page.request, ferida.id, { lengthMm: 40, widthMm: 30, depthMm: 4, painScale: 8 });
    await addAssessment(page.request, ferida.id, { lengthMm: 25, widthMm: 20, depthMm: 2, painScale: 3 });
    await createCarePlan(page.request, paciente.id, { conditionId: ferida.id });
    const conteudo = page.locator('#conteudo-principal');

    await page.goto(`/pacientes/${paciente.id}?aba=condicoes`);
    const cartao = conteudo.getByRole('listitem').filter({ hasText: 'Úlcera venosa perna E' });
    await cartao.getByRole('button', { name: 'Ver avaliações' }).click();
    await expect(cartao.getByRole('table')).toBeVisible();
    await expect(cartao.getByRole('img', { name: 'Gráfico de evolução da condição' })).toBeVisible();
    await print('condicao-aberta');
    await cartao.getByRole('button', { name: '+ Avaliação' }).click();
    const avaliacao = page.getByRole('dialog', { name: /Avaliação — / });
    await expect(avaliacao).toBeVisible();
    await print('nova-avaliacao');
    await page.keyboard.press('Escape');
    await expect(avaliacao).toBeHidden();

    await conteudo.getByRole('tab', { name: /Evoluções/ }).click();
    await conteudo.getByRole('button', { name: '+ Nova evolução' }).click();
    await conteudo.getByLabel('S — Subjetivo').fill('Paciente relata menos dor na troca do curativo.');
    await conteudo.getByRole('button', { name: 'Registrar evolução' }).click();
    await expect(conteudo.getByRole('tab', { name: 'Evoluções (SOAP) (1)' })).toBeVisible();
    await print('evolucao-registrada');

    await conteudo.getByRole('tab', { name: /Plano de Cuidados/ }).click();
    await conteudo.getByRole('button', { name: 'Ver plano' }).click();
    await expect(conteudo.getByText('Nenhum diagnóstico prescrito.')).toBeVisible();
    await print('plano-aberto');
  },
};

export default fluxo;
