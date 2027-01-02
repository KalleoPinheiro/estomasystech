import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { SUPER_ADMIN_STORAGE_STATE_PATH } from '../../../e2e/support/constants';
import type { Fluxo } from './tipos';

/**
 * DEV-274 (ADR-125): com o canal compartilhado ligado, as telas dizem por onde o e-mail sai. Rode
 * com `SHARED_EMAIL_API_KEY` e `SHARED_EMAIL_ADDRESS` de mentira no ambiente: o fluxo só lê telas e
 * não envia e-mail. O envio do convite fica em `tests/api/shared-email-channel-routes.test.ts`.
 */
const fluxo: Fluxo = {
  titulo: 'Ver por onde sai o e-mail de quem não tem canal próprio',
  async passos({ page, print }) {
    await page.goto('/configuracoes/email');
    await expect(
      page.getByText(/saem pelo EstomaSysTech, com o nome dela/),
    ).toBeVisible();
    await print('canal-de-email');

    await page.goto('/configuracoes/contas');
    await page.getByRole('button', { name: '+ Nova conta' }).click();
    await expect(page.getByText(/recebe um e-mail de convite/)).toBeVisible();
    await print('nova-conta');
    // A recusa do provedor é simulada no navegador: nenhum pedido de envio sai.
    await page.route('**/api/accounts', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            json: {
              success: true,
              data: {
                id: 'conta-do-verify',
                email: 'convidada@verify.test',
                role: 'atendente',
                active: true,
                passwordSet: false,
                professionalId: null,
                delivered: false,
                inviteUrl: 'https://verify.test/definir-senha?token=ficticio',
              },
              error: null,
            },
          })
        : route.continue(),
    );
    const conta = page.getByRole('dialog');
    await conta.getByLabel(/^Email/).fill('convidada@verify.test');
    await conta.getByLabel(/^Papel/).selectOption('atendente');
    await conta.getByRole('button', { name: 'Criar conta' }).click();
    await expect(
      page.getByText('O e-mail não saiu — envie o link manualmente.'),
    ).toBeVisible();
    await print('convite-que-nao-saiu');

    const operador = JSON.parse(
      readFileSync(SUPER_ADMIN_STORAGE_STATE_PATH, 'utf8'),
    ) as {
      cookies: Parameters<ReturnType<typeof page.context>['addCookies']>[0];
    };
    await page.context().addCookies(operador.cookies);
    await page.goto('/plataforma');
    await expect(page.getByText('E-mail: plataforma').first()).toBeVisible();
    await print('plataforma');

    await page.goto('/plataforma/clinicas/nova');
    await expect(
      page.getByText(/sai por e-mail quando o envio está ligado/),
    ).toBeVisible();
    await print('nova-clinica');
  },
};

export default fluxo;
