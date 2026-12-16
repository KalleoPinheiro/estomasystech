/**
 * Publica a evidência onde o PR mostra: commit na branch órfã `evidencias` (só prints, vídeo, gif,
 * logs e resumo; nunca código) e o resumo no corpo do PR, entre as marcas `verify:inicio`/`verify:fim`.
 * As URLs apontam para o SHA do commit, então a imagem do PR não muda se a branch andar.
 *
 * O repositório é público: a branch `evidencias` também é. Por isso a evidência só pode ter dado
 * sintético, e o `run.ts` só gera evidência contra o banco em memória que ele mesmo cria.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { corpoComEvidencia, type Endereco } from './lib';

export const BRANCH_DE_EVIDENCIA = 'evidencias';

const LEIA_ME = `# Evidências da skill verify

Branch órfã, sem código: cada pasta \`pr-<N>/\` guarda os prints (360 e 1280 px), o vídeo e a saída
dos testes que a skill \`verify\` (\`.claude/skills/verify/SKILL.md\`) gerou para aquele PR.
Tudo aqui vem de um banco em memória com dados sintéticos; nenhum dado real de paciente.
`;

/** Extensões que sobem: o \`.webm\` fica de fora quando já existe o \`.mp4\` do mesmo vídeo. */
const SOBE = /\.(png|gif|mp4|md|json|log|webm)$/;

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** `owner/repo` a partir do remote `origin` (https ou ssh). */
export function repositorio(raiz: string): string {
  const url = git(raiz, ['remote', 'get-url', 'origin']);
  const achado = url.match(/github\.com[/:]([^/]+\/[^/.]+?)(\.git)?$/);
  if (!achado) throw new Error(`não reconheci o remote origin como GitHub: ${url}`);
  return achado[1];
}

function prepararArvore(raiz: string): string {
  const arvore = mkdtempSync(path.join(os.tmpdir(), 'verify-evidencias-'));
  const remota = spawnOk(raiz, ['ls-remote', '--exit-code', '--heads', 'origin', BRANCH_DE_EVIDENCIA]);
  if (remota) {
    git(raiz, ['fetch', '--depth=1', 'origin', BRANCH_DE_EVIDENCIA]);
    git(raiz, ['worktree', 'add', '--detach', arvore, 'FETCH_HEAD']);
  } else {
    git(raiz, ['worktree', 'add', '--detach', arvore, 'HEAD']);
    git(arvore, ['switch', '--orphan', `verify-evidencias-${process.pid}`]);
    writeFileSync(path.join(arvore, 'README.md'), LEIA_ME);
  }
  return arvore;
}

function spawnOk(cwd: string, args: string[]): boolean {
  try {
    git(cwd, args);
    return true;
  } catch {
    return false;
  }
}

function copiarEvidencia(origem: string, destino: string): void {
  cpSync(origem, destino, {
    recursive: true,
    filter: (arquivo) => {
      if (statSync(arquivo).isDirectory()) return true;
      if (!SOBE.test(arquivo)) return false;
      return !(arquivo.endsWith('.webm') && existsSync(arquivo.replace(/\.webm$/, '.mp4')));
    },
  });
}

export interface Publicacao {
  sha: string;
  pasta: string;
  endereco: Endereco;
}

/** Sobe a pasta de evidência para `evidencias:pr-<N>/<nome>/` e devolve como endereçar cada arquivo. */
export function publicarEvidencia(raiz: string, saida: string, pr: number, nome: string): Publicacao {
  const repo = repositorio(raiz);
  const arvore = prepararArvore(raiz);
  try {
    const pasta = `pr-${pr}/${nome}`;
    rmSync(path.join(arvore, pasta), { recursive: true, force: true });
    copiarEvidencia(saida, path.join(arvore, pasta));
    git(arvore, ['add', '--all']);
    git(arvore, ['commit', '--quiet', '-m', `evidencia: PR #${pr} (${nome})`]);
    git(arvore, ['push', '--quiet', 'origin', `HEAD:refs/heads/${BRANCH_DE_EVIDENCIA}`]);
    const sha = git(arvore, ['rev-parse', 'HEAD']);
    const endereco: Endereco = (relativo) => {
      const caminho = `${pasta}/${relativo}`.split('/').map(encodeURIComponent).join('/');
      return relativo.endsWith('.mp4') || relativo.endsWith('.log') || relativo.endsWith('.webm')
        ? `https://github.com/${repo}/blob/${sha}/${caminho}`
        : `https://raw.githubusercontent.com/${repo}/${sha}/${caminho}`;
    };
    return { sha, pasta, endereco };
  } finally {
    git(raiz, ['worktree', 'remove', '--force', arvore]);
    if (existsSync(arvore)) rmSync(arvore, { recursive: true, force: true });
  }
}

/** Troca o bloco da evidência no corpo do PR pelo `gh api` (o mesmo token do `gh` da sessão). */
export function atualizarCorpoDoPr(raiz: string, pr: number, bloco: string): void {
  const repo = repositorio(raiz);
  const corpo = execFileSync('gh', ['api', `repos/${repo}/pulls/${pr}`, '--jq', '.body // ""'], { encoding: 'utf8' });
  const novo = corpoComEvidencia(corpo.replace(/\n$/, ''), bloco);
  execFileSync('gh', ['api', '-X', 'PATCH', `repos/${repo}/pulls/${pr}`, '-f', `body=${novo}`], { stdio: 'ignore' });
}
