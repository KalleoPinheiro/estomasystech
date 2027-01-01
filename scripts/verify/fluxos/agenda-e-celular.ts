import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import {
  changeAppointmentStatus,
  createAppointment,
  createPatient,
} from '../../../e2e/support/api';
import { goToMonth } from '../../../e2e/support/calendar';
import { businessDay, ymdToDateInput } from '../../../e2e/support/slots';
import { createTodayAppointment } from '../../../e2e/support/today-appointment';
import type { Fluxo } from './tipos';

/**
 * DEV-269: a Hoje e a ficha no celular, a nova consulta que já abre num horário futuro em 24h, o aviso
 * de horário passado, a busca por paciente e a consulta cancelada visível sem mexer no filtro.
 */
const fluxo: Fluxo = {
  titulo: 'Agenda e telas do celular',
  async passos({ page, print, largura }) {
    const nome = (papel: string) =>
      `${papel} Sintético ${randomBytes(3).toString('hex')}`;
    const hoje = await createTodayAppointment(page.request, {
      fullName: nome('Paciente'),
      procedure: 'Troca de curativo',
    });
    const paciente = await createPatient(page.request, {
      fullName: nome('Cancelada'),
    });
    const dia = businessDay(largura >= 768 ? 40 : 41);
    const cancelada = await createAppointment(page.request, {
      patientId: paciente.id,
      startsAt: `${ymdToDateInput(dia)}T14:00:00-03:00`,
      endsAt: `${ymdToDateInput(dia)}T15:00:00-03:00`,
      procedure: 'Troca de bolsa',
      priceCents: 9000,
    });
    await changeAppointmentStatus(page.request, cancelada.id, 'cancel');

    await page.goto('/');
    await expect(
      page.locator('#conteudo-principal [data-kpi-grid]'),
    ).toBeVisible();
    await print('hoje');

    await page.goto('/agenda');
    const sugestao = page.waitForResponse((r) =>
      r.url().includes('/api/appointments/next-slot'),
    );
    await page.getByRole('button', { name: '+ Nova consulta' }).click();
    await sugestao;
    const form = page.getByRole('dialog', { name: 'Nova consulta' });
    await form.getByLabel('Início *').scrollIntoViewIfNeeded();
    await print('proximo-horario-sugerido');
    await form.getByLabel('Data *').fill('2026-01-05');
    await expect(form.getByText('Este horário já passou')).toBeVisible();
    await print('aviso-de-horario-passado');
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();

    await page.getByRole('button', { name: 'Buscar paciente' }).click();
    const busca = page.getByRole('dialog', {
      name: 'Buscar paciente na agenda',
    });
    await busca
      .getByLabel('Paciente', { exact: true })
      .fill(paciente.fullName);
    await busca.getByRole('button', { name: paciente.fullName }).click();
    await expect(
      busca.getByRole('region', { name: 'Próximas consultas' }),
    ).toContainText('Cancelada');
    await print('busca-por-paciente');
    await page.keyboard.press('Escape');
    await expect(busca).toBeHidden();

    await goToMonth(page, dia);
    if (largura < 768) {
      await page
        .getByRole('button', {
          name: `${dia.day}, só com consultas canceladas`,
          exact: true,
        })
        .click();
      await expect(page.locator('[data-day-list]')).toContainText('Cancelada');
    }
    await print('cancelada-com-selo');

    await page.goto('/pacientes');
    await print('pacientes-acoes');
    await page.goto(`/pacientes/${paciente.id}`);
    await expect(page.getByRole('tab').first()).toBeVisible();
    await print('abas-do-prontuario');

    await changeAppointmentStatus(page.request, hoje.id, 'cancel');
  },
};

export default fluxo;
