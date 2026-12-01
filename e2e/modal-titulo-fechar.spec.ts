import { expect, test } from "@playwright/test";

/**
 * O título do `<Modal>` nunca passa por baixo do botão Fechar (#1092).
 *
 * O botão Fechar do `DialogContent` fica em `position: absolute` no canto
 * superior direito. Sem reserva no cabeçalho, um título longo de uma linha só
 * passava por baixo do X em ~376 a 403 px. A garantia é geométrica: a caixa do
 * título termina antes de o botão começar, em qualquer largura, então vale
 * para qualquer título, curto ou longo.
 */
for (const largura of [360, 390, 768, 1280]) {
  test(`título do modal termina antes do botão Fechar em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto("/procedimentos");

    await page.getByRole("button", { name: "+ Novo procedimento" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const titulo = await dialog.getByRole("heading", { name: "Novo procedimento" }).boundingBox();
    const fechar = await dialog.getByRole("button", { name: "Fechar" }).boundingBox();
    expect(titulo).not.toBeNull();
    expect(fechar).not.toBeNull();
    if (!titulo || !fechar) return;

    expect(titulo.x + titulo.width).toBeLessThanOrEqual(fechar.x);
  });
}
