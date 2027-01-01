import { expect, type Locator, test } from "@playwright/test";
import { changeAppointmentStatus, createAppointment, createPatient, createProfessional, unique } from "./support/api";
import { goToMonth } from "./support/calendar";
import { businessDay } from "./support/dates";
import { shown } from "./support/patient-name";
import { createTodayAppointment } from "./support/today-appointment";

/** DEV-269: nova consulta no próximo horário, busca por paciente, cancelada com selo e telas do celular. */

const pad = (n: number) => String(n).padStart(2, "0");
const PHONE = { width: 360, height: 740 };

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("elemento sem caixa: não está visível");
  return box;
}

test.describe("agenda: horário, busca e cancelada (DEV-269)", () => {
  // Navegador em inglês dos EUA: era onde o campo de hora virava AM/PM.
  test.describe("em navegador en-US", () => {
    test.use({ locale: "en-US" });

    test("a nova consulta abre num horário futuro, em 24h, e avisa quando a hora já passou", async ({ page }) => {
      await page.goto("/agenda");
      const suggestion = page.waitForResponse((r) => r.url().includes("/api/appointments/next-slot"));
      await page.getByRole("button", { name: "+ Nova consulta" }).click();
      expect((await suggestion).ok()).toBeTruthy();
      const form = page.getByRole("dialog", { name: "Nova consulta" });
      const start = form.getByLabel("Início *");
      const date = form.getByLabel("Data *");

      await expect(start).toHaveValue(/^([01]\d|2[0-3]):[0-5]\d$/);
      const suggested = new Date(`${await date.inputValue()}T${await start.inputValue()}:00-03:00`);
      expect(suggested.getTime()).toBeGreaterThan(Date.now());
      await expect(form.getByText("Este horário já passou")).toHaveCount(0);

      await start.fill("");
      await start.pressSequentially("1630");
      await expect(start).toHaveValue("16:30");
      await date.fill("2026-01-05");
      await expect(form.getByText("Este horário já passou")).toBeVisible();
    });
  });

  for (const width of [360, 1280]) {
    test(`a busca por paciente acha a consulta cancelada, que também aparece na grade (${width}px)`, async ({
      page,
      request,
    }) => {
      const professional = await createProfessional(request, { fullName: `Enf. Busca ${unique()}` });
      const patient = await createPatient(request, { fullName: `Paciente Busca ${unique()}` });
      const day = businessDay(165);
      const date = `${day.year}-${pad(day.month)}-${pad(day.day)}`;
      const appointment = await createAppointment(request, {
        patientId: patient.id,
        startsAt: `${date}T14:00:00-03:00`,
        endsAt: `${date}T15:00:00-03:00`,
        procedure: "Troca de bolsa",
        priceCents: 10000,
        professionalId: professional.id,
      });
      await changeAppointmentStatus(request, appointment.id, "cancel");

      await page.setViewportSize({ width, height: 900 });
      await page.goto("/agenda");
      await page.getByRole("button", { name: "Buscar paciente" }).click();
      const search = page.getByRole("dialog", { name: "Buscar paciente na agenda" });
      const requested: string[] = [];
      page.on("request", (r) => requested.push(decodeURIComponent(r.url())));
      await search.getByLabel("Paciente", { exact: true }).fill(patient.fullName);
      await search.getByRole("button", { name: patient.fullName }).click();
      const row = search.getByRole("region", { name: "Próximas consultas" }).getByRole("button");
      await expect(row).toContainText("Cancelada");
      await expect(row).toContainText("14:00");
      await row.click();
      await expect(page.getByRole("dialog", { name: "Detalhes da consulta" })).toContainText(patient.fullName);
      // O nome buscado vai no corpo do pedido: nenhuma URL o carrega.
      expect(requested.some((url) => url.includes("/api/patients/search"))).toBe(true);
      expect(requested.filter((url) => url.includes("Paciente Busca"))).toEqual([]);
      expect(page.url()).not.toContain("Paciente");
      await page.keyboard.press("Escape");

      // Sem mexer no filtro, a cancelada está na grade com o selo.
      await page.locator("#conteudo-principal").getByLabel("Filtrar por profissional").selectOption(professional.id);
      await goToMonth(page, day);
      if (width < 768) {
        await page.getByRole("button", { name: `${day.day}, só com consultas canceladas`, exact: true }).click();
        const item = page.locator("[data-day-list]").getByRole("button", { name: /^14:00/ });
        await expect(item).toContainText("Cancelada");
        // Tocar no dia traz a lista para a vista, acima da barra inferior.
        await expect
          .poll(async () => {
            const [itemBox, navBox] = [await boxOf(item), await boxOf(page.locator("[data-bottom-nav]"))];
            return itemBox.y + itemBox.height <= navBox.y;
          })
          .toBe(true);
      } else {
        const chip = page.getByRole("button", { name: `14:00 ${shown(patient.fullName)}`, exact: true });
        await expect(chip.locator("[data-cancelled-tag]")).toBeVisible();
        // O nome longo corta dentro do bloco, sem invadir o dia seguinte.
        const [name, block] = [await boxOf(chip.locator("span").first()), await boxOf(chip)];
        expect(name.x + name.width).toBeLessThanOrEqual(block.x + block.width);
      }
    });
  }
});

test.describe("telas do celular (DEV-269)", () => {
  test.use({ viewport: PHONE });

  test("Hoje: indicadores ocupam a largura útil e a consulta do dia não nasce sob a barra inferior", async ({
    page,
    request,
  }) => {
    const appointment = await createTodayAppointment(request, {
      fullName: `Paciente Celular ${unique()}`,
      procedure: "Troca de curativo",
    });
    try {
      await page.goto("/");
      const grid = page.locator("#conteudo-principal [data-kpi-grid]");
      await expect(grid).toBeVisible();
      const gridBox = await boxOf(grid);
      const cards = await grid.locator("a > *").all();
      expect(cards).toHaveLength(4);
      for (const card of cards) {
        // Duas colunas com 12 px entre elas.
        expect((await boxOf(card)).width).toBeGreaterThanOrEqual((gridBox.width - 12) / 2 - 1);
      }

      const first = page.locator("[data-day-highlights] ~ ul li").first();
      const [item, nav] = [await boxOf(first), await boxOf(page.locator("[data-bottom-nav]"))];
      expect(item.y + item.height).toBeLessThanOrEqual(nav.y);
    } finally {
      await changeAppointmentStatus(request, appointment.id, "cancel");
    }
  });

  test("prontuário: a seta mostra que há mais abas e rola até a última", async ({ page, request }) => {
    const patient = await createPatient(request, { fullName: `Paciente Abas ${unique()}` });
    await page.goto(`/pacientes/${patient.id}`);
    const right = page.locator('[data-tab-scroll="right"]');
    const left = page.locator('[data-tab-scroll="left"]');
    await expect(right).toBeVisible();
    await expect(left).toHaveCount(0);

    const last = page.getByRole("tab").last();
    await expect(async () => {
      if (await right.isVisible()) await right.click({ timeout: 1000 });
      await expect(right).toHaveCount(0, { timeout: 1000 });
    }).toPass();
    await expect(left).toBeVisible();
    await expect(last).toBeInViewport({ ratio: 1 });
  });

  test("pacientes: Desativar pesa menos que Prontuário e Editar e segue pedindo confirmação", async ({
    page,
    request,
  }) => {
    const patient = await createPatient(request, { fullName: `Aa Peso ${unique()}` });
    await page.goto("/pacientes");
    await page.getByPlaceholder(/Buscar por nome/).fill(patient.fullName);
    const group = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: shown(patient.fullName) }) })
      .getByTestId("patient-row-actions");
    const style = (locator: Locator) =>
      locator.evaluate((el) => {
        const { fontWeight, color } = getComputedStyle(el);
        return { weight: Number(fontWeight), color };
      });
    const remove = group.getByRole("button", { name: "Desativar" });
    const edit = group.getByRole("button", { name: "Editar" });
    await expect(remove).toBeVisible();
    const [removeStyle, editStyle] = [await style(remove.getByText("Desativar")), await style(edit)];
    expect(removeStyle.weight).toBeLessThan(editStyle.weight);
    expect(removeStyle.color).not.toBe(editStyle.color);

    await remove.click();
    await expect(page.getByRole("alertdialog", { name: "Desativar paciente?" })).toBeVisible();
  });
});
