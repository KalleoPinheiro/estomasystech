/**
 * Sobe o build de produção do app só para a evidência: `next start` com banco PGlite em memória e os
 * segredos descartáveis do E2E, o mesmo servidor de `playwright.prod.config.ts`. Depois roda o setup do
 * E2E (Super Admin, Admin de Empresa, dados base), que só cria dados sintéticos. Nunca aponta para
 * banco de homologação nem de produção, e nunca lê um banco de verdade.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { runGlobalSetup } from '../../e2e/global-setup';
import {
  E2E_AUTH_SECRET,
  E2E_BLIND_INDEX_PEPPER,
  E2E_BOOTSTRAP_TOKEN,
  E2E_DATA_ENCRYPTION_KEY,
  MAIN_BASE_URL,
} from '../../e2e/support/constants';

const PRONTO = `${MAIN_BASE_URL}/api/health/ready`;

/** Ambiente do servidor: o de `playwright.prod.config.ts`, sem herdar banco nem segredo do shell. */
export function ambienteDoServidor(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { DATABASE_URL: _banco, ...resto } = base;
  return {
    ...resto,
    NODE_ENV: 'production',
    ESTOMASYSTECH_DB_DRIVER: 'pglite',
    TZ: 'America/Sao_Paulo',
    APP_TIMEZONE: 'America/Sao_Paulo',
    AUTH_SECRET: E2E_AUTH_SECRET,
    DATA_ENCRYPTION_KEY: E2E_DATA_ENCRYPTION_KEY,
    BLIND_INDEX_PEPPER: E2E_BLIND_INDEX_PEPPER,
    ESTOMASYSTECH_BOOTSTRAP_TOKEN: E2E_BOOTSTRAP_TOKEN,
    APP_URL: MAIN_BASE_URL,
    API_RATE_LIMIT_MAX: '100000',
    // Chave de mentira, como no E2E: o envio falha e o bootstrap devolve o convite na resposta.
    RESEND_API_KEY: 're_verify_invalid_key',
    EMAIL_FROM: 'EstomaSysTech Verify <verify@estomasystech.test>',
  };
}

async function respondeu(url: string): Promise<number | null> {
  try {
    const resposta = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return resposta.status;
  } catch {
    return null;
  }
}

async function esperarPronto(servidor: ChildProcess, limiteMs: number): Promise<void> {
  const ate = Date.now() + limiteMs;
  while (Date.now() < ate) {
    if (servidor.exitCode !== null) throw new Error(`o servidor saiu com código ${servidor.exitCode} antes de ficar pronto`);
    if ((await respondeu(PRONTO)) === 200) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`o servidor não respondeu 200 em ${PRONTO} em ${limiteMs / 1000} s`);
}

export interface Servidor {
  parar: () => Promise<void>;
}

/** Sobe `npm run start` (exige `npm run build` antes) e espera o health. Log vai para `log`. */
export async function subirApp(log: (linha: string) => void): Promise<Servidor> {
  if ((await respondeu(MAIN_BASE_URL)) !== null) {
    throw new Error(`${MAIN_BASE_URL} já responde: pare o servidor que está na porta 3000 e rode de novo`);
  }
  const servidor = spawn('npm', ['run', 'start'], {
    env: ambienteDoServidor(process.env),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  servidor.stdout?.on('data', (parte: Buffer) => log(parte.toString()));
  servidor.stderr?.on('data', (parte: Buffer) => log(parte.toString()));
  const parar = async (): Promise<void> => {
    if (servidor.exitCode !== null || servidor.pid === undefined) return;
    process.kill(-servidor.pid, 'SIGTERM');
    await new Promise((resolve) => servidor.once('exit', resolve));
  };
  try {
    await esperarPronto(servidor, 120_000);
  } catch (erro) {
    await parar();
    throw erro;
  }
  return { parar };
}

/** Semeia os dados sintéticos e grava a sessão do Admin de Empresa (`e2e/.auth/admin-storage.json`). */
export async function semear(): Promise<void> {
  await runGlobalSetup({ roleAccounts: false });
}
