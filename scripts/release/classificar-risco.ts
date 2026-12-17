/**
 * `npm run check:risco [-- --base <ref>] [--head <ref>] [--json] [--saida-github] [--migracao <arquivo.json>]`
 *
 * Classe de risco da PR (0 a 3) pelo diff base...head (ADR-097). Sai com 0 sempre que consegue classificar:
 * a classe é informação para o deploy e para a aprovação, não reprova a PR. Sai com 1 só se não conseguir ler
 * o diff. Regras em `classificar-risco-lib.ts`; formato e uso em `docs/engineering/classe-de-risco.md`.
 *
 * Sem `--head`, a ponta é `HEAD` e o conteúdo atual sai da árvore de trabalho (uso local, inclusive o que ainda
 * não foi commitado). Com `--head`, o conteúdo sai de `git cat-file` nesse commit: o workflow faz checkout da
 * base e passa o SHA da PR, então uma PR não rebaixa o próprio risco trocando este script.
 *
 * - `--json`: relatório `classificar-risco/v1`.
 * - `--saida-github`: linhas `classe=N` e `aprovacao_humana=true|false` (formato de `$GITHUB_OUTPUT`).
 * - `--migracao`: usa um `check-migracao/v1` já gerado em vez de rodar o `check:migracao`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { detectBase } from '../gate/base';
import {
  ARQUIVO_RECIFRA,
  ARQUIVO_SCHEMA,
  ARQUIVOS_COM_EXCECAO,
  DIR_PERSISTENCIA,
  ehFonteDePersistencia,
} from './conteudo-sensivel-lib';
import {
  classificarRisco,
  flagsDesconhecidas,
  riscoDiffVazioComHead,
  formatarRisco,
  lerRelatorioMigracao,
  type ManifestoLock,
  type ManifestoPacotes,
  pacotesAlterados,
  pacotesAlteradosLock,
  scriptsAlterados,
  saidaGithub,
} from './classificar-risco-lib';
import { arquivosDeNul } from './diff-nul';

const AMBIENTE_OFFLINE = { ...process.env, npm_config_offline: 'true' };

function git(args: readonly string[]): { ok: boolean; out: string } {
  const r = spawnSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: AMBIENTE_OFFLINE,
  });
  return { ok: r.status === 0, out: r.stdout ?? '' };
}

const DESCONHECIDAS = flagsDesconhecidas(process.argv.slice(2), ['--base', '--head', '--json', '--saida-github', '--migracao']);
if (DESCONHECIDAS.length > 0) {
  console.error(`✗ opção desconhecida: ${DESCONHECIDAS.join(', ')}`);
  process.exit(1);
}

const flag = (nome: string): boolean => process.argv.includes(nome);

function opcao(nome: string): string | undefined {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const DIFF = [
  '-c',
  'core.quotePath=false',
  'diff',
  '--name-only',
  '-z',
  '--no-renames',
  '--no-ext-diff',
  '--no-textconv',
] as const;

function blob(rev: string, caminho: string): string | null {
  const r = git(['cat-file', 'blob', `${rev}:${caminho}`]);
  return r.ok ? r.out : null;
}

function lerDisco(caminho: string): string | null {
  try {
    return readFileSync(caminho, 'utf8');
  } catch {
    return null;
  }
}

function exigir(texto: string | null, caminho: string, rev: string | undefined): string {
  if (texto !== null) return texto;
  console.error(`✗ não li ${caminho}${rev ? ` em ${rev}` : ''}`);
  process.exit(1);
}

/** JSON do `check:migracao`: do arquivo passado ou rodando o lint. Qualquer falha vira `null` (classe 3). */
function relatorioMigracao(base: string, head: string | undefined): ReturnType<typeof lerRelatorioMigracao> {
  try {
    const arquivo = opcao('--migracao');
    if (arquivo) return lerRelatorioMigracao(JSON.parse(readFileSync(arquivo, 'utf8')));
    const args = ['scripts/release/check-migracao.ts', '--json', '--base', base];
    if (head) args.push('--head', head);
    const r = spawnSync(path.join('node_modules', '.bin', 'tsx'), args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: AMBIENTE_OFFLINE,
    });
    return lerRelatorioMigracao(JSON.parse(r.stdout));
  } catch {
    return null;
  }
}

const base = opcao('--base') ?? detectBase(process.env.GATE_BASE || undefined);
const head = opcao('--head');
const diff = git([...DIFF, `${base}...${head ?? 'HEAD'}`]);
if (!diff.ok) {
  console.error(`✗ git diff contra ${base} falhou; rode \`git fetch origin\` ou passe --base <ref>`);
  process.exit(1);
}
const arquivos = arquivosDeNul(diff.out);

function atual(caminho: string): string {
  return exigir(head ? blob(head, caminho) : lerDisco(caminho), caminho, head);
}

const manifestoBase = git(['cat-file', 'blob', `${base}:package.json`]);
const pacotes = arquivos.includes('package.json')
  ? pacotesAlterados(
      manifestoBase.ok ? (JSON.parse(manifestoBase.out) as ManifestoPacotes) : null,
      JSON.parse(atual('package.json')) as ManifestoPacotes,
    )
  : [];

const manifestoAtual = arquivos.includes('package.json') ? (JSON.parse(atual('package.json')) as ManifestoPacotes) : null;
const scripts = manifestoAtual
  ? scriptsAlterados(manifestoBase.ok ? (JSON.parse(manifestoBase.out) as ManifestoPacotes) : null, manifestoAtual)
  : [];

const lockBase = git(['cat-file', 'blob', `${base}:package-lock.json`]);
const pacotesLock = arquivos.includes('package-lock.json')
  ? pacotesAlteradosLock(
      lockBase.ok ? (JSON.parse(lockBase.out) as ManifestoLock) : null,
      JSON.parse(atual('package-lock.json')) as ManifestoLock,
    )
  : [];

/** Par base (merge-base, o mesmo ponto do diff) e HEAD dos caminhos com exceção por conteúdo (ADR-121). */
const mergeBase = git(['merge-base', base, head ?? 'HEAD']);
const par = (arquivo: string) => ({
  arquivo,
  base: mergeBase.ok ? blob(mergeBase.out.trim(), arquivo) : null,
  head: head ? blob(head, arquivo) : lerDisco(arquivo),
});
const conteudos = ARQUIVOS_COM_EXCECAO.filter((c) => arquivos.includes(c)).map(par);
// A lista de recifragem só desce de classe com as tabelas resolvidas no schema do head.
if (arquivos.includes(ARQUIVO_RECIFRA)) {
  conteudos.push(par(ARQUIVO_SCHEMA));
  // Prova de que cada coluna nova já é lida decifrada: o HEAD dos arquivos de persistência (decisão do PR 1126).
  const lista = head
    ? git(['ls-tree', '-r', '--name-only', '-z', head, '--', DIR_PERSISTENCIA])
    : git(['ls-files', '-z', '--', DIR_PERSISTENCIA]);
  if (lista.ok) {
    for (const arquivo of lista.out.split('\0').filter(ehFonteDePersistencia)) {
      conteudos.push({ arquivo, base: null, head: head ? blob(head, arquivo) : lerDisco(arquivo) });
    }
  }
}

const resultado =
  head && arquivos.length === 0
    ? riscoDiffVazioComHead()
    : classificarRisco({
  arquivos,
  migracao: arquivos.some((a) => a.startsWith('drizzle/')) ? relatorioMigracao(base, head) : null,
  pacotesAlterados: [...new Set([...pacotes, ...pacotesLock])],
  scriptsAlterados: scripts,
  conteudos,
});

console.log(flag('--saida-github') ? saidaGithub(resultado) : flag('--json') ? JSON.stringify(resultado, null, 2) : formatarRisco(resultado));
