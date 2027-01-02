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

    const operador = JSON.parse(
      readFileSync(SUPER_ADMIN_STORAGE_STATE_PATH, 'utf8'),
    ) as {
      cookies: Parameters<ReturnType<typeof page.context>['addCookies']>[0];
    };
    await page.context().addCookies(operador.cookies);
    await page.goto('/plataforma');
    await expect(page.getByText('E-mail: plataforma').first()).toBeVisible();
    await print('plataforma');
  },
};

export default fluxo;
