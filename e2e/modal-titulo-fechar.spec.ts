import { expect, test } from "@playwright/test";

/**
 * O título do `<Modal>` nunca passa por baixo do botão Fechar (#1092).
 *
 * O botão Fechar do `DialogContent` fica em `position: absolute` no canto
 * superior direito. Sem reserva no cabeçalho, um título longo de uma linha só
 * passava por baixo do X em ~376 a 403 px (achado com "Desativar verificação em
 * duas etapas?" em 390 px). O teste abre um diálogo real, troca o título pelo
 * texto do achado e mede o fim de cada linha do texto contra o início do botão.
 */
const TITULO_LONGO = "Desativar verificação em duas etapas?";

for (const largura of [360, 390, 768, 1280]) {
  test(`título longo do modal termina antes do botão Fechar em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto("/procedimentos");

    await page.getByRole("button", { name: "+ Novo procedimento" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const titulo = dialog.getByRole("heading", { name: "Novo procedimento" });
    const fimDoTexto = await titulo.evaluate((el, texto) => {
      el.textContent = texto;
      const range = document.createRange();
      range.selectNodeContents(el);
      return Math.max(...Array.from(range.getClientRects(), (r) => r.right));
    }, TITULO_LONGO);
    await expect(dialog.getByRole("heading", { name: TITULO_LONGO })).toBeVisible();

    const fechar = await dialog.getByRole("button", { name: "Fechar" }).boundingBox();
    expect(fechar).not.toBeNull();
    expect(fimDoTexto).toBeLessThanOrEqual(fechar?.x ?? 0);
  });
}
