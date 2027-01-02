import { type ChildProcess, spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { test, expect } from "@playwright/test";
import { ambienteDoServidor } from "../scripts/verify/app";
import { shown } from "./support/patient-name";
import { literal } from "./support/regexp";
import { sessionCookie } from "./support/session-token";

/**
 * Cadastro antes da busca num processo recém-iniciado (#862, defeito da #860).
 *
 * No build de produção o Next carrega uma cópia dos módulos para a Server Action e outra para a
 * rota de API. O índice cego fica guardado no processo e pertence a quem o criou primeiro: só
 * quando o cadastro pela tela vem antes de qualquer busca a rota recebe o índice da outra cópia.
 * O `global-setup` cadastra paciente pela API e esconde essa ordem; por isso este spec sobe um
 * `next start` só dele, com banco PGlite próprio, e nada aqui cria ou busca paciente antes da tela.
 * A sessão é um cookie assinado, sem login nem semente.
 */

const PRONTO_EM_MS = 50_000;

const PACIENTE = {
  nome: "Benedita Primeira Fictícia",
  cpf: "529.982.247-25",
  telefone: "(11) 90000-0862",
  email: "primeira-do-processo@e2e.estomasystech.test",
};

let servidor: ChildProcess;
let baseUrl: string;
let log = "";

async function portaLivre(): Promise<number> {
  const sonda = createServer();
  await new Promise<void>((resolve) => sonda.listen(0, resolve));
  const { port } = sonda.address() as AddressInfo;
  await new Promise((resolve) => sonda.close(resolve));
  return port;
}

async function pronto(): Promise<boolean> {
  if (servidor.exitCode !== null) {
    throw new Error(`o servidor frio saiu com código ${servidor.exitCode}:\n${log}`);
  }
  return fetch(`${baseUrl}/api/health/ready`, { signal: AbortSignal.timeout(2_000) }).then(
    (resposta) => resposta.status === 200,
    () => false,
  );
}

test.beforeAll(async () => {
  const porta = await portaLivre();
  baseUrl = `http://localhost:${porta}`;
  servidor = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(porta)], {
    env: { ...ambienteDoServidor(process.env), APP_URL: baseUrl },
    // Grupo próprio: o encerramento alcança também os processos que o Next abrir.
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const guardar = (parte: Buffer) => {
    log += parte.toString();
  };
  servidor.stdout?.on("data", guardar);
  servidor.stderr?.on("data", guardar);
  await expect.poll(pronto, { timeout: PRONTO_EM_MS, message: "servidor frio pronto" }).toBe(true);
});

test.afterAll(async () => {
  if (servidor?.pid === undefined || servidor.exitCode !== null) return;
  const saiu = new Promise((resolve) => servidor.once("exit", resolve));
  process.kill(-servidor.pid, "SIGTERM");
  await saiu;
});

test("primeiro paciente do processo, cadastrado pela tela, é achado por nome, CPF, telefone e e-mail", async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({
    baseURL: baseUrl,
    storageState: { cookies: [sessionCookie("servidor-frio@estomasystech.test", "company_admin")], origins: [] },
  });
  const page = await context.newPage();
  const conteudo = page.locator("#conteudo-principal");
  const linha = conteudo.getByRole("row", { name: literal(shown(PACIENTE.nome)) });

  const buscar = async (termo: string): Promise<void> => {
    const resposta = page.waitForResponse((r) => {
      const url = new URL(r.url());
      return url.pathname === "/api/patients/search" && r.request().postDataJSON()?.search === termo;
    });
    await conteudo.getByRole("searchbox").fill(termo);
    expect((await resposta).status(), `busca por «${termo}»`).toBe(200);
  };

  try {
    await page.goto("/pacientes");
    // Lista vazia: prova que nada cadastrou paciente neste processo antes da tela.
    await expect(conteudo.getByText("Nenhum paciente cadastrado.")).toBeVisible();

    await page.getByRole("button", { name: "+ Novo paciente" }).click();
    await page.getByLabel("Nome completo *").fill(PACIENTE.nome);
    await page.getByLabel("CPF").fill(PACIENTE.cpf);
    await page.getByLabel("Email (opcional)").fill(PACIENTE.email);
    await page.getByLabel("Telefone *").fill(PACIENTE.telefone);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(linha).toBeVisible();

    for (const campo of ["nome", "cpf", "telefone", "email"] as const) {
      await test.step(`busca por ${campo}`, async () => {
        await buscar(PACIENTE[campo]);
        await expect(linha).toBeVisible();
        await expect(conteudo.getByRole("alert")).toHaveCount(0);
      });
    }

    // Com um paciente só, a lista sem filtro também o mostraria: um termo sem resultado prova o filtro.
    await buscar("ninguém com este nome");
    await expect(conteudo.getByText(/^Nenhum paciente encontrado para/)).toBeVisible();
    await expect(linha).toHaveCount(0);
  } finally {
    await testInfo.attach("log-do-servidor-frio", { body: log, contentType: "text/plain" });
    await context.close();
  }
});
