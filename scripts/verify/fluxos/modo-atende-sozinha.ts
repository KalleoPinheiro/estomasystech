import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { apiPost, createProcedure } from '../../../e2e/support/api';
import { entrarComoAutonoma } from './apoio-autonoma';
import type { ContextoDoFluxo, Fluxo } from './tipos';

/** O menu no lugar em que ela o usa: a coluna no computador, a tela Mais no celular. */
async function verMenu({ page, print, largura }: ContextoDoFluxo, momento: string) {
  if (largura < 1024) {
    await page.goto('/mais');
    await expect(page.getByRole('heading', { name: 'Mais', exact: true })).toBeVisible();
  } else {
    await page.goto('/auditoria');
    await expect(page.getByRole('heading', { name: 'Auditoria de prontuário' })).toBeVisible();
  }
  await print(momento);
}

/**
 * DEV-273: quem atende sozinha entra numa conta nova, vê o que falta deixar do seu jeito sem ser
 * barrada, usa o menu curto e os textos que falam com ela. Quando a equipe cresce, o menu completo
 * volta com um aviso.
 */
const fluxo: Fluxo = {
  titulo: 'Usar o sistema atendendo sozinha e ver o menu completo voltar quando a equipe cresce',
  async passos(contexto) {
    const { page, print } = contexto;
    const sufixo = randomBytes(3).toString('hex');
    await entrarComoAutonoma(page, sufixo);

    await page.goto('/');
    const passos = page.getByRole('region', { name: 'Para deixar do seu jeito' });
    await expect(passos.getByText('Faltam 3 itens')).toBeVisible();
    await print('hoje-com-primeiros-passos');

    await createProcedure(page.request);
    await page.reload();
    await expect(passos.getByText('Faltam 2 itens')).toBeVisible();
    await print('um-passo-pronto');
    await passos.getByRole('button', { name: 'Ocultar neste aparelho' }).click();
    await expect(passos).toBeHidden();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    await expect(passos).toBeHidden();

    await verMenu(contexto, 'menu-de-quem-atende-sozinha');

    await page.goto('/repasses');
    await expect(page.getByRole('heading', { name: 'Recebimentos', exact: true })).toBeVisible();
    await expect(page).toHaveTitle(/^Recebimentos/);
    await print('recebimentos');

    await page.goto('/configuracoes');
    await expect(page.getByText('Seu nome, CPF e COREN, como saem nos documentos.')).toBeVisible();
    await print('configuracoes');

    await apiPost(page.request, '/api/professionals', {
      fullName: `Colega Sintética ${sufixo}`,
      registry: 'COREN-SP 273',
    });
    await page.goto('/');
    const aviso = page.getByRole('region', { name: 'Sua equipe cresceu' });
    await expect(aviso).toBeVisible();
    await print('equipe-cresceu');
    await aviso.getByRole('button', { name: 'Entendi' }).click();
    await expect(aviso).toBeHidden();
    await verMenu(contexto, 'menu-da-equipe');
  },
};

export default fluxo;
