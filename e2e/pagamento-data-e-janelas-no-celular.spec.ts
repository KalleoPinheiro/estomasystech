import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  apiGet,
  apiPut,
  changeAppointmentStatus,
  createAppointment,
  createInvoice,
  createPatient,
  createProfessional,
  type InvoiceDto,
  unique,
} from "./support/api";
import { businessDay } from "./support/dates";
import { todayInClinic } from "./support/today-appointment";

/** DEV-275: janela que cabe no celular, consulta do dia acima da barra e data do pagamento. */

const pad = (n: number) => String(n).padStart(2, "0");
const LONG_NAME = "Maximiliana Aparecida dos Santos Albuquerque de Vasconcelos Montenegro";

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("elemento sem caixa: não está visível");
  return box;
}

/** Nada dentro da janela passa da largura, e a janela não passa da tela. */
async function expectFits(page: Page, dialog: Locator) {
  const { overflow, right } = await dialog.evaluate((el) => ({
    overflow: el.scrollWidth - el.clientWidth,
    right: el.getBoundingClientRect().right,
  }));
  expect(overflow).toBeLessThanOrEqual(0);
  expect(right).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
}

async function expectInside(dialog: Locator, item: Locator) {
  const [outer, inner] = [await boxOf(dialog), await boxOf(item)];
  expect(inner.x).toBeGreaterThanOrEqual(outer.x);
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
}

for (const width of [360, 390, 768, 1280]) {
  test(`nomes longos não alargam a busca da Agenda nem a nova consulta (${width}px)`, async ({ page, request }) => {
    const professional = await createProfessional(request, { fullName: `Enf. ${LONG_NAME} ${unique()}` });
    const patient = await createPatient(request, { fullName: `${LONG_NAME} ${unique()}` });
    const day = businessDay(170);
    const date = `${day.year}-${pad(day.month)}-${pad(day.day)}`;
    const appointment = await createAppointment(request, {
      patientId: patient.id,
      startsAt: `${date}T14:00:00-03:00`,
      endsAt: `${date}T15:00:00-03:00`,
      procedure: "Curativo com desbridamento e troca de bolsa de colostomia",
      priceCents: 10000,
      professionalId: professional.id,
    });
    await changeAppointmentStatus(request, appointment.id, "cancel");

    await page.setViewportSize({ width, height: 800 });
    await page.goto("/agenda");
    await page.getByRole("button", { name: "Buscar paciente" }).click();
    const search = page.getByRole("dialog", { name: "Buscar paciente na agenda" });
    await search.getByLabel("Paciente", { exact: true }).fill(patient.fullName);
    const option = search.getByRole("button", { name: patient.fullName });
    await expect(option).toBeVisible();
    await expectFits(page, search);
    await expectInside(search, option);
    await option.click();

    const row = search.getByRole("region", { name: "Próximas consultas" }).getByRole("button");
    const status = row.getByText("Cancelada", { exact: true });
    await expect(status).toBeVisible();
    await expectFits(page, search);
    await expectInside(search, status);
    await expectInside(search, search.getByRole("button", { name: "Trocar" }));
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "+ Nova consulta" }).click();
    const form = page.getByRole("dialog", { name: "Nova consulta" });
    await form.getByLabel("Paciente *", { exact: true }).fill(patient.fullName);
    await form.getByRole("button", { name: patient.fullName }).click();
    await expect(form.getByRole("button", { name: "Trocar" })).toBeVisible();
    await expectFits(page, form);
    await expectInside(form, form.getByRole("button", { name: "Trocar" }));
  });
}

test("Hoje do Admin em 360 x 740: a próxima consulta inteira fica acima da barra inferior", async ({
  page,
  request,
}) => {
  interface Schedule {
    weekdays: number[];
    startHour: number;
    endHour: number;
    minGapMinutes: number;
  }
  // Antes de abrir a grade: se falharem, a grade das outras specs segue intacta.
  const patient = await createPatient(request, { fullName: `Paciente Proxima ${unique()}` });
  const professional = await createProfessional(request);
  const { config } = await apiGet<{ config: Schedule }>(request, "/api/settings/schedule");
  await apiPut(request, "/api/settings/schedule", {
    ...config,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    startHour: 0,
    endHour: 24,
  });
  const today = todayInClinic();
  // Último horário do dia: a consulta ainda está por vir e o «Próximo atendimento» aparece.
  const appointment = await createAppointment(request, {
    patientId: patient.id,
    professionalId: professional.id,
    startsAt: `${today}T23:30:00-03:00`,
    endsAt: new Date(new Date(`${today}T23:30:00-03:00`).getTime() + 30 * 60_000).toISOString(),
    // Texto longo no destaque não pode empurrar a lista para baixo da barra.
    procedure: "Curativo com desbridamento, troca de bolsa de colostomia e orientação à família sobre a pele",
    priceCents: 10000,
  }).finally(() => apiPut(request, "/api/settings/schedule", config));
  try {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    await expect(page.locator("#conteudo-principal [data-next-appointment]")).toBeVisible();
    const first = page.locator("#conteudo-principal [data-day-highlights] ~ ul li").first();
    const [item, nav] = [await boxOf(first), await boxOf(page.locator("[data-bottom-nav]"))];
    expect(item.y + item.height).toBeLessThanOrEqual(nav.y);
  } finally {
    await changeAppointmentStatus(request, appointment.id, "cancel");
  }
});

test.describe("data do pagamento", () => {
  async function openPayment(page: Page, patientName: string) {
    await page.goto("/faturamento");
    await page
      .getByRole("row")
      .filter({ hasText: patientName })
      .getByRole("button", { name: "Receber" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Data do pagamento")).toBeVisible();
    return dialog;
  }

  test("ano digitado errado é recusado na tela e no servidor", async ({ page, request }) => {
    const patient = await createPatient(request, { fullName: `Aa Ano ${unique()}` });
    const invoice = await createInvoice(request, {
      patientId: patient.id,
      description: "Curativo",
      amountCents: 8000,
    });
    const dialog = await openPayment(page, patient.fullName.split(" ").at(-1) ?? "");
    await dialog.getByLabel("Data do pagamento").fill("0202-01-15");
    await dialog.getByLabel("Valor recebido (R$)").focus();
    await expect(dialog.getByRole("alert")).toContainText("Confira o ano");
    await expect(dialog.getByRole("button", { name: "Pix" })).toBeDisabled();

    for (const body of [{ action: "pay" }, { action: "pay_partial", amountCents: 1000 }]) {
      const response = await request.patch(`/api/invoices/${invoice.id}`, {
        data: { ...body, method: "pix", paidAt: "0202-01-15T15:00:00.000Z" },
      });
      expect(response.status()).toBe(400);
    }
  });

  test("janela aberta antes da meia-noite grava o dia mostrado", async ({ page, request }) => {
    const patient = await createPatient(request, { fullName: `Aa Virada ${unique()}` });
    await createInvoice(request, { patientId: patient.id, description: "Curativo", amountCents: 8000 });
    // O navegador vive a virada de ontem para hoje; o servidor segue no relógio real.
    const midnight = new Date(`${todayInClinic()}T00:00:00-03:00`).getTime();
    await page.clock.setFixedTime(midnight - 30_000);
    const dialog = await openPayment(page, patient.fullName.split(" ").at(-1) ?? "");
    const shownDay = await dialog.getByLabel("Data do pagamento").inputValue();
    await dialog.getByRole("button", { name: "Pix" }).click();
    await page.clock.setFixedTime(midnight + 1_000);
    await dialog.getByRole("button", { name: "Confirmar recebimento" }).click();
    await expect(dialog).toBeHidden();

    const [paid] = await apiGet<(InvoiceDto & { paidAt: string })[]>(
      request,
      `/api/invoices?patientId=${patient.id}`,
    );
    expect(new Date(paid.paidAt).getTime()).toBeLessThan(midnight);
    expect(paid.paidAt.slice(0, 10)).toBe(shownDay);
  });
});
