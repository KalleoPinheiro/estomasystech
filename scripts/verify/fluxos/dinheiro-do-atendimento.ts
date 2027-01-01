import { randomBytes, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import {
  apiGet,
  apiPost,
  apiPut,
  createAppointment,
  createPackage,
  createPatient,
  createProcedure,
} from '../../../e2e/support/api';
import { SUPER_ADMIN_STORAGE_STATE_PATH } from '../../../e2e/support/constants';
import { shown } from '../../../e2e/support/patient-name';
import { sessionCookie } from '../../../e2e/support/session-token';
import { todayInClinic } from '../../../e2e/support/today-appointment';
import { previousPeriod } from '../../../src/lib/dto';
import type { ContextoDoFluxo, Fluxo } from './tipos';

/** CPF sintético com dígitos verificadores válidos, para a empresa da profissional autônoma. */
function cpfSintetico(): string {
  const base = Array.from({ length: 9 }, () => randomInt(10));
  const digito = (numeros: number[]): number => {
    const soma = numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0);
    return ((soma * 10) % 11) % 10;
  };
  const primeiro = digito(base);
  return [...base, primeiro, digito([...base, primeiro])].join('');
}

/** Empresa nova com uma profissional só, e a sessão da conta Admin ligada a ela. */
async function entrarComoAutonoma(page: Page, sufixo: string): Promise<string> {
  const sessao = page.context();
  await sessao.clearCookies();
  const operador = JSON.parse(readFileSync(SUPER_ADMIN_STORAGE_STATE_PATH, 'utf8')) as {
    cookies: Parameters<typeof sessao.addCookies>[0];
  };
  await sessao.addCookies(operador.cookies);
  const adminEmail = `autonoma-${sufixo}@estomasystech.test`;
  const { clinic } = await apiPost<{ clinic: { id: string } }>(page.request, '/api/platform/clinics', {
    name: `Enfermeira Sintética ${sufixo}`,
    kind: 'individual',
    cpf: cpfSintetico(),
    contactPhone: '11 3333-4444',
    contactEmail: `contato-${sufixo}@estomasystech.test`,
    adminEmail,
    professionalName: `Enfermeira Sintética ${sufixo}`,
    professionalRegistry: 'COREN-SP 268',
  });
  await sessao.clearCookies();
  await sessao.addCookies([sessionCookie(adminEmail, 'company_admin', 'localhost', clinic.id)]);
  const grade = await apiGet<{ config: object }>(page.request, '/api/settings/schedule');
  await apiPut(page.request, '/api/settings/schedule', {
    ...grade.config,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    startHour: 0,
    endHour: 24,
  });
  const [profissional] = await apiGet<Array<{ id: string }>>(page.request, '/api/professionals');
  return profissional.id;
}

interface Atendimento {
  professionalId: string;
  nome: string;
  hora: string;
  priceCents: number;
  procedureId?: string;
}

async function agendarHoje(request: APIRequestContext, dados: Atendimento): Promise<{ id: string }> {
  const paciente = await createPatient(request, { fullName: dados.nome });
  if (dados.procedureId) {
    await createPackage(request, {
      patientId: paciente.id,
      procedureId: dados.procedureId,
      totalSessions: 4,
      priceCents: 40_000,
    });
  }
  const dia = todayInClinic();
  await createAppointment(request, {
    patientId: paciente.id,
    professionalId: dados.professionalId,
    procedureId: dados.procedureId,
    startsAt: `${dia}T${dados.hora}:00-03:00`,
    endsAt: `${dia}T${dados.hora.slice(0, 2)}:30:00-03:00`,
    procedure: 'Curativo simples',
    priceCents: dados.priceCents,
  });
  return paciente;
}

/** Conclui pela tela e fotografa o resumo do dinheiro daquele atendimento. */
async function concluir({ page, print }: ContextoDoFluxo, nome: string, botao: string, momento: string) {
  await page.goto(`/agenda?visao=dia&dia=${todayInClinic()}`);
  await page.getByRole('button', { name: shown(nome) }).click();
  await page
    .getByRole('dialog', { name: 'Detalhes da consulta' })
    .getByRole('button', { name: botao, exact: true })
    .click();
  const resumo = page.getByRole('dialog', { name: 'Consulta concluída' });
  await expect(resumo.getByText('Valor', { exact: true })).toBeVisible();
  await print(momento);
  return resumo;
}

/**
 * DEV-268: o dinheiro de cada atendimento, conferível por quem atende. Conclui uma consulta paga, uma
 * do plano e uma pro bono, recebe a fatura no Faturamento e abre Repasses: a autônoma vê o resultado
 * do mês atual, e a empresa com equipe vê o fechamento do mês atual com o caminho para o anterior.
 */
const fluxo: Fluxo = {
  titulo: 'Concluir a consulta, receber a fatura e conferir o dinheiro do mês',
  async passos(contexto) {
    const { page, print } = contexto;
    const sufixo = randomBytes(3).toString('hex');
    await page.goto('/repasses');
    await expect(page.getByText('O fechamento fica disponível depois que o mês terminar.')).toBeVisible();
    await print('repasses-da-equipe-no-mes-atual');

    const professionalId = await entrarComoAutonoma(page, sufixo);
    const procedimento = await createProcedure(page.request);
    const nomes = {
      paga: `Paula Sintética ${sufixo}`,
      plano: `Clara Sintética ${sufixo}`,
      proBono: `Rita Sintética ${sufixo}`,
    };
    const comum = { professionalId };
    await agendarHoje(page.request, { ...comum, nome: nomes.paga, hora: '08:00', priceCents: 18_000 });
    await agendarHoje(page.request, {
      ...comum,
      nome: nomes.plano,
      hora: '10:00',
      priceCents: 12_000,
      procedureId: procedimento.id,
    });
    await agendarHoje(page.request, { ...comum, nome: nomes.proBono, hora: '12:00', priceCents: 0 });

    const comPlano = await concluir(contexto, nomes.plano, 'Concluir + faturar', 'concluida-com-plano');
    await expect(comPlano.getByText(/plano de acompanhamento/)).toBeVisible();
    const proBono = await concluir(contexto, nomes.proBono, 'Concluir', 'concluida-pro-bono');
    await expect(proBono.getByText(/pro bono/)).toBeVisible();

    const paga = await concluir(contexto, nomes.paga, 'Concluir + faturar', 'concluida-com-fatura');
    await expect(paga.getByText('Pagamento ainda não registrado')).toBeVisible();
    const referencia = await paga.getByText(/^FAT-/).innerText();
    await paga.getByRole('link', { name: 'Abrir o Faturamento' }).click();

    const fatura = page.getByRole('row').filter({ hasText: referencia });
    await expect(fatura).toBeVisible();
    await print('faturamento-com-a-referencia');
    await fatura.getByRole('button', { name: 'Receber' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Pix' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar recebimento' }).click();
    await expect(fatura.getByText('Paga', { exact: true })).toBeVisible();

    // DEV-272: parte da venda do plano entrou no último dia do mês anterior.
    const mesAnterior = previousPeriod(new Date());
    const [ano, mes] = mesAnterior.split('-').map(Number);
    const ultimoDia = `${mesAnterior}-${new Date(Date.UTC(ano, mes, 0)).getUTCDate()}`;
    const venda = page.getByRole('row').filter({ hasText: 'Plano de acompanhamento' });
    await venda.getByRole('button', { name: 'Receber' }).click();
    const pagamento = page.getByRole('dialog');
    await pagamento.getByLabel('Valor recebido (R$)').fill('150');
    await pagamento.getByLabel('Data do pagamento').fill(ultimoDia);
    await pagamento.getByRole('button', { name: 'Pix' }).click();
    await expect(pagamento.getByText(/pago em/)).toBeVisible();
    await print('pagamento-com-data');
    await pagamento.getByRole('button', { name: 'Confirmar recebimento' }).click();
    await expect(venda.getByText('falta R$ 250,00')).toBeVisible();

    await page.goto('/repasses');
    const resultado = page.locator('[data-solo-result]');
    await expect(resultado.getByText('R$ 330,00')).toBeVisible();
    await expect(resultado.getByText('R$ 250,00')).toBeVisible();
    await expect(resultado.getByText('R$ 180,00')).toBeVisible();
    await print('resultado-da-autonoma');
    await page.goto(`/repasses?month=${mesAnterior}`);
    await expect(resultado.getByText('R$ 150,00')).toBeVisible();
    await print('mes-anterior-pelo-dia-do-pagamento');
    await page.goto('/repasses');
    await page.getByText('Ver fechamento e histórico de repasses').click();
    await expect(page.getByRole('heading', { name: 'Repasses registrados' })).toBeVisible();
    await print('repasses-da-autonoma-aberto');
  },
};

export default fluxo;
