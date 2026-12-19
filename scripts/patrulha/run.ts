/**
 * Patrulha noturna (ADR-123). Dois comandos, chamados por `.github/workflows/patrulha-noturna.yml`:
 *
 *   npx tsx scripts/patrulha/run.ts falhas --relatorio <playwright.json> --pasta e2e
 *     Imprime um `arquivo:linha` por teste que falhou ou só passou no retry, para a etapa que os repete.
 *
 *   npx tsx scripts/patrulha/run.ts relatorio --dir <artefatos> --repo <dono/nome> --run-url <url> [--saida <dir>] [--aplicar]
 *     Junta os relatórios da rodada, monta os achados e planeja uma issue por achado. Sem `--aplicar` é ensaio:
 *     escreve o plano no resumo e não toca em issue nenhuma. Com `--aplicar` cria ou edita as issues (rótulo
 *     `patrulha`) com o GITHUB_TOKEN. Com `--aplicar`, sai 1 quando há achado, para o run ficar vermelho no Actions.
 *     Com `--saida`, grava `resumo.json` e `resumo.md` (DEV-232): o job `publicar` leva os dois para a branch
 *     `patrulha/relatorios`, onde quem só tem git lê a rodada.
 *
 * A patrulha nunca corrige, nunca faz merge e nunca fala com produção. Regras em `lib.ts`.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  type Achado,
  type Acao,
  achadoE2E,
  achadosAudit,
  achadosJobs,
  achadosVitest,
  achadoWorkflow,
  contarRepeticoes,
  errosGlobaisPlaywright,
  falhasPlaywright,
  formatarResumo,
  formatarResumoMaquinaMd,
  idDoTeste,
  type IssueAberta,
  type MetaRodada,
  montarResumoMaquina,
  type PwRelatorio,
  planejar,
  ROTULO,
  type ResultadoIssue,
  type ResultadosJobs,
  resultadosDoPlano,
  type RunWorkflow,
  chave,
  limparErro,
} from './lib';

const PASTA_E2E = 'e2e';

/**
 * Prefixo do artefato → como rodar de novo aquele teste. O último item é o comando; os anteriores, o preparo.
 * `CI=1` no dev e no console: fora do CI o Playwright reaproveita um servidor já de pé, e cada rodada da
 * repetição precisa de servidor e banco novos.
 */
const COMANDOS_E2E: Record<string, string[]> = {
  'e2e-prod': ['npm run build', 'npx playwright test -c playwright.prod.config.ts'],
  'e2e-dev': ['CI=1 npx playwright test'],
  'e2e-console': ['CI=1 npx playwright test -c playwright.console.config.ts'],
};

/** Job do workflow → relatórios que ele tem de deixar. Um por shard: shard que cai não some atrás dos outros. */
const RELATORIOS_EXIGIDOS: Record<string, string[]> = {
  integracao: ['integracao.json'],
  'e2e-prod': ['e2e-prod-1.json', 'e2e-prod-2.json', 'e2e-prod-3.json'],
  'e2e-dev': ['e2e-dev.json', 'e2e-console.json'],
  auditoria: ['audit.json'],
  estado: ['workflows.json'],
};

function opcao(args: string[], nome: string): string | undefined {
  const i = args.indexOf(nome);
  const v = i >= 0 ? args[i + 1] : undefined;
  return v && !v.startsWith('--') ? v : undefined;
}

function exigir(args: string[], nome: string): string {
  const v = opcao(args, nome);
  if (!v) {
    console.error(`✗ falta ${nome}`);
    process.exit(2);
  }
  return v;
}

function lerJson<T>(arquivo: string): T | null {
  try {
    return JSON.parse(readFileSync(arquivo, 'utf8')) as T;
  } catch {
    return null;
  }
}

function comandoFalhas(args: string[]): void {
  const r = lerJson<PwRelatorio>(exigir(args, '--relatorio'));
  if (!r) return;
  const pasta = opcao(args, '--pasta') ?? PASTA_E2E;
  const locais = new Set(falhasPlaywright(r, pasta).map((f) => f.local));
  for (const l of locais) console.log(l);
}

function achadosE2E(dir: string, arquivos: string[]): Achado[] {
  const achados: Achado[] = [];
  for (const arq of arquivos) {
    const m = arq.match(/^(e2e-[a-z]+)(?:-\d)?\.json$/);
    const comando = m ? COMANDOS_E2E[m[1]] : undefined;
    if (!comando) continue;
    const r = lerJson<PwRelatorio>(path.join(dir, arq));
    if (!r) continue;
    // `repetir.sh` grava uma rodada por arquivo: `<relatorio>.repeticao-<n>.json`.
    const prefixo = arq.replace(/\.json$/, '.repeticao-');
    const reps = arquivos
      .filter((x) => x.startsWith(prefixo) && x.endsWith('.json'))
      .map((x) => lerJson<PwRelatorio>(path.join(dir, x)))
      .filter((x): x is PwRelatorio => x !== null);
    const contagem = contarRepeticoes(reps, PASTA_E2E);
    for (const f of falhasPlaywright(r, PASTA_E2E)) achados.push(achadoE2E(f, comando, contagem.get(idDoTeste(f))));
    for (const erro of errosGlobaisPlaywright(r)) {
      achados.push({
        chave: chave(`e2e-global:${m?.[1]}:${erro.split('\n')[0]}`),
        titulo: `Patrulha: a rodada ${m?.[1]} falhou fora de um teste`,
        oQue: 'O Playwright registrou um erro fora dos testes (setup global ou servidor que não subiu).',
        reproducao: comando,
        erro: limparErro(erro),
        rotulos: [ROTULO, 'testes-CI'],
      });
    }
  }
  return achados;
}

function coletar(dir: string, raiz: string, jobs: ResultadosJobs, runUrl: string): Achado[] {
  const arquivos = existsSync(dir) ? readdirSync(dir).sort() : [];
  const achados = achadosE2E(dir, arquivos);
  const integ = lerJson<Parameters<typeof achadosVitest>[0]>(path.join(dir, 'integracao.json'));
  if (integ) achados.push(...achadosVitest(integ, raiz, 'vitest.integracao.config.mts'));
  const audit = lerJson<Parameters<typeof achadosAudit>[0]>(path.join(dir, 'audit.json'));
  if (audit) achados.push(...achadosAudit(audit));
  const wf = lerJson<Record<string, RunWorkflow[]>>(path.join(dir, 'workflows.json'));
  for (const [nome, runs] of Object.entries(wf ?? {})) {
    const a = achadoWorkflow(nome, runs);
    if (a) achados.push(a);
  }
  achados.push(...achadosJobs(jobs, arquivos, RELATORIOS_EXIGIDOS, runUrl));
  return achados;
}

function cabecalhos(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN ausente');
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

async function github<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`https://api.github.com${url}`, { ...init, headers: cabecalhos() });
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${url}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

async function issuesAbertas(repo: string): Promise<IssueAberta[]> {
  const todas: IssueAberta[] = [];
  for (let pagina = 1; pagina <= 10; pagina++) {
    const lote = await github<(IssueAberta & { pull_request?: unknown })[]>(
      `/repos/${repo}/issues?state=open&labels=${ROTULO}&per_page=100&page=${pagina}`,
    );
    todas.push(...lote.filter((i) => !i.pull_request));
    if (lote.length < 100) break;
  }
  return todas;
}

/** Sem o rótulo no repositório o POST da issue o descartaria em silêncio; cria uma vez. */
async function garantirRotulo(repo: string): Promise<void> {
  const r = await fetch(`https://api.github.com/repos/${repo}/labels/${ROTULO}`, { headers: cabecalhos() });
  if (r.ok) return;
  await github(`/repos/${repo}/labels`, {
    method: 'POST',
    body: JSON.stringify({ name: ROTULO, color: '5319e7', description: 'Achado da patrulha noturna (ADR-123)' }),
  });
}

async function aplicar(repo: string, acoes: Acao[]): Promise<ResultadoIssue[]> {
  if (acoes.some((a) => a.acao === 'criar')) await garantirRotulo(repo);
  const feitos: ResultadoIssue[] = [];
  for (const a of acoes) {
    if (a.acao === 'criar') {
      const nova = await github<{ number: number }>(`/repos/${repo}/issues`, {
        method: 'POST',
        body: JSON.stringify({ title: a.titulo, body: a.corpo, labels: a.rotulos }),
      });
      console.log(`criada #${nova.number}: ${a.titulo}`);
      feitos.push({ chave: a.chave, acao: 'criar', numero: nova.number, titulo: a.titulo });
    } else {
      const corpo = JSON.stringify({ title: a.titulo, body: a.corpo, ...(a.rotulos ? { labels: a.rotulos } : {}) });
      await github(`/repos/${repo}/issues/${a.numero}`, { method: 'PATCH', body: corpo });
      console.log(`atualizada #${a.numero}`);
      feitos.push({ chave: a.chave, acao: 'atualizar', numero: a.numero, titulo: a.titulo });
    }
  }
  return feitos;
}

function gravarResumo(saida: string, achados: Achado[], resultados: ResultadoIssue[], meta: MetaRodada): void {
  const r = montarResumoMaquina(achados, resultados, meta);
  mkdirSync(saida, { recursive: true });
  writeFileSync(path.join(saida, 'resumo.json'), `${JSON.stringify(r, null, 2)}\n`);
  writeFileSync(path.join(saida, 'resumo.md'), formatarResumoMaquinaMd(r));
}

async function comandoRelatorio(args: string[]): Promise<void> {
  const dir = exigir(args, '--dir');
  const repo = exigir(args, '--repo');
  const runUrl = exigir(args, '--run-url');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    console.error('✗ --repo deve ser dono/nome');
    process.exit(2);
  }
  const deveAplicar = args.includes('--aplicar');
  const saida = opcao(args, '--saida');
  const jobs = lerJsonTexto<ResultadosJobs>(process.env.PATRULHA_JOBS) ?? {};
  const achados = coletar(dir, process.cwd(), jobs, runUrl);
  const rodada = { data: new Date().toISOString().slice(0, 10), runUrl };
  const abertas = process.env.GITHUB_TOKEN ? await issuesAbertas(repo) : [];
  const acoes = planejar(achados, abertas, rodada);
  const resumo = formatarResumo(achados, acoes, deveAplicar);
  console.log(resumo);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumo);
  const meta: MetaRodada = {
    data: rodada.data,
    geradoEm: new Date().toISOString(),
    sha: process.env.GITHUB_SHA ?? '',
    ref: process.env.GITHUB_REF ?? '',
    evento: process.env.GITHUB_EVENT_NAME ?? '',
    runUrl,
    aplicado: false,
    jobs,
  };
  // Grava o plano antes de tocar em issue: se o GitHub falhar no meio, a rotina ainda tem a rodada (sem número).
  if (saida) gravarResumo(saida, achados, resultadosDoPlano(acoes), meta);
  if (deveAplicar) {
    const feitos = await aplicar(repo, acoes);
    if (saida) gravarResumo(saida, achados, feitos, { ...meta, aplicado: true });
  } else for (const a of acoes) console.log(`[ensaio] ${a.acao === 'criar' ? `criaria: ${a.titulo}` : `atualizaria #${a.numero}`}`);
  // A noite fica vermelha no Actions quando acha algo; o ensaio do PR só prova que a patrulha roda.
  if (achados.length > 0 && deveAplicar) process.exitCode = 1;
}

function lerJsonTexto<T>(texto: string | undefined): T | null {
  try {
    return texto ? (JSON.parse(texto) as T) : null;
  } catch {
    return null;
  }
}

const [comando, ...resto] = process.argv.slice(2);
if (comando === 'falhas') comandoFalhas(resto);
else if (comando === 'relatorio')
  comandoRelatorio(resto).catch((e: unknown) => {
    console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  });
else {
  console.error('uso: run.ts falhas --relatorio <json> [--pasta e2e] | relatorio --dir <d> --repo <o/n> --run-url <u> [--saida <dir>] [--aplicar]');
  process.exit(2);
}
