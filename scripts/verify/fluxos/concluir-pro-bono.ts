import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { apiGet, createAppointment, createPatient } from '../../../e2e/support/api';
import {
  businessDay,
  saoPauloIso,
  ymdToDateInput,
} from '../../../e2e/support/dates';
import { shown } from '../../../e2e/support/patient-name';
import type { Fluxo } from './tipos';

/**
 * DEV-257: consulta de valor zero (pro bono) é concluída na agenda sem gerar fatura. O botão diz só
 * «Concluir», e o Faturamento segue sem nada do paciente.
 */
const fluxo: Fluxo = {
  titulo: 'Concluir consulta pro bono sem gerar fatura',
  async passos({ page, seed, print, largura }) {
    const paciente = await createPatient(page.request, {
      fullName: `Paciente Sintético ${randomBytes(3).toString('hex')}`,
    });
    const dia = businessDay(62);
    // Cada largura usa um horário próprio: as duas passadas dividem o banco.
    const hora = largura >= 768 ? 14 : 10;
    await createAppointment(page.request, {
      patientId: paciente.id,
      professionalId: seed.professionalId,
      startsAt: saoPauloIso(dia, hora),
      endsAt: saoPauloIso(dia, hora + 1),
      procedure: 'Curativo simples',
      priceCents: 0,
    });

    await page.goto(`/agenda?visao=dia&dia=${ymdToDateInput(dia)}`);
    await page
      .getByRole('button', { name: shown(paciente.fullName) })
      .click();
    const detalhe = page.getByRole('dialog', { name: 'Detalhes da consulta' });
    // O diálogo abre com um esqueleto: espera o detalhe carregar antes de conferir e fotografar.
    const concluir = detalhe.getByRole('button', {
      name: 'Concluir',
      exact: true,
    });
    await expect(concluir).toBeVisible();
    await expect(
      detalhe.getByRole('button', { name: 'Concluir + faturar' }),
    ).toHaveCount(0);
    await print('detalhe-valor-zero');

    await concluir.click();
    await expect(detalhe).toBeHidden();
    await print('consulta-concluida');

    const faturas = await apiGet<unknown[]>(
      page.request,
      `/api/invoices?patientId=${paciente.id}`,
    );
    expect(faturas).toEqual([]);
    await page.goto('/faturamento');
    await expect(page.locator('#conteudo-principal')).toBeVisible();
    await expect(page.getByText(shown(paciente.fullName))).toHaveCount(0);
    await print('faturamento-sem-fatura');
  },
};

export default fluxo;
