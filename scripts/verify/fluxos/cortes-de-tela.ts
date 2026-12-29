import { expect } from '@playwright/test';
import { changeAppointmentStatus, createCondition, createPatient } from '../../../e2e/support/api';
import { createTodayAppointment, todayInClinic } from '../../../e2e/support/today-appointment';
import type { Fluxo } from './tipos';

/**
 * Cortes de tela da DEV-248 a DEV-251: nome na Hoje, links do menu, horário na agenda do mês e anel de
 * foco na avaliação de ferida. A agenda do mês sai também em 768 px, a largura do defeito.
 */
const fluxo: Fluxo = {
  titulo: 'Ver nome, horário, menu e foco sem corte em tela estreita',
  async passos({ page, print, largura }) {
    const consulta = await createTodayAppointment(page.request, {
      fullName: 'Wanderleia Vasconcelos Albuquerque',
      procedure: 'Curativo com desbridamento',
    });
    try {
      await page.goto('/');
      await expect(page.locator('#conteudo-principal').getByText('Consultas de hoje')).toBeVisible();
      await print('hoje');

      if (largura < 1024) {
        await page.locator('.sv-app-sidebar-trigger').click();
        const gaveta = page.getByRole('dialog', { name: 'Navigation' });
        await expect(gaveta.getByRole('link', { name: 'Pacientes' })).toBeVisible();
        await print('menu-aberto');
        await page.keyboard.press('Escape');
        await expect(gaveta).toBeHidden();
      }

      const original = page.viewportSize();
      await page.setViewportSize({ width: Math.max(largura, 768), height: 1024 });
      await page.goto('/agenda');
      const dia = page.locator(`#conteudo-principal [data-calendar-day="${todayInClinic()}"]`);
      await expect(dia.getByRole('button').first()).toBeVisible();
      await print(`agenda-mes-${Math.max(largura, 768)}`);
      if (original) await page.setViewportSize(original);

      const paciente = await createPatient(page.request, { fullName: 'Benedita Moreira Fagundes' });
      await createCondition(page.request, paciente.id, { kind: 'wound', title: 'Lesão por pressão sacral' });
      await page.goto(`/pacientes/${paciente.id}?aba=condicoes`);
      await page.getByRole('button', { name: '+ Avaliação' }).click();
      const campo = page.getByRole('dialog', { name: /Avaliação — / }).getByLabel('Comprimento (mm)');
      await campo.focus();
      await print('avaliacao-anel-de-foco');
    } finally {
      await changeAppointmentStatus(page.request, consulta.id, 'cancel');
    }
  },
};

export default fluxo;
