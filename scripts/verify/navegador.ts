/**
 * Roda o fluxo de evidência numa largura: navegador com vídeo, sessão do Admin de Empresa semeada,
 * prints nomeados pelo fluxo e os achados de console, erro de página e `/api/*` com status >= 400.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { type Browser, chromium, type Page } from 'playwright';
import { ADMIN_STORAGE_STATE_PATH, MAIN_BASE_URL } from '../../e2e/support/constants';
import { loadSeedData } from '../../e2e/support/seed-data';
import type { Fluxo } from './fluxos/tipos';
import { alturaPara, nomeDoPrint, type ResultadoLargura } from './lib';

/** `CHROME=/caminho/do/chrome` usa um Chromium já instalado (ambiente sem download do Playwright). */
export function abrirNavegador(): Promise<Browser> {
  const executablePath = process.env.CHROME;
  return chromium.launch(executablePath ? { executablePath } : {});
}

function vigiar(page: Page, achados: string[], esperado: readonly RegExp[]): void {
  const anotar = (texto: string): void => {
    if (!esperado.some((padrao) => padrao.test(texto))) achados.push(texto);
  };
  page.on('console', (mensagem) => {
    if (mensagem.type() === 'error' || mensagem.type() === 'warning') {
      anotar(`console.${mensagem.type()}: ${mensagem.text()}`);
    }
  });
  page.on('pageerror', (erro) => anotar(`pageerror: ${erro.message}`));
  page.on('response', (resposta) => {
    const url = new URL(resposta.url());
    if (url.pathname.startsWith('/api/') && resposta.status() >= 400) {
      anotar(`${resposta.request().method()} ${url.pathname} ${resposta.status()}`);
    }
  });
}

/** Rolagem horizontal da página agora, em px (0 = cabe na largura). */
function transbordo(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Converte o `.webm` do Playwright em `.mp4` (abre em qualquer lugar) e num `.gif` leve para o PR. */
export function converterVideo(webm: string): { mp4: string | null; gif: string | null } {
  const ffmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (ffmpeg.status !== 0) return { mp4: null, gif: null };
  const mp4 = webm.replace(/\.webm$/, '.mp4');
  const gif = webm.replace(/\.webm$/, '.gif');
  const mp4Ok = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
  const filtro = 'fps=6,scale=min(iw\\,640):-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse';
  const gifOk = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-vf', filtro, gif]);
  return { mp4: mp4Ok.status === 0 ? mp4 : null, gif: gifOk.status === 0 ? gif : null };
}

/** Fluxo só de rotas (`--rotas`): abre cada uma e tira um print depois da rede acalmar. */
export function fluxoDeRotas(rotas: readonly string[]): Fluxo {
  return {
    titulo: `Abrir ${rotas.join(', ')}`,
    async passos({ page, print }) {
      for (const rota of rotas) {
        await page.goto(rota);
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
        await print(rota === '/' ? 'inicio' : rota);
      }
    },
  };
}

interface Gravacao {
  browser: Browser;
  fluxo: Fluxo;
  largura: number;
  /** Pasta da evidência; prints em `prints/`, vídeo em `video/`. Caminhos do resultado são relativos a ela. */
  saida: string;
}

export async function gravarLargura({ browser, fluxo, largura, saida }: Gravacao): Promise<ResultadoLargura> {
  const viewport = { width: largura, height: alturaPara(largura) };
  const pastaVideo = path.join(saida, 'video', String(largura));
  mkdirSync(path.join(saida, 'prints'), { recursive: true });
  const context = await browser.newContext({
    baseURL: MAIN_BASE_URL,
    viewport,
    storageState: ADMIN_STORAGE_STATE_PATH,
    timezoneId: 'America/Sao_Paulo',
    locale: 'pt-BR',
    recordVideo: { dir: pastaVideo, size: viewport },
  });
  const page = await context.newPage();
  const achados: string[] = [];
  vigiar(page, achados, fluxo.consoleEsperado ?? []);
  const prints: string[] = [];
  let maiorTransbordo = 0;
  const print = async (momento: string): Promise<void> => {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const arquivo = path.join('prints', nomeDoPrint(largura, prints.length + 1, momento));
    await page.screenshot({ path: path.join(saida, arquivo), fullPage: true });
    prints.push(arquivo);
    maiorTransbordo = Math.max(maiorTransbordo, await transbordo(page));
  };
  let erroDoFluxo: string | null = null;
  try {
    await fluxo.passos({ page, seed: loadSeedData(), largura, print });
  } catch (erro) {
    erroDoFluxo = (erro instanceof Error ? erro.message : String(erro)).split('\n')[0];
    await print('erro').catch(() => undefined);
  }
  const video = page.video();
  await context.close();
  const webm = video ? await video.path() : null;
  return { largura, prints, achados, transbordo: maiorTransbordo, erroDoFluxo, ...videoFinal(webm, saida, largura) };
}

function videoFinal(webm: string | null, saida: string, largura: number): Pick<ResultadoLargura, 'video' | 'gif'> {
  if (!webm) return { video: null, gif: null };
  const destino = path.join(saida, 'video', `fluxo-${largura}.webm`);
  renameSync(webm, destino);
  const { mp4, gif } = converterVideo(destino);
  const relativo = (arquivo: string | null) => (arquivo ? path.relative(saida, arquivo) : null);
  return { video: relativo(mp4) ?? relativo(destino), gif: relativo(gif) };
}
