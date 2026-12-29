import { expect, type Page, test } from "@playwright/test";
import { apiGet, createAppointment, createCondition, createPatient, unique } from "./support/api";
import { saoPauloIso, slotForAttempt } from "./support/dates";

/**
 * Pontos da validação do PR 1185: anel de foco inteiro quando o teclado rola a avaliação de ferida
 * (DEV-251) e «+N mais» sempre à vista no dia cheio da agenda do mês (DEV-252).
 */
const WIDTHS = [360, 390, 768, 1280] as const;
const MIN_TOUCH_PX = 44;
// Tolerância de subpixel.
const TOLERANCE = 0.5;

/** Lado do anel de foco sem espaço na área rolável, ou null se o anel aparece inteiro. */
function clippedRing(page: Page): Promise<string | null> {
  return page.evaluate((tolerance) => {
    const el = document.activeElement as HTMLElement;
    const style = getComputedStyle(el);
    if (style.outlineStyle === "none") return null;
    const ring = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
    const box = el.getBoundingClientRect();
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowY === "visible") continue;
      const clip = parent.getBoundingClientRect();
      const top = box.top - clip.top;
      const bottom = clip.bottom - box.bottom;
      if (Math.min(top, bottom) < ring - tolerance) {
        const name = el.closest("label")?.textContent ?? el.textContent ?? el.tagName;
        return `${name.trim().slice(0, 40)}: topo ${top.toFixed(1)}, base ${bottom.toFixed(1)}, anel ${ring}`;
      }
    }
    return null;
  }, TOLERANCE);
}

/** Percorre a janela com a tecla e devolve os controles com o anel cortado em cima ou embaixo. */
async function walk(page: Page, key: "Tab" | "Shift+Tab", steps: number): Promise<string[]> {
  const problems: string[] = [];
  for (let i = 0; i < steps; i += 1) {
    await page.keyboard.press(key);
    // Dois quadros: a rolagem até o foco já aconteceu.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const problem = await clippedRing(page);
    if (problem) problems.push(problem);
  }
  return problems;
}

for (const width of WIDTHS) {
  test(`avaliação de ferida em ${width}px: anel inteiro ao rolar com Tab e Shift+Tab (DEV-251)`, async ({
    page,
    request,
  }) => {
    const patient = await createPatient(request, { fullName: `Paciente Rolagem ${unique()}` });
    await createCondition(request, patient.id, { kind: "wound", title: `Ferida rolagem ${unique()}` });
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/pacientes/${patient.id}?aba=condicoes`);
    await page.getByRole("button", { name: "+ Avaliação" }).click();
    const sheet = page.getByRole("dialog", { name: /Avaliação — / });
    await sheet.getByLabel("Comprimento (mm)").focus();
    // Mais do que os 83 controles do formulário: passa pelo último e volta ao começo.
    const steps = 85;
    expect(await walk(page, "Tab", steps), "avançando").toEqual([]);
    expect(await walk(page, "Shift+Tab", steps), "voltando").toEqual([]);
  });
}

test.describe("dia com cinco consultas na agenda do mês (DEV-252)", () => {
  const surname = "Cheiodasilva";
  const TOTAL = 5;
  const dayOf = () => {
    const { ymd, dateInput } = slotForAttempt("agenda-mes-dia-cheio");
    return { ymd, key: dateInput };
  };

  test.beforeAll(async ({ request }) => {
    // O Playwright refaz o beforeAll quando reinicia o worker: a massa do dia é criada uma vez só.
    const from = new Date(saoPauloIso(dayOf().ymd, 0)).toISOString();
    const to = new Date(saoPauloIso(dayOf().ymd, 23)).toISOString();
    const existing = await apiGet<unknown[]>(request, `/api/appointments?from=${from}&to=${to}`);
    if (existing.length > 0) return;
    const patient = await createPatient(request, { fullName: `Dalva ${surname}` });
    for (let i = 0; i < TOTAL; i += 1) {
      await createAppointment(request, {
        patientId: patient.id,
        startsAt: saoPauloIso(dayOf().ymd, 10 + i),
        endsAt: saoPauloIso(dayOf().ymd, 10 + i, 30),
        procedure: "Troca de curativo",
        priceCents: 10000,
      });
    }
  });

  for (const { width, hasTouch } of [
    { width: 768, hasTouch: true },
    { width: 768, hasTouch: false },
    { width: 1280, hasTouch: true },
    { width: 1280, hasTouch: false },
  ]) {
    test.describe(`${width}px ${hasTouch ? "com toque" : "com mouse"}`, () => {
      test.use({ viewport: { width, height: 900 }, hasTouch, isMobile: hasTouch });

      test("consultas à vista e «+N mais» inteiros", async ({ page }) => {
        const { key } = dayOf();
        await page.goto(`/agenda?dia=${key}`);
        const cell = page.locator(`#conteudo-principal [data-calendar-day="${key}"]`);
        const more = cell.getByRole("button", { name: /^Ver todas as consultas de/ });
        await expect(more).toHaveText(/^\+\d+ mais$/);
        const shown = cell.getByRole("button", { name: new RegExp(surname) });
        const hiddenCount = Number((await more.innerText()).match(/\d+/)?.[0]);
        expect((await shown.count()) + hiddenCount).toBe(TOTAL);

        const cut = await cell.getByRole("button").evaluateAll((buttons) =>
          buttons.flatMap((el) => {
            const box = el.getBoundingClientRect();
            for (let parent = el.parentElement; parent && parent.id !== "conteudo-principal"; parent = parent.parentElement) {
              if (getComputedStyle(parent).overflowY === "visible") continue;
              const clip = parent.getBoundingClientRect();
              if (box.bottom > clip.bottom + 0.5 || box.top < clip.top - 0.5) return [el.textContent];
            }
            return [];
          }),
        );
        expect(cut).toEqual([]);
        if (hasTouch || width < 1024) {
          expect((await more.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_PX - TOLERANCE);
        }
        await more.click();
        await expect(page.getByRole("dialog").getByRole("button", { name: new RegExp(surname) })).toHaveCount(TOTAL);
      });
    });
  }

  for (const width of [360, 390]) {
    test(`${width}px: a lista do dia mostra as cinco consultas`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/agenda?dia=${dayOf().key}`);
      await page.locator(`#conteudo-principal [data-day="${dayOf().key}"]`).click();
      const list = page.locator("#conteudo-principal [data-day-list]");
      await expect(list.getByText(new RegExp(surname))).toHaveCount(TOTAL);
    });
  }
});
