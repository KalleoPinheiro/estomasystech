import { expect, test } from "@playwright/test";
import { createProfessional, unique } from "./support/api";

/** #1256: a hora é digitada e exibida em 24h também nas Configurações e no horário do profissional. */

// Navegador em inglês dos EUA: era onde o campo de hora virava AM/PM.
test.use({ locale: "en-US" });

for (const width of [360, 1280]) {
  test(`pausa de almoço em 24h; hora que não existe não é gravada (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/configuracoes/horarios");
    const lunch = page.getByRole("checkbox", { name: "Pausa para almoço" });
    // A grade é da empresa inteira: este teste não grava nada nela.
    await expect(lunch).toBeVisible();
    if (!(await lunch.isChecked())) await lunch.check();

    const end = page.getByLabel("Fim da pausa");
    await expect(page.getByLabel("Início da pausa")).toHaveValue(/^([01]\d|2[0-3]):[0-5]\d$/);
    await end.fill("");
    await end.pressSequentially("1330");
    await expect(end).toHaveValue("13:30");

    await end.fill("");
    await end.pressSequentially("1275");
    await page.getByRole("button", { name: "Salvar grade" }).click();
    await expect(page.getByText(/O almoço precisa começar antes de terminar/)).toBeVisible();
  });

  test(`horário do profissional em 24h, gravado como digitado (${width}px)`, async ({ page, request }) => {
    const professional = await createProfessional(request, { fullName: `Aa Enf. Hora ${unique()}` });
    await page.setViewportSize({ width, height: 740 });
    const open = async () => {
      await page.goto("/profissionais");
      const row = page.getByRole("row").filter({ hasText: professional.fullName });
      await row.getByRole("button", { name: "Horários" }).click();
      return page.getByRole("dialog", { name: `Horários — ${professional.fullName}` });
    };

    const dialog = await open();
    await dialog.getByRole("checkbox", { name: "Quarta" }).check();
    const end = dialog.getByLabel("Quarta: fim");
    await expect(end).toHaveValue("18:00");
    await end.fill("");
    await end.pressSequentially("1630");
    await expect(end).toHaveValue("16:30");
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await dialog.getByRole("button", { name: "Salvar horários" }).click();
    await expect(dialog).toBeHidden();

    await expect((await open()).getByLabel("Quarta: fim")).toHaveValue("16:30");
  });
}
