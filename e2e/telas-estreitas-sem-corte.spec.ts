import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  type AppointmentDto,
  changeAppointmentStatus,
  createCondition,
  createPatient,
  unique,
} from "./support/api";
import { createTodayAppointment, todayInClinic } from "./support/today-appointment";

/**
 * Cortes de tela da validação da DEV-222: horário na agenda do mês (DEV-248), toque no menu (DEV-249),
 * nome do paciente na Hoje (DEV-250) e anel de foco na avaliação de ferida (DEV-251).
 * Mede o texto e as caixas no navegador: classe CSS não prova layout.
 */
const WIDTHS = [360, 390, 768, 1280] as const;
const MIN_TOUCH_PX = 44;
// Tolerância de subpixel: 43.98px não é um alvo pequeno.
const TOLERANCE = 0.5;

/**
 * Quanto do texto sai da caixa que o corta, em px (0 = inteiro). Na vertical a caixa da fonte passa
 * 1 ou 2 px da linha sem cortar letra: só conta o que passa de `FONT_BOX_PX` (linha escondida).
 */
function hiddenText(locator: Locator, text: string) {
  const FONT_BOX_PX = 4;
  return locator.evaluate((el, { wanted, fontBox }) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = (node.textContent ?? "").indexOf(wanted);
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + wanted.length);
      const rects = Array.from(range.getClientRects());
      let hidden = 0;
      for (let box = node.parentElement; box && box !== document.body; box = box.parentElement) {
        if (getComputedStyle(box).overflowX === "visible") continue;
        const clip = box.getBoundingClientRect();
        for (const r of rects) {
          hidden = Math.max(hidden, clip.left - r.left, r.right - clip.right);
          hidden = Math.max(hidden, clip.top - r.top - fontBox, r.bottom - clip.bottom - fontBox);
        }
        if (box === el) break;
      }
      return { found: true, hidden };
    }
    return { found: false, hidden: Number.POSITIVE_INFINITY };
  }, { wanted: text, fontBox: FONT_BOX_PX });
}

test.describe("consultas de hoje em tela estreita", () => {
  let created: AppointmentDto | null = null;
  const procedure = "Curativo com desbridamento";
  const firstName = "Wanderleia";
  const lastName = `Vasconcelos${unique()}`;

  test.beforeAll(async ({ request }) => {
    created = await createTodayAppointment(request, { fullName: `${firstName} ${lastName}`, procedure });
  });

  test.afterAll(async ({ request }) => {
    // Cancelada não vira «consulta sem desfecho» para as specs seguintes.
    if (created) await changeAppointmentStatus(request, created.id, "cancel");
  });

  for (const width of [768, 1280]) {
    test(`agenda do mês em ${width}px: horário inteiro, reticências só no nome (DEV-248)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/agenda");
      const chip = page
        .locator("#conteudo-principal")
        .locator(`[data-calendar-day="${todayInClinic()}"]`)
        .getByRole("button", { name: new RegExp(lastName) });
      await expect(chip).toBeVisible();
      const time = await hiddenText(chip, "00:00");
      expect(time.found).toBe(true);
      expect(time.hidden).toBeLessThanOrEqual(TOLERANCE);
      // O nome não cabe: quem corta é uma caixa com reticências.
      const ellipsis = await chip.evaluate((el) =>
        [el, ...el.querySelectorAll("*")].some(
          (box) =>
            box.scrollWidth > box.clientWidth &&
            getComputedStyle(box).textOverflow === "ellipsis" &&
            !getComputedStyle(box).display.includes("flex"),
        ),
      );
      expect(ellipsis).toBe(true);
    });
  }

  for (const width of WIDTHS) {
    test(`Hoje em ${width}px: primeiro e último nome legíveis, em até duas linhas (DEV-250)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      const row = page.locator("#conteudo-principal [data-day-highlights] ~ ul li").filter({ hasText: lastName });
      await expect(row).toBeVisible();
      for (const text of [firstName, lastName, procedure]) {
        const result = await hiddenText(row, text);
        expect(result.found, text).toBe(true);
        expect(result.hidden, text).toBeLessThanOrEqual(TOLERANCE);
      }
      const lines = await row.getByText(lastName).evaluate((el) => {
        const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
        return Math.round(el.getBoundingClientRect().height / lineHeight);
      });
      expect(lines).toBeLessThanOrEqual(2);

      // O link do cabeçalho respeita a margem interna do cartão.
      const link = page.getByRole("link", { name: "Ver agenda completa" });
      const excess = await link.evaluate((el) => {
        const header = el.parentElement as HTMLElement;
        return el.getBoundingClientRect().right - header.getBoundingClientRect().right;
      });
      expect(excess).toBeLessThanOrEqual(TOLERANCE);
    });
  }
});

async function menuLinkHeights(menu: Locator): Promise<number[]> {
  await expect(menu.getByRole("link", { name: "Pacientes" })).toBeVisible();
  return menu.locator("nav a").evaluateAll((links) => links.map((el) => el.getBoundingClientRect().height));
}

async function openDrawer(page: Page): Promise<Locator> {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", /.*/);
  await page.locator(".sv-app-sidebar-trigger").click();
  return page.getByRole("dialog", { name: "Navigation" });
}

for (const width of [360, 390, 768]) {
  test(`menu em ${width}px: cada link com 44px de toque (DEV-249)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const heights = await menuLinkHeights(await openDrawer(page));
    expect(heights.length).toBeGreaterThan(5);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(MIN_TOUCH_PX - TOLERANCE);
  });
}

test("menu em 1280px com mouse: links continuam com 24px (DEV-249)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const heights = await menuLinkHeights(page.locator("aside.sv-app-sidebar"));
  expect(Math.max(...heights)).toBeLessThan(MIN_TOUCH_PX);
});

for (const width of WIDTHS) {
  test(`avaliação de ferida em ${width}px: anel de foco inteiro (DEV-251)`, async ({ page, request }) => {
    const patient = await createPatient(request, { fullName: `Paciente Anel ${unique()}` });
    await createCondition(request, patient.id, { kind: "wound", title: `Ferida anel ${unique()}` });
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/pacientes/${patient.id}?aba=condicoes`);
    await page.getByRole("button", { name: "+ Avaliação" }).click();
    const sheet = page.getByRole("dialog", { name: /Avaliação — / });
    const field = sheet.getByLabel("Comprimento (mm)");
    await field.focus();
    const ring = await field.evaluate((el) => {
      const style = getComputedStyle(el);
      const size = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
      const box = el.getBoundingClientRect();
      let room = Number.POSITIVE_INFINITY;
      for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX === "visible") continue;
        const clip = parent.getBoundingClientRect();
        room = Math.min(room, box.left - clip.left, clip.right - box.right, box.top - clip.top);
      }
      return { size, room, style: style.outlineStyle };
    });
    expect(ring.style).not.toBe("none");
    expect(ring.size).toBeGreaterThan(0);
    expect(ring.room).toBeGreaterThanOrEqual(ring.size - TOLERANCE);
  });
}
