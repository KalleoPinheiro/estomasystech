import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import {
  apiGet,
  changeAppointmentStatus,
} from '../../../e2e/support/api';
import { shown } from '../../../e2e/support/patient-name';
import {
  createTodayAppointment,
  todayInClinic,
} from '../../../e2e/support/today-appointment';
import type { Fluxo } from './tipos';

/**
 * DEV-267: da consulta do dia direto para a evolução dela, pela tela Hoje e pelo detalhe da Agenda. No
 * celular o botão de registrar fica ao alcance assim que o formulário abre.
 */
const fluxo: Fluxo = {
  titulo: 'Registrar a evolução a partir da consulta do dia',
  async passos({ page, print, largura }) {
    const consulta = await createTodayAppointment(page.request, {
      fullName: `Paciente Sintético ${randomBytes(3).toString('hex')}`,
      procedure: 'Curativo especializado',
    });
    const { fullName } = await apiGet<{ fullName: string }>(
      page.request,
      `/api/patients/${consulta.patientId}`,
    );
    const conteudo = page.locator('#conteudo-principal');
    const registrar = conteudo.getByRole('button', {
      name: 'Registrar evolução',
    });
    try {
      await page.goto(`/agenda?visao=dia&dia=${todayInClinic()}`);
      await conteudo.getByRole('button', { name: shown(fullName) }).click();
      const detalhe = page.getByRole('dialog', {
        name: 'Detalhes da consulta',
      });
      await expect(
        detalhe.getByRole('link', { name: 'Registrar evolução' }),
      ).toBeVisible();
      await expect(detalhe.getByText('Profissional:')).toBeVisible();
      await print('detalhe-da-consulta');

      await page.goto('/');
      const atalho = conteudo.locator(
        `a[href="/pacientes/${consulta.patientId}?aba=evolucoes&consulta=${consulta.id}"]`,
      );
      await expect(atalho).toBeVisible();
      await print('hoje');
      await atalho.click();

      await expect(conteudo.getByLabel(/^Consulta/)).toHaveValue(consulta.id);
      if (largura < 768) await expect(registrar).toBeInViewport({ ratio: 1 });
      await print('formulario-aberto');

      await conteudo
        .getByLabel('S — Subjetivo')
        .fill('Paciente relata menos dor na troca do curativo.');
      await registrar.click();
      await expect(
        conteudo.getByRole('tab', { name: 'Evoluções (SOAP) (1)' }),
      ).toBeVisible();
      await print('evolucao-registrada');
    } finally {
      await changeAppointmentStatus(page.request, consulta.id, 'cancel');
    }
  },
};

export default fluxo;
