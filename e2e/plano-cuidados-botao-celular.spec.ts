import { expect, test } from "@playwright/test";
import { createPatient, unique } from "./support/api";

/**
 * Aba Plano de Cuidados (SAE) no celular (#1084): em 360 e 390 px o botão "+ Novo plano"
 * mostra o rótulo inteiro, sem o texto do Processo de Enfermagem espremê-lo.
 * Mede caixas no navegador: classe CSS não prova layout.
 */

const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
] as const;

for (const viewport of VIEWPORTS) {
  const size = `${viewport.width}x${viewport.height}`;

  test(`"+ Novo plano" não corta o rótulo (${size})`, async ({ page, request }) => {
    await page.setViewportSize(viewport);
    const patient = await createPatient(request, { fullName: `Paciente Plano ${unique()}` });

    await page.goto(`/pacientes/${patient.id}?aba=planoCuidados`);
    const novoPlano = page.getByRole("button", { name: "+ Novo plano" });
    await expect(novoPlano).toBeVisible();

    // Nada transborda a caixa do botão.
    const clipped = await novoPlano.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(clipped).toBeLessThanOrEqual(0);

    // O botão fica inteiro dentro da tela e a página não rola na horizontal.
    const box = await novoPlano.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
