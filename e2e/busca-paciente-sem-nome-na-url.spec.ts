import { expect, test } from "@playwright/test";
import { createPatient, unique } from "./support/api";
import { shown } from "./support/patient-name";

/** DEV-269: o que se digita na busca de paciente vai no corpo do pedido, nunca na URL. */
test.describe("busca de paciente sem o nome na URL", () => {
  for (const width of [360, 1280]) {
    test(`lista de Pacientes e fatura (${width}px)`, async ({ page, request }) => {
      const term = `Endereço ${unique()}`;
      const patient = await createPatient(request, { fullName: `Paciente ${term}` });
      const requested: string[] = [];
      page.on("request", (r) => requested.push(decodeURIComponent(r.url())));
      await page.setViewportSize({ width, height: 900 });

      await page.goto("/pacientes");
      const search = page.waitForResponse((r) => r.url().endsWith("/api/patients/search"));
      await page.getByRole("searchbox", { name: /Buscar por nome, email ou telefone/ }).fill(term);
      expect((await search).ok()).toBe(true);
      await expect(page.locator("#conteudo-principal").getByText(shown(patient.fullName)).first()).toBeVisible();

      await page.goto("/faturamento");
      await page.getByRole("button", { name: /Nova fatura/ }).click();
      await page.getByLabel(/^Paciente/).fill(term);
      await expect(page.getByRole("button", { name: patient.fullName, exact: true })).toBeVisible();

      expect(requested.filter((url) => url.includes("/api/patients/search"))).toHaveLength(2);
      expect(requested.filter((url) => url.includes("Endereço"))).toEqual([]);
    });
  }
});
