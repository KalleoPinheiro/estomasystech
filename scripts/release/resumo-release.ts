/**
 * `npx tsx scripts/release/resumo-release.ts --desde <ref> --ate <ref> --repo <dono/nome>`
 *
 * Resumo de classe 3 da release (ADR-122): classifica cada commit da main entre `--desde` (a última publicação aprovada) e
 * `--ate` (o SHA a publicar), pelo primeiro pai, com o `check:risco` deste checkout, e imprime em Markdown o que
 * o dono ainda não aprovou. O Release deploy grava isto no resumo do run antes do clique no Environment `producao`.
 *
 * Sai 1 só se não conseguir listar os commits (sem o resumo, o dono não sabe o que aprova). Commit que o
 * classificador não leu entra na lista para revisar. Regras em `resumo-release-lib.ts`.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { flagsDesconhecidas } from './classificar-risco-lib';
import { type CommitClassificado, formatarResumo, lerRisco, montarResumo } from './resumo-release-lib';

const AMBIENTE_OFFLINE = { ...process.env, npm_config_offline: 'true' };

function rodar(cmd: string, args: readonly string[]): { ok: boolean; out: string } {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: AMBIENTE_OFFLINE });
  return { ok: r.status === 0, out: r.stdout ?? '' };
}

const desconhecidas = flagsDesconhecidas(process.argv.slice(2), ['--desde', '--ate', '--repo']);
if (desconhecidas.length > 0) {
  console.error(`✗ opção desconhecida: ${desconhecidas.join(', ')}`);
  process.exit(1);
}

function opcao(nome: string): string {
  const i = process.argv.indexOf(nome);
  const valor = i >= 0 ? process.argv[i + 1] : undefined;
  if (!valor || valor.startsWith('--')) {
    console.error(`✗ falta ${nome}`);
    process.exit(1);
  }
  return valor;
}

const desde = opcao('--desde');
const ate = opcao('--ate');
const repo = opcao('--repo');
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
  console.error('✗ --repo deve ser dono/nome');
  process.exit(1);
}

const ateSha = rodar('git', ['rev-parse', '--verify', '--quiet', `${ate}^{commit}`]);
const lista = rodar('git', ['rev-list', '--first-parent', '--reverse', `${desde}..${ate}`]);
if (!ateSha.ok) {
  console.error(`✗ ${ate} não é um commit`);
  process.exit(1);
}
if (!lista.ok) {
  console.error(`✗ não listei os commits de ${desde} até ${ate}`);
  process.exit(1);
}

const tsx = path.join('node_modules', '.bin', 'tsx');
const commits: CommitClassificado[] = lista.out
  .split('\n')
  .filter((sha) => /^[0-9a-f]{40}$/.test(sha))
  .map((sha) => {
    const assunto = rodar('git', ['log', '-1', '--format=%s', sha]).out.trim();
    const pai = rodar('git', ['rev-parse', '--verify', '--quiet', `${sha}^1`]);
    if (!pai.ok) return { sha, assunto, risco: null, arquivos: null };
    const r = rodar(tsx, ['scripts/release/classificar-risco.ts', '--json', '--base', pai.out.trim(), '--head', sha]);
    let risco = null;
    try {
      risco = r.ok ? lerRisco(JSON.parse(r.out)) : null;
    } catch {
      risco = null;
    }
    // Sem renomeação: origem e destino entram, para o resumo contar e o juiz mudado ser visto pelos dois lados.
    const diff = rodar('git', ['diff', '--name-only', '--no-renames', '-z', pai.out.trim(), sha]);
    const arquivos = diff.ok ? diff.out.split('\0').filter((a) => a.length > 0) : null;
    // Sem a lista de arquivos não dá para saber se o commit mudou o juiz: ele e os seguintes entram como não classificados.
    return { sha, assunto, risco: arquivos === null ? null : risco, arquivos };
  });

console.log(formatarResumo(montarResumo(desde, ateSha.out.trim(), commits), repo));
