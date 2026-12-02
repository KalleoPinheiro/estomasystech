/**
 * Regra 8 sobre as configurações que afrouxam o gate (#732): compara o conteúdo ESTRUTURADO da
 * base com o do HEAD, não linhas de diff. Funções puras: quem lê o git é `check-test-integrity.ts`.
 * Falha fechada: arquivo da base ausente no HEAD (apagado ou renomeado), ilegível ou com limite
 * que deixou de ser literal é `hard`; mudança não proibida em lint/gate pede `GATE-ALTERADO:`.
 */
import type { Finding, Severity } from './test-integrity';

export interface ConfigPair {
  file: string;
  /** Conteúdo na base; `null` se o arquivo não existia (então não há o que proteger). */
  base: string | null;
  /** Conteúdo no HEAD; `null` se o arquivo sumiu (apagado ou renomeado). */
  head: string | null;
}

const TS_CONFIG = /^(vitest(\.[a-z]+)?\.config\.mts|playwright(\.[a-z]+)?\.config\.ts)$/;
const WORKFLOW = /^\.github\/workflows\/(ci|gate-pr)\.yml$/;

/** Arquivos que `check-test-integrity.ts` lê da base e do HEAD. */
export function isGatedConfig(path: string): boolean {
  return (
    TS_CONFIG.test(path) || path === 'stryker.config.json' || path === 'biome.json' || WORKFLOW.test(path)
  );
}

type Push = (rule: string, severity: Severity, line: string, gate?: boolean) => void;

/** JSON com comentários e vírgula sobrando (biome.json é JSONC): tira ambos fora das strings. */
export function parseJsonc(text: string): unknown {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? '';
    const next = text[i + 1];
    if (inString) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && next === '*') {
      i = text.indexOf('*/', i + 2);
      if (i < 0) throw new Error('comentário sem fim');
      i++;
    } else {
      out += c;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

/** BOM no começo do arquivo (editor do Windows) não é erro de sintaxe: tira antes de ler (#832). */
const parseConfig = (text: string): unknown => parseJsonc(text.replace(/^\uFEFF/, ''));

const asNumber = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function strykerFindings(base: unknown, head: unknown, push: Push): void {
  const b = obj(base);
  const h = obj(head);
  const baseBreak = asNumber(obj(b.thresholds).break);
  const headBreak = asNumber(obj(h.thresholds).break);
  if (baseBreak !== undefined) {
    if (headBreak === undefined) push('limiar-de-mutacao-removido', 'hard', 'thresholds.break');
    else if (headBreak < baseBreak) push('limiar-de-mutacao-reduzido', 'hard', `break: ${baseBreak} → ${headBreak}`);
  }
  const baseTimeout = asNumber(b.timeoutMS);
  const headTimeout = asNumber(h.timeoutMS);
  if (headTimeout !== undefined && (baseTimeout === undefined || headTimeout > baseTimeout))
    push('retry-ou-timeout-aumentado', 'hard', `timeoutMS: ${baseTimeout} → ${headTimeout}`);
  const before = strings(b.mutate);
  const after = new Set(strings(h.mutate));
  for (const e of before) if (!e.startsWith('!') && !after.has(e)) push('mutacao-escopo-reduzido', 'hard', e);
  const had = new Set(before);
  for (const e of after) if (e.startsWith('!') && !had.has(e)) push('mutacao-escopo-reduzido', 'hard', e);
  strykerExclusions(b, h, push);
}

/** Entradas de `head` que não estavam em `base`. */
const addedStrings = (base: unknown, head: unknown): string[] => {
  const had = new Set(strings(base));
  return strings(head).filter((e) => !had.has(e));
};

/** `ignorePatterns` e `mutator.excludedMutations` novos tiram código ou mutantes da mutação (#832). */
function strykerExclusions(b: Record<string, unknown>, h: Record<string, unknown>, push: Push): void {
  for (const e of addedStrings(b.ignorePatterns, h.ignorePatterns)) push('mutacao-ignore-adicionado', 'hard', e);
  for (const e of addedStrings(obj(b.mutator).excludedMutations, obj(h.mutator).excludedMutations))
    push('mutacao-mutante-excluido', 'hard', e);
}

const LEVELS = new Set(['error', 'warn', 'off']);
interface LintCounts {
  error: Map<string, number>;
  loose: Map<string, number>;
  on: Map<string, number>;
  off: Map<string, number>;
}
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

/** Conta, por caminho sem índice de array, regras em `error`, frouxas (`warn`/`off`) e `enabled`. */
function lintCounts(node: unknown, path: string, c: LintCounts): LintCounts {
  if (typeof node === 'string' && LEVELS.has(node)) bump(node === 'error' ? c.error : c.loose, path);
  else if (typeof node === 'boolean' && path.endsWith('.enabled')) bump(node ? c.on : c.off, path);
  else if (Array.isArray(node)) {
    if (typeof node[0] === 'string' && LEVELS.has(node[0])) lintCounts(node[0], path, c);
    else for (const n of node) lintCounts(n, `${path}[]`, c);
  } else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) lintCounts(v, `${path}.${k}`, c);
  return c;
}
const emptyCounts = (): LintCounts => ({ error: new Map(), loose: new Map(), on: new Map(), off: new Map() });

/** Valores de interesse por caminho (com índice de array): `pick` devolve `undefined` para seguir descendo. */
function collect<T>(node: unknown, path: string, pick: (k: string, v: unknown) => T | undefined, out: Map<string, T>) {
  if (Array.isArray(node)) node.forEach((n, i) => collect(n, `${path}[${i}]`, pick, out));
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) {
      const hit = pick(k, v);
      if (hit === undefined) collect(v, `${path}.${k}`, pick, out);
      else out.set(`${path}.${k}`, hit);
    }
  return out;
}

/** Limites numéricos da regra 4 do AGENTS.md (cognitiva e linhas por função): subir afrouxa. */
const LIMIT_OPTIONS = new Set(['maxAllowedComplexity', 'maxLines']);
const pickLimit = (k: string, v: unknown) => (LIMIT_OPTIONS.has(k) ? asNumber(v) : undefined);
const pickIncludes = (k: string, v: unknown) => (k === 'includes' && Array.isArray(v) ? strings(v) : undefined);
const pickPreset = (k: string, v: unknown) => (k === 'preset' && typeof v === 'string' ? v : undefined);

const OVERRIDE_PATH = /^\.overrides\[(\d+)\](?:\.|$)/;
const overrideIndex = (path: string): number | null => {
  const m = OVERRIDE_PATH.exec(path);
  return m?.[1] ? Number(m[1]) : null;
};
const overrideAt = (root: unknown, index: number): unknown => {
  const overrides = obj(root).overrides;
  return Array.isArray(overrides) ? overrides[index] : undefined;
};
/** Override de relaxamento (`warn`, `off` ou `enabled: false`, sem nenhuma regra em `error`/`enabled: true`). */
function isRelaxingOverride(node: unknown): boolean {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
  const c = lintCounts(node, '', emptyCounts());
  return (c.loose.size > 0 || c.off.size > 0) && c.error.size === 0 && c.on.size === 0;
}

function biomeOptionFindings(base: unknown, head: unknown, push: Push): void {
  const after = collect(head, '', pickLimit, new Map());
  for (const [path, before] of collect(base, '', pickLimit, new Map())) {
    const now = after.get(path);
    if (now === undefined) {
      const idx = overrideIndex(path);
      if (idx !== null && isRelaxingOverride(overrideAt(base, idx)) && overrideAt(head, idx) === undefined) continue;
      push('limite-de-lint-removido', 'hard', path);
    } else if (now > before) push('limite-de-lint-aumentado', 'hard', `${path}: ${before} → ${now}`);
  }
}

const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((e, i) => e === b[i]);

/** Lista `includes` do HEAD contra a da base: `!` novo, entrada positiva removida ou ordem trocada (a última vence). */
function includesFindings(path: string, old: string[], after: string[], push: Push): void {
  const kept = new Set(after);
  for (const e of after) if (e.startsWith('!') && !old.includes(e)) push('escopo-de-lint-reduzido', 'hard', e);
  for (const e of old) if (!e.startsWith('!') && !kept.has(e)) push('escopo-de-lint-reduzido', 'hard', e);
  const sameSet = old.length === after.length && old.every((e) => kept.has(e));
  if (sameSet && !sameOrder(old, after)) push('escopo-de-lint-reordenado', 'hard', path);
}

/** Override de relaxamento (`warn`/`off`/`enabled: false`): entrada positiva nova ou `!` removido alarga a exceção; remover positiva endurece. */
function relaxingIncludesFindings(path: string, old: string[], after: string[], push: Push): void {
  const had = new Set(old);
  const kept = new Set(after);
  for (const e of after) if (!e.startsWith('!') && !had.has(e)) push('escopo-de-lint-reduzido', 'hard', e);
  for (const e of old) if (e.startsWith('!') && !kept.has(e)) push('escopo-de-lint-reduzido', 'hard', e);
  const sameSet = old.length === after.length && old.every((e) => kept.has(e));
  if (sameSet && !sameOrder(old, after)) push('escopo-de-lint-reordenado', 'hard', path);
}

/** `includes` de override que some passa a valer para todos os arquivos (salvo `files.includes` ou override de relaxamento inteiro removido). */
function biomeIncludesFindings(base: unknown, head: unknown, push: Push): void {
  const before = collect(base, '', pickIncludes, new Map());
  const after = collect(head, '', pickIncludes, new Map());
  for (const [path, list] of after) {
    const idx = overrideIndex(path);
    const oldList = before.get(path);
    if (idx !== null && isRelaxingOverride(overrideAt(base, idx))) {
      if (oldList !== undefined) relaxingIncludesFindings(path, oldList, list, push);
    } else if (idx !== null && isRelaxingOverride(overrideAt(head, idx)) && oldList === undefined) {
      continue;
    } else {
      includesFindings(path, oldList ?? [], list, push);
    }
  }
  for (const path of before.keys()) {
    if (after.has(path) || path === '.files.includes') continue;
    const idx = overrideIndex(path);
    if (idx !== null && isRelaxingOverride(overrideAt(base, idx)) && overrideAt(head, idx) === undefined) continue;
    push('escopo-de-lint-reduzido', 'hard', path);
  }
}

/** `preset: none` desliga o conjunto; outro valor (ou preset que some) muda as regras ativas e pede `GATE-ALTERADO:`. */
function biomePresetFindings(base: unknown, head: unknown, push: Push): void {
  const was = collect(base, '', pickPreset, new Map());
  const now = collect(head, '', pickPreset, new Map());
  for (const [path, value] of now) {
    if (value === 'none' && was.get(path) !== 'none') push('preset-de-lint-desligado', 'hard', path);
    else if (was.has(path) && value !== was.get(path)) push('preset-de-lint-alterado', 'justifiable', path, true);
  }
  for (const [path, value] of was)
    if (!now.has(path) && value !== 'recommended' && value !== 'none')
      push('preset-de-lint-alterado', 'justifiable', path, true);
}

function biomeScopeFindings(base: unknown, head: unknown, push: Push): void {
  biomeIncludesFindings(base, head, push);
  biomePresetFindings(base, head, push);
}

function biomeFindings(base: unknown, head: unknown, push: Push): void {
  biomeOptionFindings(base, head, push);
  biomeScopeFindings(base, head, push);
  const b = lintCounts(base, '', emptyCounts());
  const h = lintCounts(head, '', emptyCounts());
  for (const [path, n] of b.error)
    if ((h.error.get(path) ?? 0) < n) push('regra-de-lint-rebaixada-ou-removida', 'hard', path);
  for (const [path, n] of b.on)
    if ((h.on.get(path) ?? 0) < n) push('regra-de-lint-desligada', 'hard', path);
  for (const [path, n] of h.loose)
    if (n > (b.loose.get(path) ?? 0)) push('regra-de-lint-nao-estrita', 'justifiable', path, true);
  for (const [path, n] of h.off)
    if (n > (b.off.get(path) ?? 0)) push('regra-de-lint-nao-estrita', 'justifiable', path, true);
}

/** Tira comentários (`//` e `/* *\/` em TS, `#` em YAML) fora de string: valor comentado não conta. */
export function stripComments(text: string, style: 'ts' | 'yaml'): string {
  let out = '';
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? '';
    const next = text[i + 1];
    if (quote) {
      out += c;
      if (c === '\\' && style === 'ts') out += text[++i] ?? '';
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'" || (c === '`' && style === 'ts')) {
      quote = c;
      out += c;
    } else if ((style === 'ts' && c === '/' && next === '/') || (style === 'yaml' && c === '#')) {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (style === 'ts' && c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw new Error('comentário sem fim');
      i = end + 1;
      out += ' ';
    } else {
      out += c;
    }
  }
  if (quote && style === 'ts') throw new Error('string sem fim');
  return out;
}

const THRESHOLDS = /\b(lines|functions|branches|statements)\s*:\s*([^,}\n]+)/g;
const LIMITS = /\b(retries|timeout|testTimeout|hookTimeout)\s*:\s*([^,}\n]+)/g;

/** Valores por chave, do maior para o menor; `NaN` marca valor que não é literal numérico. */
function valuesByKey(text: string, re: RegExp): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const m of text.matchAll(re)) {
    const raw = (m[2] ?? '').trim().replaceAll('_', '');
    const list = out.get(m[1] ?? '') ?? [];
    list.push(/^\d+(\.\d+)?$/.test(raw) ? Number(raw) : Number.NaN);
    out.set(m[1] ?? '', list);
  }
  for (const list of out.values()) list.sort((x, y) => y - x);
  return out;
}

function tsFindings(base: string, head: string, push: Push): void {
  const bt = valuesByKey(base, THRESHOLDS);
  const ht = valuesByKey(head, THRESHOLDS);
  for (const [key, before] of bt) {
    const after = ht.get(key) ?? [];
    const baseNums = before.filter((n) => !Number.isNaN(n));
    if (baseNums.length > after.length) push('limiar-de-cobertura-removido', 'hard', key);
    else if (after.some(Number.isNaN)) push('limiar-de-cobertura-nao-literal', 'hard', key);
    else if (baseNums.some((n, i) => (after[i] ?? 0) < n)) push('limiar-de-cobertura-reduzido', 'hard', key);
  }
  const bl = valuesByKey(base, LIMITS);
  for (const [key, after] of valuesByKey(head, LIMITS)) {
    const before = bl.get(key) ?? [];
    const grew = after.length > before.length || after.some((n, i) => Number.isNaN(n) || n > (before[i] ?? 0));
    if (grew && !after.every((n) => n === 0)) push('retry-ou-timeout-aumentado', 'hard', key);
  }
}

const SHARD_LIST = /\bshard\s*:\s*\[([^\]]*)\]/g;
const SHARD_FLAG = /--shard=[^\n]*?\/(\d+)/g;

function workflowFindings(base: string, head: string, push: Push): void {
  const lists = (t: string) =>
    [...t.matchAll(SHARD_LIST)].map((m) => (m[1] ?? '').split(',').filter((x) => x.trim()).length).sort((x, y) => y - x);
  const flags = (t: string) => [...t.matchAll(SHARD_FLAG)].map((m) => Number(m[1])).sort((x, y) => y - x);
  for (const [bs, hs] of [
    [lists(base), lists(head)],
    [flags(base), flags(head)],
  ] as const)
    if (bs.some((n, i) => (hs[i] ?? 0) < n)) push('shard-removido', 'hard', `${bs.join(',')} → ${hs.join(',')}`);
  shardConditionFindings(base, head, push);
}

const JOB_HEADER = /^ {2}(['"]?)([\w-]+)\1:\s*$/;
const JOB_OR_KEY = /^ {0,2}\S/;
const JOB_IF = /^ {4}if:\s*(.*)$/;
const SHARD_MATRIX = /^ {6,}shard\s*:/;
const QUOTED = /('[^']*'|"[^"]*")/;

/** Espaço entre tokens colapsa; o de dentro de literal entre aspas é valor e fica como está. */
const collapseSpaces = (expr: string) =>
  expr
    .split(QUOTED)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/\s+/g, ' ')))
    .join('');

/** Aspas do YAML saem primeiro; as da expressão `${{ 'false' }}` (string, sempre verdadeira) ficam. */
function normalizeCondition(raw: string): string {
  const yaml = raw.trim().replace(/^(['"])(.*)\1$/, '$2');
  return collapseSpaces(yaml.replace(/^\$\{\{\s*|\s*\}\}$/g, '')).trim();
}

/** `if` no nível do job, por job de shard (nome com `shard` ou matriz `shard:`); sem `if` fica vazio. */
function shardConditions(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let job = '';
  let isShard = false;
  let cond = '';
  const close = () => {
    if (job && isShard) out.set(job, cond);
  };
  for (const line of text.split('\n')) {
    const header = JOB_HEADER.exec(line);
    if (header || JOB_OR_KEY.test(line)) {
      close();
      job = header?.[2] ?? '';
      isShard = /shard/.test(job);
      cond = '';
    } else if (job) {
      isShard ||= SHARD_MATRIX.test(line);
      const m = JOB_IF.exec(line);
      if (m) cond = normalizeCondition(m[1] ?? '');
    }
  }
  close();
  return out;
}

/** `if: false` (ou qualquer troca da condição) num job de shard pula a fatia sem diminuir a matriz (#832). */
function shardConditionFindings(base: string, head: string, push: Push): void {
  const after = shardConditions(head);
  for (const [job, before] of shardConditions(base)) {
    const now = after.get(job);
    if (now !== undefined && now !== before)
      push('shard-condicionado', 'hard', `${job}: if ${before || '(nenhum)'} → ${now || '(nenhum)'}`);
  }
}

function compare(pair: ConfigPair, base: string, head: string, push: Push): void {
  const { file } = pair;
  if (file === 'stryker.config.json' || file === 'biome.json') {
    let parsedHead: unknown;
    try {
      parsedHead = parseConfig(head);
    } catch {
      push('config-do-gate-ilegivel', 'hard', file);
      return;
    }
    const parsedBase = parseConfig(base);
    if (file === 'biome.json') biomeFindings(parsedBase, parsedHead, push);
    else strykerFindings(parsedBase, parsedHead, push);
  } else if (WORKFLOW.test(file)) workflowFindings(stripComments(base, 'yaml'), stripComments(head, 'yaml'), push);
  else tsFindings(stripComments(base, 'ts'), stripComments(head, 'ts'), push);
}

/** Julga cada config da base contra o HEAD. Só arquivo que mudou entra na análise. */
export function analyzeConfigs(pairs: ConfigPair[]): Finding[] {
  const out: Finding[] = [];
  for (const pair of pairs) {
    if (pair.base === null || pair.base === pair.head) continue;
    const push: Push = (rule, severity, line, gate) =>
      out.push({ file: pair.file, rule, severity, line, ...(gate ? { kind: 'gate' as const } : {}) });
    if (pair.head === null) push('config-do-gate-removida', 'hard', pair.file);
    else
      try {
        compare(pair, pair.base, pair.head, push);
      } catch {
        push('config-do-gate-ilegivel', 'hard', pair.file);
      }
  }
  return out;
}
