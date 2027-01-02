import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import {
  changeAppointmentStatus,
  createAppointment,
  createInvoice,
  createPatient,
  createProfessional,
} from '../../../e2e/support/api';
import { businessDay, ymdToDateInput } from '../../../e2e/support/slots';
import { createTodayAppointment } from '../../../e2e/support/today-appointment';
import type { Fluxo } from './tipos';

/**
 * DEV-275: nomes longos cabem na busca da Agenda e na nova consulta, com a situação à vista; a
 * consulta do dia fica acima da barra inferior; e o pagamento recusa ano digitado errado.
 */
const fluxo: Fluxo = {
  titulo: 'Busca da Agenda no celular e data do pagamento',
  async passos({ page, print, largura }) {
    const sufixo = randomBytes(3).toString('hex');
    const hoje = await createTodayAppointment(page.request, {
      fullName: `Paciente Sintético ${sufixo}`,
      procedure: 'Troca de curativo',
    });
    const paciente = await createPatient(page.request, {
      fullName: `Maximiliana Aparecida Albuquerque de Vasconcelos ${sufixo}`,
    });
    const profissional = await createProfessional(page.request, {
      fullName: `Enf. Sintética de Sobrenome Comprido ${sufixo}`,
    });
    const dia = ymdToDateInput(businessDay(largura >= 768 ? 42 : 43));
    const consulta = await createAppointment(page.request, {
      patientId: paciente.id,
      professionalId: profissional.id,
      startsAt: `${dia}T14:00:00-03:00`,
      endsAt: `${dia}T15:00:00-03:00`,
      procedure: 'Curativo com desbridamento',
      priceCents: 9000,
    });
    await changeAppointmentStatus(page.request, consulta.id, 'cancel');
    await createInvoice(page.request, {
      patientId: paciente.id,
      description: 'Curativo sintético',
      amountCents: 8000,
    });

    await page.goto('/');
    await expect(
      page.locator('#conteudo-principal [data-day-highlights]'),
    ).toBeVisible();
    await print('hoje');

    await page.goto('/agenda');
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
    await print('busca-com-situacao-a-vista');
    await page.keyboard.press('Escape');
    await expect(busca).toBeHidden();

    await page.getByRole('button', { name: '+ Nova consulta' }).click();
    const form = page.getByRole('dialog', { name: 'Nova consulta' });
    await form.getByLabel('Paciente *', { exact: true }).fill(paciente.fullName);
    await form.getByRole('button', { name: paciente.fullName }).click();
    await expect(form.getByRole('button', { name: 'Trocar' })).toBeVisible();
    await print('nova-consulta-com-nome-longo');
    await page.keyboard.press('Escape');

    await page.goto('/faturamento');
    await page
      .getByRole('row')
      .filter({ hasText: sufixo })
      .getByRole('button', { name: 'Receber' })
      .click();
    const pagamento = page.getByRole('dialog');
    await pagamento.getByLabel('Data do pagamento').fill('0202-01-15');
    await pagamento.getByLabel('Valor recebido (R$)').focus();
    await expect(pagamento.getByText('Confira o ano')).toBeVisible();
    await print('ano-errado-recusado');

    await changeAppointmentStatus(page.request, hoje.id, 'cancel');
  },
};

export default fluxo;
