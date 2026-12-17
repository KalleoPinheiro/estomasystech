/**
 * Regras puras do `npm run check:risco`: classe de risco da PR (0 a 3), calculada só pelo diff (ADR-097).
 *
 * Por quê: a aprovação humana fica reservada ao risco que não se desfaz por rollback (dado de saúde sob LGPD,
 * escopo de empresa, auth, cifra, migração não aditiva, os próprios portões). O resto segue sem pedir ok. A
 * classe NÃO vem de julgamento de LLM: vem de caminhos e da saída do `check:migracao`. Tudo aqui é
 * determinístico, sem git, sem disco e sem rede; a casca está em `classificar-risco.ts`.
 *
 * Falha fechada: relatório de migração ausente, de outro schema ou com erro vira classe 3.
 */
import { SCHEMA_SAIDA as SCHEMA_MIGRACAO } from './check-migracao-lib';
import { excecaoPorConteudo, type ParConteudo } from './conteudo-sensivel-lib';

export const SCHEMA_RISCO = 'classificar-risco/v1';

export type Classe = 0 | 1 | 2 | 3;

export interface Motivo {
  classe: Classe;
  /** Identificador estável da regra (`caminho-sensivel`, `migracao-nao-aditiva`, `docs-ou-teste`...). */
  regra: string;
  arquivo?: string;
  detalhe: string;
}

export interface ResultadoRisco {
  schema: typeof SCHEMA_RISCO;
  classe: Classe;
  /** `true` só na classe 3: o dono aprova (no PR ou, com `revisaoNaRelease`, no disparo da release). */
  aprovacaoHumana: boolean;
  /**
   * `true` na classe 3 só de produto (cifra, auth, escopo, auditoria, migração não aditiva) com todo o diff em
   * código, migração, teste ou documentação: o Portão de risco não pede o clique no PR e o dono revisa no disparo do Release deploy, que
   * só publica com a aprovação dele no Environment `producao` (ADR-122). Ausente ou `false`: clique no PR.
   */
  revisaoNaRelease?: boolean;
  /** Motivos da classe final (o que explica o número), em ordem de arquivo. */
  motivos: Motivo[];
}

/** O que o classificador lê do relatório `check-migracao/v1` (o resto do JSON não importa para a classe). */
export interface RelatorioMigracao {
  ok: boolean;
  classificacao: 'nenhuma' | 'aditiva' | 'nao_aditiva';
}

export interface EntradaRisco {
  /** Caminhos tocados no diff (`git diff --name-only -z --no-renames base...head`). */
  arquivos: readonly string[];
  /** Saída do `check:migracao --json`; `null` quando não rodou ou não foi legível. */
  migracao: RelatorioMigracao | null;
  /** Nomes de pacotes de `package.json` cuja versão ou presença mudou no diff. */
  pacotesAlterados: readonly string[];
  /** Nomes de `package.json > scripts` que mudaram, entraram ou saíram (comandos de portão são classe 3). */
  scriptsAlterados: readonly string[];
  /**
   * Conteúdo da base e do HEAD dos caminhos com exceção por conteúdo (ADR-121). Sem o par, o caminho
   * segue classe 3 (falha fechada).
   */
  conteudos?: readonly ParConteudo[];
}

/* ---------- 1. Caminhos sensíveis (classe 3) ---------- */

interface RegraCaminho {
  regra: string;
  padrao: RegExp;
  detalhe: string;
}

/**
 * Fonte única dos caminhos que exigem aprovação humana. O primeiro que casar nomeia o motivo (o mais específico
 * vem antes: `tenant-scope.ts` em `src/lib/auth/` é escopo de empresa, não só auth). Mudar esta lista muda o portão, por isso `scripts/release/` está sob CODEOWNERS.
 */
export const CAMINHOS_SENSIVEIS: readonly RegraCaminho[] = [
  {
    regra: 'escopo-de-empresa',
    padrao: /(^|\/)tenant-scope[^/]*\.ts$|^src\/lib\/auth\/[^/]*-scope\.ts$/,
    detalhe: 'escopo de empresa (multi-tenancy, ADR-001)',
  },
  {
    regra: 'escopo-de-empresa',
    padrao: /^tests\/lib\/tenant-scope\.test\.ts$/,
    detalhe: 'allowlist do `systemScope()`',
  },
  {
    regra: 'cifra',
    padrao: /(^|\/)(data-cipher|crypto|blind-index|reencrypt-clinical-data)[^/]*\.ts$/,
    detalhe: 'cifra de dado de saúde ou índice cego',
  },
  {
    regra: 'auditoria',
    padrao: /^src\/(domain|application)\/audit\/|^src\/infrastructure\/.*audit[^/]*\.ts$/,
    detalhe: 'trilha de auditoria',
  },
  { regra: 'auth', padrao: /^src\/(domain\/auth|lib\/auth)\//, detalhe: 'autenticação, sessão ou papéis' },
  { regra: 'auth', padrao: /^src\/proxy\.ts$/, detalhe: 'camada 1 de autorização' },
  {
    regra: 'dados-de-producao',
    padrao: /^scripts\/(backup|restore)[^/]*\.sh$/,
    detalhe: 'backup e restauração de dados de produção',
  },
  { regra: 'imagem-e-deploy', padrao: /^(Dockerfile|deploy\/)/, detalhe: 'imagem e arquivos de deploy' },
  { regra: 'workflow', padrao: /^\.github\/(workflows\/|CODEOWNERS$)/, detalhe: 'workflow do Actions ou CODEOWNERS' },
  {
    regra: 'portao',
    padrao:
      /^(scripts\/(gate|gate-cloud|release)(\/|\.sh$)|scripts\/(check-[^/]+|docker-smoke\.sh)$|\.gate\/|\.husky\/|\.claude\/hooks\/|\.claude\/settings\.json$)/,
    detalhe: 'script ou hook que é o próprio portão',
  },
  {
    regra: 'portao',
    padrao:
      /^(vitest(\.[a-z]+)?\.config\.mts|stryker\.config\.json|playwright(\.[a-z]+)?\.config\.ts)$|(^|\/)\.?biome\.jsonc?$/,
    detalhe: 'configuração de teste, cobertura, mutação ou lint (limiares; biome aninhado também, ADR-121)',
  },
];

/** Pacotes de runtime que tocam auth, cifra, banco, rede ou armazenamento de dado de saúde. */
export const PACOTES_SENSIVEIS: readonly string[] = [
  'next',
  'drizzle-orm',
  'drizzle-kit',
  'pg',
  '@aws-sdk/client-s3',
  'googleapis',
  'sharp',
];
const PADRAO_PACOTE_SENSIVEL = /(argon|bcrypt|jose|jsonwebtoken|crypto|oauth|passport|auth|helmet)/i;

export const pacoteSensivel = (nome: string): boolean =>
  PACOTES_SENSIVEIS.includes(nome) || PADRAO_PACOTE_SENSIVEL.test(nome);

/** Comandos de `package.json > scripts` que são o próprio portão: o CI, o `pre-push` e o gate local os executam. */
export const SCRIPT_DE_PORTAO = /^(check|test|gate|lint|typecheck|build)(:|$)/;

export const scriptDePortao = (nome: string): boolean => SCRIPT_DE_PORTAO.test(nome);

/** Nomes de scripts de `package.json` que mudaram, entraram ou saíram entre dois manifestos. */
export function scriptsAlterados(antes: ManifestoPacotes | null, depois: ManifestoPacotes): string[] {
  const a = antes?.scripts ?? {};
  const d = depois.scripts ?? {};
  return [...new Set([...Object.keys(a), ...Object.keys(d)])].filter((nome) => a[nome] !== d[nome]).sort();
}

export interface ManifestoPacotes {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

/** Nomes cuja versão mudou, entrou ou saiu entre dois `package.json` (campo `version` do app não conta). */
export function pacotesAlterados(antes: ManifestoPacotes | null, depois: ManifestoPacotes): string[] {
  const secoes = ['dependencies', 'devDependencies', 'optionalDependencies'] as const;
  const alterados = new Set<string>();
  for (const secao of secoes) {
    const a = antes?.[secao] ?? {};
    const d = depois[secao] ?? {};
    for (const nome of new Set([...Object.keys(a), ...Object.keys(d)])) {
      if (a[nome] !== d[nome]) alterados.add(nome);
    }
  }
  return [...alterados].sort();
}

export interface ManifestoLock {
  packages?: Record<string, { version?: string; dev?: boolean } | undefined>;
}

/**
 * Pacotes de **runtime** (fora `dev: true`) cuja versão mudou, entrou ou saiu no `package-lock.json`.
 * Pega a dependência transitiva sensível que o `package.json` não mostra.
 */
export function pacotesAlteradosLock(antes: ManifestoLock | null, depois: ManifestoLock): string[] {
  const a = antes?.packages ?? {};
  const d = depois.packages ?? {};
  const alterados = new Set<string>();
  for (const chave of new Set([...Object.keys(a), ...Object.keys(d)])) {
    const nome = chave.replace(/^.*node_modules\//, '');
    const emDev = (d[chave] ?? a[chave])?.dev === true;
    if (nome !== '' && !emDev && a[chave]?.version !== d[chave]?.version) alterados.add(nome);
  }
  return [...alterados].sort();
}

/* ---------- 2. Documentação e teste (classe 0) ---------- */

/** `.md` que é documentação (não código, pipeline nem configuração de agente), como em `isDocsOnly` (ADR-053). */
const MD_FORA_DE_CODIGO = /^(?!(src|tests|e2e|drizzle|scripts|deploy|\.github|\.claude|\.gate|\.husky|node_modules)\/).*\.md$/;
const TESTE = /^(tests|e2e)\//;

export function somenteDocsOuTeste(arquivo: string): boolean {
  return TESTE.test(arquivo) || MD_FORA_DE_CODIGO.test(arquivo);
}

/* ---------- 3. Migração (classe 2 ou 3) ---------- */

const MIGRACAO = /^drizzle\//;

/** Lê o JSON do `check:migracao` sem confiar nele: schema errado ou forma inesperada vira `null`. */
export function lerRelatorioMigracao(bruto: unknown): RelatorioMigracao | null {
  if (typeof bruto !== 'object' || bruto === null) return null;
  const r = bruto as Record<string, unknown>;
  const classes = ['nenhuma', 'aditiva', 'nao_aditiva'];
  if (r.schema !== SCHEMA_MIGRACAO || typeof r.ok !== 'boolean') return null;
  if (typeof r.classificacao !== 'string' || !classes.includes(r.classificacao)) return null;
  return { ok: r.ok, classificacao: r.classificacao as RelatorioMigracao['classificacao'] };
}

function motivoMigracao(arquivo: string, migracao: RelatorioMigracao | null): Motivo {
  if (migracao === null) {
    return { classe: 3, regra: 'migracao-sem-relatorio', arquivo, detalhe: 'relatório do check:migracao ausente ou ilegível (falha fechada)' };
  }
  if (!migracao.ok) {
    return { classe: 3, regra: 'migracao-com-erro', arquivo, detalhe: 'check:migracao reportou erro estrutural no journal ou numa migração existente' };
  }
  if (migracao.classificacao === 'nao_aditiva') {
    return { classe: 3, regra: 'migracao-nao-aditiva', arquivo, detalhe: 'migração não aditiva: o código anterior não roda sobre o esquema novo' };
  }
  if (migracao.classificacao === 'aditiva') {
    return { classe: 2, regra: 'migracao-aditiva', arquivo, detalhe: 'migração aditiva (passa no lint)' };
  }
  return { classe: 1, regra: 'codigo', arquivo, detalhe: 'tocou `drizzle/` sem migração nova' };
}

/* ---------- 4. Onde o dono revisa a classe 3 (ADR-122) ---------- */

/**
 * Regras de classe 3 de PRODUTO: o código não muda o controle, e produção só muda no Release deploy, que o dono
 * aprova no Environment `producao` depois de ler o resumo de classe 3 desde a última tag. Qualquer outra regra de
 * classe 3 (workflow, portão, imagem e deploy, backup, dependência sensível, relatório de migração ausente ou com
 * erro, diff vazio) continua pedindo o clique no próprio PR. Lista fechada: regra nova entra como clique por PR
 * até alguém a mover. Dependência sensível fica de fora: muda o `package-lock.json`, que o CI e a release instalam.
 */
export const REGRAS_REVISADAS_NA_RELEASE: readonly string[] = [
  'escopo-de-empresa',
  'cifra',
  'auditoria',
  'auth',
  'migracao-nao-aditiva',
];

/**
 * Onde um arquivo de PR sem clique pode estar: código do produto, migrações, testes, documentação, changeset e
 * spec em Markdown (todo PR que toca `src/` traz um changeset, `check:changeset`). Qualquer
 * outro arquivo no diff (`package.json`, lockfile, `scripts/`, `.claude/`, `.husky/`, configuração na raiz),
 * mesmo de classe 1 ou 2, devolve o clique ao PR: o que roda na instalação ou no portão não entra sem o dono.
 */
export const ARQUIVO_DE_PRODUTO =
  /^(src|drizzle|tests|e2e|docs)\/|^[^/]+\.md$|^\.changeset\/[^/]+\.md$|^\.specs\/.+\.md$/;

/**
 * Arquivos dentro das pastas de produto que são portão: o teste da allowlist do `systemScope()` é o check do CI que
 * barra escopo entre empresas novo. Mexer nele pede o clique no PR, mesmo sendo `tests/`.
 */
export const PORTAO_DENTRO_DO_PRODUTO = /^tests\/lib\/tenant-scope\.test\.ts$/;

/**
 * Classe 3 sem clique no PR: os motivos da classe 3 são só de produto e TODO motivo do diff (de qualquer classe)
 * aponta para um arquivo de produto. Motivo sem arquivo, ou lista vazia, é clique no PR (falha fechada).
 */
export const soRevisaoNaRelease = (explicam: readonly Motivo[], todos: readonly Motivo[] = explicam): boolean =>
  explicam.length > 0 &&
  explicam.every((m) => m.classe === 3 && REGRAS_REVISADAS_NA_RELEASE.includes(m.regra)) &&
  todos.every(
    (m) => m.arquivo !== undefined && ARQUIVO_DE_PRODUTO.test(m.arquivo) && !PORTAO_DENTRO_DO_PRODUTO.test(m.arquivo),
  );

/* ---------- 5. Classificação ---------- */

function motivoDoArquivo(
  arquivo: string,
  migracao: RelatorioMigracao | null,
  conteudos: readonly ParConteudo[] | undefined,
): Motivo {
  const sensivel = CAMINHOS_SENSIVEIS.find((r) => r.padrao.test(arquivo));
  if (sensivel) {
    const excecao = excecaoPorConteudo(arquivo, conteudos);
    if (excecao) return { classe: 1, regra: excecao.regra, arquivo, detalhe: excecao.detalhe };
    return { classe: 3, regra: sensivel.regra, arquivo, detalhe: sensivel.detalhe };
  }
  if (arquivo === 'package-lock.json') {
    return { classe: 2, regra: 'lockfile', arquivo, detalhe: 'lockfile alterado (classe 3 se tocar dependência sensível de runtime)' };
  }
  if (somenteDocsOuTeste(arquivo)) return { classe: 0, regra: 'docs-ou-teste', arquivo, detalhe: 'documentação ou teste' };
  if (MIGRACAO.test(arquivo)) return motivoMigracao(arquivo, migracao);
  return { classe: 1, regra: 'codigo', arquivo, detalhe: 'código sem migração nem caminho sensível' };
}

export function classificarRisco(entrada: EntradaRisco): ResultadoRisco {
  const motivos: Motivo[] = entrada.arquivos.map((a) => motivoDoArquivo(a, entrada.migracao, entrada.conteudos));
  for (const pacote of entrada.pacotesAlterados) {
    if (pacoteSensivel(pacote)) {
      motivos.push({ classe: 3, regra: 'dependencia-sensivel', arquivo: 'package.json', detalhe: `dependência sensível alterada: ${pacote}` });
    }
  }
  for (const script of entrada.scriptsAlterados) {
    if (scriptDePortao(script)) {
      motivos.push({ classe: 3, regra: 'portao', arquivo: 'package.json', detalhe: `comando de portão alterado: ${script}` });
    }
  }
  const classe = motivos.reduce<Classe>((max, m) => (m.classe > max ? m.classe : max), 0);
  const explicam = motivos.filter((m) => m.classe === classe);
  const naRelease = classe === 3 && soRevisaoNaRelease(explicam, motivos);
  return {
    schema: SCHEMA_RISCO,
    classe,
    aprovacaoHumana: classe === 3,
    ...(naRelease ? { revisaoNaRelease: true } : {}),
    motivos: explicam.length > 0 ? explicam : [{ classe: 0, regra: 'diff-vazio', detalhe: 'nenhum arquivo no diff' }],
  };
}

export function formatarRisco(r: ResultadoRisco): string {
  const onde = r.revisaoNaRelease
    ? ' (exige aprovação humana, no disparo da release: sem clique no PR, ADR-122)'
    : r.aprovacaoHumana
      ? ' (exige aprovação humana)'
      : '';
  const linhas = [`Classe de risco: ${r.classe}${onde}`];
  for (const m of r.motivos) linhas.push(`  - [${m.regra}] ${m.arquivo ?? '(diff)'}: ${m.detalhe}`);
  return linhas.join('\n');
}

/** Linhas `chave=valor` no formato de `$GITHUB_OUTPUT`. */
export const saidaGithub = (r: ResultadoRisco): string => `classe=${r.classe}\naprovacao_humana=${r.aprovacaoHumana}`;

/** Com `--head` a PR existe: diff vazio é sinal de erro (base sem `--head`, ref errada), nunca classe 0. Falha fechada. */
export const riscoDiffVazioComHead = (): ResultadoRisco => ({
  schema: SCHEMA_RISCO,
  classe: 3,
  aprovacaoHumana: true,
  motivos: [{ classe: 3, regra: 'diff-vazio-com-head', detalhe: 'diff vazio com --head: base sem suporte à flag ou ref errada' }],
});

/** Opções `--x` de `argv` que o CLI não conhece (o CLI sai 1: flag ignorada em silêncio é falha aberta). */
export const flagsDesconhecidas = (argv: readonly string[], conhecidas: readonly string[]): string[] =>
  argv.filter((a) => a.startsWith('--') && !conhecidas.includes(a));
