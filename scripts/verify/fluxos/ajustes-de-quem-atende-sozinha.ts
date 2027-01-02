import { randomBytes } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import {
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  completeAppointment,
  createAppointment,
  createPatient,
  linkPortalAccount,
  payInvoice,
} from '../../../e2e/support/api';
import { SESSION_COOKIE_NAME } from '../../../e2e/support/constants';
import { sessionCookie } from '../../../e2e/support/session-token';
import { todayInClinic } from '../../../e2e/support/today-appointment';
import { entrarComoAutonoma } from './apoio-autonoma';
import type { ContextoDoFluxo, Fluxo } from './tipos';

/** A empresa nova do cenário, lida do cookie da própria sessão sintética. */
async function empresaDaSessao(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const valor = cookies.find(({ name }) => name === SESSION_COOKIE_NAME)?.value ?? '';
  const payload = Buffer.from(valor.split('.')[0], 'base64url').toString('utf8');
  return (JSON.parse(payload) as { clinicId: string }).clinicId;
}

/** O titular pede a correção pelo portal, em outro navegador, enquanto ela usa o sistema. */
async function pedidoPeloPortal(page: Page, sufixo: string): Promise<void> {
  const paciente = await createPatient(page.request, { fullName: `Titular Sintético ${sufixo}` });
  await linkPortalAccount(page.request, 'patient', paciente);
  const portal = await page.context().browser()?.newContext({ baseURL: new URL(page.url()).origin });
  if (!portal) throw new Error('navegador indisponível');
  await portal.addCookies([
    sessionCookie(paciente.email, 'patient', 'localhost', await empresaDaSessao(page)),
  ]);
  const aba = await portal.newPage();
  await aba.goto('/portal');
  await aba.getByLabel('O que precisa ser corrigido?').fill('Telefone novo');
  await aba.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(aba.locator('[data-data-requests]').getByText('Em análise')).toBeVisible();
  await portal.close();
}

/** Colega com 40% de repasse atende, a fatura é paga e o cadastro dela é desativado. */
async function colegaQueSaiu(page: Page, sufixo: string): Promise<void> {
  const grade = await apiGet<{ config: object }>(page.request, '/api/settings/schedule');
  await apiPut(page.request, '/api/settings/schedule', {
    ...grade.config,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    startHour: 0,
    endHour: 24,
  });
  const colega = await apiPost<{ id: string }>(page.request, '/api/professionals', {
    fullName: `Colega Sintética ${sufixo}`,
    registry: 'COREN-SP 273',
    commissionType: 'percentage',
    commissionPct: 40,
  });
  const paciente = await createPatient(page.request, { fullName: `Paciente Sintético ${sufixo}` });
  const dia = todayInClinic();
  const consulta = await createAppointment(page.request, {
    patientId: paciente.id,
    professionalId: colega.id,
    startsAt: `${dia}T08:00:00-03:00`,
    endsAt: `${dia}T08:30:00-03:00`,
    procedure: 'Curativo simples',
    priceCents: 10_000,
  });
  await completeAppointment(page.request, consulta.id);
  const faturas = await apiGet<Array<{ id: string; patientId: string }>>(page.request, '/api/invoices');
  const fatura = faturas.find(({ patientId }) => patientId === paciente.id);
  if (!fatura) throw new Error('a conclusão não gerou a fatura');
  await payInvoice(page.request, fatura.id, 'pix');
  await apiPatch(page.request, `/api/professionals/${colega.id}`, { active: false });
}

/** Entra pelo teclado, como quem não usa o mouse. */
async function pelaTecla(alvo: Locator): Promise<void> {
  await alvo.focus();
  await alvo.press('Enter');
}

/** No computador, o foco continua no link de «Mais» que abriu a tela. */
async function focoEmMais({ page, print }: ContextoDoFluxo): Promise<void> {
  await page.locator('summary', { hasText: 'Mais' }).click();
  const auditoria = page.getByRole('link', { name: 'Auditoria', exact: true });
  await pelaTecla(auditoria);
  await expect(page.getByRole('heading', { name: 'Auditoria de prontuário' })).toBeVisible();
  await expect(auditoria).toBeFocused();
  await print('foco-no-link-de-mais');
}

/**
 * DEV-273, ajustes da validação: ocultar e trazer de volta os primeiros passos pelo teclado, ver a
 * pendência subir ao menu sem recarregar e ser avisada do repasse em aberto de quem saiu da equipe.
 */
const fluxo: Fluxo = {
  titulo: 'Trazer de volta os primeiros passos, ver a pendência chegar e o repasse de quem saiu',
  async passos(contexto) {
    const { page, print, largura } = contexto;
    const sufixo = randomBytes(3).toString('hex');
    await entrarComoAutonoma(page, sufixo);

    await page.goto('/');
    const passos = page.getByRole('region', { name: 'Para deixar do seu jeito' });
    await pelaTecla(passos.getByRole('button', { name: 'Ocultar neste aparelho' }));
    const aviso = page.getByText(/Primeiros passos ocultos neste aparelho/);
    await expect(aviso).toBeFocused();
    await print('primeiros-passos-ocultos');
    await aviso.getByRole('link', { name: 'Configurações' }).click();
    const mostrar = page.getByRole('button', { name: 'Mostrar os primeiros passos na tela Hoje' });
    await expect(mostrar).toBeVisible();
    await print('caminho-de-volta-em-configuracoes');
    await pelaTecla(mostrar);
    const irParaHoje = page.getByRole('link', { name: 'Ir para Hoje' });
    await expect(irParaHoje).toBeFocused();
    await page.goBack();
    await expect(passos).toBeVisible();
    await page.goForward();
    await page.locator('#conteudo-principal').getByRole('heading', { name: 'Configurações' }).waitFor();
    await page.goto('/');
    await expect(passos).toBeVisible();
    await print('primeiros-passos-de-volta');

    if (largura >= 1024) await focoEmMais(contexto);

    await pedidoPeloPortal(page, sufixo);
    const menu = largura < 768 ? page.locator('[data-bottom-nav]') : page.getByRole('complementary');
    await expect(menu.getByLabel('1 esperando você')).toBeHidden();
    await menu.getByRole('link', { name: 'Agenda', exact: true }).click();
    await expect(menu.getByLabel('1 esperando você')).toBeVisible();
    await print('pedido-sobe-sem-recarregar');

    await colegaQueSaiu(page, sufixo);
    await page.goto('/repasses');
    const devido = page.getByRole('region', { name: 'Repasse a pagar' });
    await expect(devido).toContainText(`Colega Sintética ${sufixo}`);
    await expect(devido).toContainText('40,00');
    await print('repasse-de-quem-saiu');
  },
};

export default fluxo;
