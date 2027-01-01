import { expect, type Locator, test } from "@playwright/test";
import { apiGet, apiPut, type AppointmentDto, changeAppointmentStatus, unique } from "./support/api";
import { shown } from "./support/patient-name";
import { createTodayAppointment, todayInClinic } from "./support/today-appointment";

/**
 * Da consulta do dia direto para a evolução dela (DEV-267), pela Hoje e pelo detalhe da Agenda. No celular o
 * botão de registrar fica ao alcance, acima da barra de atalhos, sem cobrir o campo em uso: mede caixas no
 * navegador, porque classe CSS não prova layout. A permissão por papel está nos specs `papeis-*`.
 */

interface EvolutionDto {
  appointmentId: string | null;
  subjective: string;
}

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (!found) throw new Error("Elemento sem caixa na tela");
  return { top: found.y, bottom: found.y + found.height };
};

const SOAP = ["S — Subjetivo", "O — Objetivo", "A — Avaliação", "P — Plano"];

test.describe("Evolução a partir da consulta (DEV-267)", () => {
  let appointment: AppointmentDto;
  let fullName: string;

  test.beforeEach(async ({ request }) => {
    fullName = `Paciente Consulta ${unique()}`;
    appointment = await createTodayAppointment(request, { fullName, procedure: "Curativo especializado" });
  });

  // Consulta de hoje às 00:00 viraria «sem desfecho» nas outras specs.
  test.afterEach(async ({ request }) => {
    await changeAppointmentStatus(request, appointment.id, "cancel");
  });

  for (const viewport of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
  ]) {
    test(`da Hoje ao registro em ${viewport.width}px, com o botão sempre ao alcance`, async ({ page }) => {
      await apiPut(page.request, `/api/patients/${appointment.patientId}/anamnesis`, {
        allergies: "Látex e adesivo acrílico",
      });
      await page.setViewportSize(viewport);
      await page.goto("/");
      const main = page.locator("#conteudo-principal");
      await main.getByRole("link", { name: `Registrar evolução de ${shown(fullName)}` }).click();

      await expect(main.getByLabel(/^Consulta/)).toHaveValue(appointment.id);
      await expect(main.getByLabel(SOAP[0])).toBeInViewport({ ratio: 1 });
      // Alergia muda a conduta do curativo: à vista junto do formulário, uma vez só na página.
      const allergies = main.getByText("Alergias: Látex e adesivo acrílico");
      await expect(allergies).toHaveCount(1);
      await expect(allergies).toBeInViewport({ ratio: 1 });
      const submit = main.getByRole("button", { name: "Registrar evolução" });
      const nav = page.locator("[data-bottom-nav]");

      for (const label of SOAP) {
        const field = main.getByLabel(label);
        await field.focus();
        await expect(submit).toBeInViewport({ ratio: 1 });
        const bar = await box(submit);
        expect(bar.bottom).toBeLessThanOrEqual((await box(nav)).top);
        expect((await box(field)).bottom).toBeLessThanOrEqual(bar.top);
      }

      const subjective = `Menos dor na troca ${unique()}`;
      await main.getByLabel(SOAP[0]).fill(subjective);
      await submit.click();
      await expect(main.getByRole("tab", { name: "Evoluções (SOAP) (1)" })).toBeVisible();

      const notes = await apiGet<EvolutionDto[]>(
        page.request,
        `/api/patients/${appointment.patientId}/evolutions`,
      );
      expect(notes).toMatchObject([{ appointmentId: appointment.id, subjective }]);

      // Registrada, a URL não reabre o formulário ao recarregar.
      await page.reload();
      await expect(main.getByRole("button", { name: "+ Nova evolução" })).toBeVisible();
    });
  }

  test("consulta fora da lista: explica em 360px e não escolhe outra", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/pacientes/${appointment.patientId}?aba=evolucoes&consulta=inexistente`);
    const main = page.locator("#conteudo-principal");
    await expect(main.getByText("A consulta não está na lista deste paciente.")).toBeInViewport({ ratio: 1 });
    await main.getByRole("button", { name: "+ Nova evolução" }).click();
    await expect(main.getByLabel(/^Consulta/)).toHaveValue("");
  });

  test("o detalhe da Agenda mostra o profissional e leva à evolução", async ({ page }) => {
    const professionals = await apiGet<{ id: string; fullName: string }[]>(page.request, "/api/options/professionals");
    const attendedBy = professionals.find(({ id }) => id === appointment.professionalId)?.fullName ?? "";
    expect(attendedBy).not.toBe("");

    await page.goto(`/agenda?visao=dia&dia=${todayInClinic()}`);
    await page.locator("#conteudo-principal").getByRole("button", { name: shown(fullName) }).click();
    const detail = page.getByRole("dialog", { name: "Detalhes da consulta" });
    await expect(detail.getByText(`Profissional: ${attendedBy}`)).toBeVisible();
    await detail.getByRole("link", { name: "Registrar evolução" }).click();

    await expect(page.locator("#conteudo-principal").getByLabel(/^Consulta/)).toHaveValue(appointment.id);
  });
});
