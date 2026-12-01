import { expect, test } from "@playwright/test";
import { apiPost } from "./support/api";
import { validCnpj } from "./support/cnpj";
import { MAIN_BASE_URL, SUPER_ADMIN_STORAGE_STATE_PATH } from "./support/constants";
import { totpCode, totpStep } from "./support/totp";

/**
 * #1090 (ADR-118): o 2FA é opcional para toda a equipe. O Admin de Empresa
 * novo entra só com a senha, liga o autenticador em Minha conta, desliga com
 * senha + código e volta a entrar sem código.
 */
const PASSWORD = "senha-do-2fa-opcional-123";
// IP de documentação (RFC 5737) próprio: login e definir senha têm limite por IP.
const LOGIN_IP = "198.51.100.216";

test.describe("2FA opcional", () => {
  test.use({ storageState: SUPER_ADMIN_STORAGE_STATE_PATH });

  test("admin entra sem 2FA, liga e desliga o próprio 2FA em Minha conta", async ({ page, browser }) => {
    const digits = String(Date.now()).slice(-12).padStart(12, "0");
    const adminEmail = `admin-${digits}@2fa-opcional-e2e.test`;
    const { admin } = await apiPost<{ admin: { inviteUrl: string } }>(page.request, "/api/platform/clinics", {
      name: `Clínica 2FA Opcional ${digits}`,
      cnpj: validCnpj(`${digits.slice(0, 11)}4`),
      contactPhone: "11 3333-4444",
      contactEmail: "contato@2fa-opcional-e2e.test",
      adminEmail,
    });
    const token = new URL(admin.inviteUrl).searchParams.get("token");
    const setPassword = await page.request.post("/api/auth/set-password", {
      data: { token, password: PASSWORD },
      headers: { "x-forwarded-for": LOGIN_IP },
    });
    expect(setPassword.status()).toBe(200);

    const member = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      baseURL: MAIN_BASE_URL,
      extraHTTPHeaders: { "x-forwarded-for": LOGIN_IP },
    });
    const memberPage = await member.newPage();
    const login = async () => {
      await memberPage.goto("/login");
      await memberPage.getByLabel("Email", { exact: true }).fill(adminEmail);
      await memberPage.getByLabel("Senha", { exact: true }).fill(PASSWORD);
      await memberPage.getByRole("button", { name: "Entrar" }).click();
    };
    const today = memberPage.getByRole("heading", { name: "Hoje", exact: true });

    await login();
    await expect(today).toBeVisible();

    await memberPage.goto("/minha-conta");
    await expect(memberPage.getByText("Recomendado.")).toBeVisible();
    await memberPage.getByLabel("Senha atual").last().fill(PASSWORD);
    await memberPage.getByRole("button", { name: "Ligar segundo fator" }).click();
    const secret = (await memberPage.getByTestId("mfa-secret").textContent())?.trim() ?? "";
    const step = totpStep();
    await memberPage.getByLabel("Código do autenticador", { exact: true }).fill(totpCode(secret, step));
    await memberPage.getByRole("button", { name: "Confirmar" }).click();
    await memberPage.getByRole("button", { name: "Já guardei os códigos" }).click();

    await memberPage.getByRole("button", { name: "Desativar verificação em duas etapas" }).click();
    const dialog = memberPage.getByRole("dialog");
    await expect(dialog).toContainText("é o recomendado");
    await dialog.getByLabel("Senha atual").fill(PASSWORD);
    // O passo seguinte ainda está na janela ±1 e não foi usado no cadastro.
    await dialog.getByLabel("Código do autenticador ou de recuperação").fill(totpCode(secret, step + 1));
    await dialog.getByRole("button", { name: "Desativar" }).click();
    await expect(memberPage.getByRole("button", { name: "Ligar segundo fator" })).toBeVisible();

    await member.clearCookies();
    await login();
    await expect(today).toBeVisible();
    await member.close();
  });
});
