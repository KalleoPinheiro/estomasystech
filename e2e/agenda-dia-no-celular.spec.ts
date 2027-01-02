import { devices, expect, test } from "@playwright/test";

const { defaultBrowserType: _iphone, ...IPHONE } = devices["iPhone 13"];
const { defaultBrowserType: _pixel, ...PIXEL } = devices["Pixel 7"];

/** AGE-RN-35: no celular a Agenda abre no dia de hoje; a visão escolhida fica na URL. */
test.describe("Agenda no celular abre no Dia", () => {
  for (const [name, device] of [
    ["iPhone", IPHONE],
    ["Android", PIXEL],
  ] as const) {
    test(`${name}: abre no Dia, e o Mês escolhido continua depois de recarregar e mudar de mês`, async ({ browser }) => {
      const context = await browser.newContext(device);
      const page = await context.newPage();
      await page.goto("/agenda");
      const views = page.locator("#conteudo-principal").getByRole("group", { name: "Visão da agenda" });
      const day = views.getByRole("button", { name: "Dia", exact: true });
      const month = views.getByRole("button", { name: "Mês", exact: true });
      await expect(day).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("button", { name: "Próximo dia" })).toBeVisible();

      await month.click();
      await expect(page.locator("[data-mobile-month]")).toBeVisible();
      await expect(page).toHaveURL(/visao=mes/);
      await page.reload();
      await expect(month).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "Próximo mês" }).click();
      await expect(page).toHaveURL(/visao=mes&dia=/);
      await expect(month).toHaveAttribute("aria-pressed", "true");
      await context.close();
    });
  }

  test("computador: segue abrindo no Mês, com a URL limpa", async ({ page }) => {
    await page.goto("/agenda");
    const views = page.locator("#conteudo-principal").getByRole("group", { name: "Visão da agenda" });
    await expect(views.getByRole("button", { name: "Mês", exact: true })).toHaveAttribute("aria-pressed", "true");
    expect(new URL(page.url()).search).toBe("");
  });
});
