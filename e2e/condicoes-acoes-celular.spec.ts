import { expect, test } from "@playwright/test";
import { createCondition, createPatient, unique } from "./support/api";

/**
 * Aba Estomias e feridas no celular (#1042): em 360 e 390 px as ações de cada condição
 * cabem no card (quebrando linha) e "+ Nova condição" mostra o rótulo inteiro.
 * Mede caixas no navegador: classe CSS não prova layout.
 */

const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
] as const;

for (const viewport of VIEWPORTS) {
  const size = `${viewport.width}x${viewport.height}`;

  test(`ações da condição cabem no card e o botão não corta o rótulo (${size})`, async ({ page, request }) => {
    await page.setViewportSize(viewport);
    const patient = await createPatient(request, { fullName: `Paciente Acoes ${unique()}` });
    const wound = await createCondition(request, patient.id, { kind: "wound", title: `Ferida acoes ${unique()}` });

    await page.goto(`/pacientes/${patient.id}?aba=condicoes`);
    await expect(page.getByText(wound.title)).toBeVisible();

    // O botão mostra o texto inteiro: nada transborda a caixa dele.
    const novaCondicao = page.getByRole("button", { name: "+ Nova condição" });
    const clipped = await novaCondicao.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(clipped).toBeLessThanOrEqual(0);

    // Cada ação fica dentro do card da condição.
    const card = page.locator("li").filter({ hasText: wound.title });
    const cardBox = await card.boundingBox();
    expect(cardBox).not.toBeNull();
    const cardRight = (cardBox?.x ?? 0) + (cardBox?.width ?? 0);
    const actions = [
      card.getByRole("button", { name: "Ver avaliações" }),
      card.getByRole("button", { name: "+ Avaliação" }),
      card.getByRole("button", { name: "Marcar resolvida" }),
      card.getByRole("link", { name: "Relatório p/ parceiro" }),
    ];
    for (const action of actions) {
      const box = await action.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(cardRight);
      expect(box?.x ?? 0).toBeGreaterThanOrEqual(cardBox?.x ?? 0);
    }

    // E a página não rola na horizontal.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
