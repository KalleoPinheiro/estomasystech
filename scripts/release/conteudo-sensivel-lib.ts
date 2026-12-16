/**
 * Exceções por CONTEÚDO a dois caminhos sensíveis (ADR-121). O caminho continua classe 3; a PR desce para
 * classe 1 só quando o conteúdo da base e do HEAD prova uma mudança de forma estreita e segura:
 *
 * - `reencrypt-clinical-data.ts`: só linhas novas no import de `./schema` e na lista `CIPHERED_TABLES`,
 *   cada uma numa lista fechada de formas, sem tabela de identidade, auth ou auditoria. Mudar ou apagar
 *   qualquer linha (inclusive a lógica da recifragem) continua classe 3.
 * - `biome.json`: só arquivos positivos tirados do `includes` de overrides de relaxamento (`warn`/`off`).
 *   O arquivo volta para a regra padrão, mais estrita. Qualquer outra mudança continua classe 3.
 *
 * Por quê: em um mês, 12 das 43 PRs de classe 3 foram só isso (lista de cifra acrescida ou lint endurecido).
 * Falha fechada: conteúdo ausente, ilegível ou fora da forma exata não desce de classe. Funções puras.
 */
import { parseJsonc } from '../gate/gate-config';

export interface ParConteudo {
  arquivo: string;
  /** Conteúdo na base; `null` se não existia. */
  base: string | null;
  /** Conteúdo no HEAD; `null` se sumiu. */
  head: string | null;
}

export const ARQUIVO_RECIFRA = 'src/infrastructure/persistence/drizzle/reencrypt-clinical-data.ts';
export const ARQUIVO_BIOME = 'biome.json';
/** Onde as tabelas da lista são declaradas; a casca lê o HEAD dele junto com a recifragem. */
export const ARQUIVO_SCHEMA = 'src/infrastructure/persistence/drizzle/schema.ts';
/** Caminhos cujo conteúdo a casca lê da base e do HEAD para as exceções. */
export const ARQUIVOS_COM_EXCECAO: readonly string[] = [ARQUIVO_RECIFRA, ARQUIVO_BIOME];

/* ---------- Lista de cifra só acrescida ---------- */

const ABRE_IMPORT = 'import {';
const FECHA_IMPORT = "} from './schema';";
const ABRE_LISTA = 'export const CIPHERED_TABLES: readonly CipheredTable[] = [';
const FECHA_LISTA = '];';

/** Identificador do import: uma linha, um nome. */
const LINHA_IMPORT = /^ {2}[A-Za-z_]\w*,$/;
const IDENT = '[A-Za-z_]\\w*';
const COLUNA = `${IDENT}\\.${IDENT}`;
const PAR_COLUNA = `${IDENT}: ${COLUNA}`;
/** Formas aceitas para uma linha nova dentro de `CIPHERED_TABLES`. */
const LINHAS_DA_LISTA: readonly RegExp[] = [
  /^$/,
  /^ +\{$/,
  /^ +\},$/,
  /^ +columns: \{$/,
  /^ +name: '[a-z][a-z0-9_]*',$/,
  new RegExp(`^ +table: ${IDENT},$`),
  new RegExp(`^ +key: ${COLUNA},$`),
  new RegExp(`^ +${PAR_COLUNA},$`),
  new RegExp(`^ +columns: \\{ ${PAR_COLUNA}(?:, ${PAR_COLUNA})* \\},$`),
  /^ +\/\/ .*$/,
];
/**
 * Caractere de controle, fim de linha que o `split('\n')` não vê (`\r`, U+2028, U+2029) ou formatação invisível:
 * num comentário `//`, o TypeScript terminaria a linha ali e o resto viraria código.
 */
const CARACTERE_PERIGOSO = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/;
/** Nomes de identidade, auth, auditoria e infraestrutura: recifrar esses quebra login ou trilha (ADR-121). */
const IDENT_PROIBIDO = /(user|account|auth|token|mfa|session|password|secret|audit|consent|ratelimit|rate_limit|jobrun|job_run|release|clinics\b)/i;

/** Linhas de `[ini, fim]` (inclusive), a primeira casando `abre` e a primeira `fecha` depois dela. */
function regiao(linhas: readonly string[], abre: (l: string) => boolean, fecha: string): [number, number] | null {
  const ini = linhas.findIndex(abre);
  if (ini < 0) return null;
  const fim = linhas.indexOf(fecha, ini + 1);
  return fim < 0 ? null : [ini, fim];
}

/** Bloco `import {` … `} from './schema';`: a linha `import {` mais próxima antes do fechamento. */
function regiaoImport(linhas: readonly string[]): [number, number] | null {
  const fim = linhas.indexOf(FECHA_IMPORT);
  if (fim < 0) return null;
  const ini = linhas.lastIndexOf(ABRE_IMPORT, fim);
  return ini < 0 ? null : [ini, fim];
}

/**
 * Linhas do HEAD que não casam com a base, quando a base é subsequência do HEAD (só inserção).
 * `null` se alguma linha da base mudou ou sumiu. A escolha gulosa é uma decomposição válida: se ela
 * só tem linhas aceitas, o HEAD é a base mais inserções aceitas.
 */
export function linhasInseridas(base: readonly string[], head: readonly string[]): string[] | null {
  const novas: string[] = [];
  let j = 0;
  for (const linha of head) {
    if (j < base.length && linha === base[j]) j++;
    else novas.push(linha);
  }
  return j === base.length ? novas : null;
}

const fatia = (linhas: readonly string[], [ini, fim]: [number, number]) => linhas.slice(ini, fim + 1);
const fora = (linhas: readonly string[], a: [number, number], b: [number, number]) => [
  ...linhas.slice(0, a[0]),
  '\u0000',
  ...linhas.slice(a[1] + 1, b[0]),
  '\u0000',
  ...linhas.slice(b[1] + 1),
];

/** Comentário não referencia nada; as outras formas não podem citar tabela de identidade, auth ou auditoria. */
const linhaDaListaAceita = (l: string): boolean =>
  !CARACTERE_PERIGOSO.test(l) &&
  LINHAS_DA_LISTA.some((r) => r.test(l)) &&
  (/^ +\/\/ /.test(l) || !IDENT_PROIBIDO.test(l));

const linhaDeImportAceita = (l: string): boolean =>
  !CARACTERE_PERIGOSO.test(l) && LINHA_IMPORT.test(l) && !IDENT_PROIBIDO.test(l);

/** Tabelas citadas pelas linhas novas: o nome do import, o `table:` e o prefixo de cada `tabela.coluna`. */
export function tabelasCitadas(novas: readonly string[]): string[] {
  const nomes = new Set<string>();
  for (const l of novas) {
    if (/^ +\/\/ /.test(l)) continue;
    const imp = /^ {2}([A-Za-z_]\w*),$/.exec(l);
    if (imp?.[1]) nomes.add(imp[1]);
    const tab = /^ +table: ([A-Za-z_]\w*),$/.exec(l);
    if (tab?.[1]) nomes.add(tab[1]);
    for (const m of l.matchAll(/([A-Za-z_]\w*)\.[A-Za-z_]\w*/g)) if (m[1]) nomes.add(m[1]);
  }
  return [...nomes].sort();
}

/**
 * Nome SQL da tabela `ident` no `schema.ts`, só se ela for declarada ali uma única vez como
 * `export const ident = pgTable('nome', …)`, com o nome literal; senão `null`. Fecha a brecha do apelido
 * (`export { userAccounts as outroNome }`), que escaparia da lista de nomes proibidos: sem declaração própria
 * não desce de classe, e declaração mais apelido com o mesmo nome é identificador duplicado no TypeScript.
 */
export function tabelaSqlNoSchema(schema: string, ident: string): string | null {
  const decl = new RegExp(`^export const ${ident} = pgTable\\(\\s*'([a-z][a-z0-9_]*)'`, 'gm');
  const achados = [...schema.matchAll(decl)];
  return achados.length === 1 ? (achados[0]?.[1] ?? null) : null;
}

/**
 * `true` só quando o HEAD é a base com linhas novas aceitas no import de `./schema` e em `CIPHERED_TABLES`, e
 * cada tabela citada por elas é declarada no `schema` do HEAD com nome SQL fora da lista proibida.
 */
export function listaDeCifraSoAcrescida(base: string, head: string, schema: string | null): boolean {
  const b = base.split('\n');
  const h = head.split('\n');
  const abreLista = (l: string) => l === ABRE_LISTA;
  const bi = regiaoImport(b);
  const hi = regiaoImport(h);
  const bl = regiao(b, abreLista, FECHA_LISTA);
  const hl = regiao(h, abreLista, FECHA_LISTA);
  if (!bi || !hi || !bl || !hl || bi[1] >= bl[0] || hi[1] >= hl[0]) return false;
  const restoB = fora(b, bi, bl);
  const restoH = fora(h, hi, hl);
  if (restoB.length !== restoH.length || restoB.some((l, i) => l !== restoH[i])) return false;
  const noImport = linhasInseridas(fatia(b, bi), fatia(h, hi));
  const naLista = linhasInseridas(fatia(b, bl), fatia(h, hl));
  if (noImport === null || naLista === null) return false;
  if (!noImport.every(linhaDeImportAceita) || !naLista.every(linhaDaListaAceita)) return false;
  return tabelasCitadas([...noImport, ...naLista]).every((t) => {
    const sql = schema === null ? null : tabelaSqlNoSchema(schema, t);
    return sql !== null && !IDENT_PROIBIDO.test(sql);
  });
}

/* ---------- Lint endurecido no biome.json ---------- */

const NIVEIS = new Set(['error', 'warn', 'info', 'off']);

/** Níveis (`error`/`warn`/`info`/`off`) e `enabled` encontrados em um nó. */
function niveis(no: unknown, acc: { estritos: number; frouxos: number }): { estritos: number; frouxos: number } {
  if (typeof no === 'string') {
    if (no === 'error') acc.estritos++;
    else if (NIVEIS.has(no)) acc.frouxos++;
  } else if (Array.isArray(no)) for (const n of no) niveis(n, acc);
  else if (no && typeof no === 'object')
    for (const [k, v] of Object.entries(no)) {
      if (k === 'enabled' && v === true) acc.estritos++;
      else if (k === 'enabled' && v === false) acc.frouxos++;
      else niveis(v, acc);
    }
  return acc;
}

const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const chavesSo = (o: Record<string, unknown>, permitidas: readonly string[]) =>
  Object.keys(o).every((k) => permitidas.includes(k));

/** Override só com `includes` e `linter.rules`, que só afrouxa (nenhum `error` nem `enabled: true`). */
export function overrideDeRelaxamento(o: unknown): boolean {
  if (!objeto(o) || !chavesSo(o, ['includes', 'linter']) || !objeto(o.linter) || !chavesSo(o.linter, ['rules'])) {
    return false;
  }
  const n = niveis(o.linter.rules, { estritos: 0, frouxos: 0 });
  return n.estritos === 0 && n.frouxos > 0;
}

interface Regra {
  nivel: string;
  opcoes: Record<string, unknown>;
}

/** `grupo.regra` → nível e opções, de um `linter.rules`; `null` se houver algo fora de `grupo: { regra: config }`. */
export function regrasDe(rules: unknown): Map<string, Regra> | null {
  if (!objeto(rules)) return null;
  const mapa = new Map<string, Regra>();
  for (const [grupo, regras] of Object.entries(rules)) {
    if (grupo === 'preset' || grupo === 'recommended') continue;
    if (!objeto(regras)) return null;
    for (const [nome, cfg] of Object.entries(regras)) {
      if (typeof cfg === 'string' && NIVEIS.has(cfg)) mapa.set(`${grupo}.${nome}`, { nivel: cfg, opcoes: {} });
      else if (objeto(cfg) && typeof cfg.level === 'string' && NIVEIS.has(cfg.level))
        mapa.set(`${grupo}.${nome}`, { nivel: cfg.level, opcoes: objeto(cfg.options) ? cfg.options : {} });
      else return null;
    }
  }
  return mapa;
}

/**
 * Quem sai do override passa a seguir a regra de cima. Só é endurecer se a regra de cima está em `error` com
 * limites numéricos (`maxAllowedComplexity`, `maxLines`...) iguais ou menores que os do override.
 */
function regraDeCimaMaisEstrita(doOverride: Regra, deCima: Regra | undefined): boolean {
  if (deCima?.nivel !== 'error') return false;
  return Object.entries(doOverride.opcoes).every(([k, v]) => {
    if (typeof v !== 'number') return true;
    const limite = deCima.opcoes[k];
    return typeof limite === 'number' && limite <= v;
  });
}

/**
 * Glob do biome que PODE casar com `arquivo`, por cima: só `*`, `**` e caracteres simples são entendidos, e o
 * padrão vale em qualquer profundidade. Padrão com outro caractere (`{`, `[`, `?`...) conta como casando.
 */
export function globPodeCasar(padrao: string, arquivo: string): boolean {
  if (!/^[A-Za-z0-9_.\-/*]+$/.test(padrao)) return true;
  const corpo = padrao
    .replace(/[.-]/g, (c) => `\\${c}`)
    .replace(/\*\*\//g, '\u0001')
    .replace(/\/\*\*/g, '\u0002')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0001/g, '(?:.*/)?')
    .replace(/\u0002/g, '(?:/.*)?')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^(?:.*/)?${corpo}(?:/.*)?$`).test(arquivo);
}

const strings = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((s) => typeof s === 'string') ? (v as string[]) : null;

/**
 * Tirar `removidos` do override `i` só endurece se, para cada regra dele, a regra de cima é mais estrita e
 * nenhum override anterior que mexe na mesma regra pode casar com um removido (biome aplica em ordem; o
 * anterior passaria a valer para o arquivo).
 */
function saidaEndurece(raiz: Record<string, unknown>, overrides: readonly unknown[], i: number, removidos: readonly string[]) {
  const doOverride = objeto(overrides[i]) && objeto(overrides[i].linter) ? regrasDe(overrides[i].linter.rules) : null;
  const deCima = objeto(raiz.linter) ? regrasDe(raiz.linter.rules) : null;
  if (!doOverride || !deCima || doOverride.size === 0) return false;
  for (const [nome, regra] of doOverride) if (!regraDeCimaMaisEstrita(regra, deCima.get(nome))) return false;
  return overrides.slice(0, i).every((anterior) => {
    if (!objeto(anterior)) return false;
    const regras = objeto(anterior.linter) ? regrasDe(anterior.linter.rules) : new Map<string, Regra>();
    if (regras === null) return false;
    if (![...doOverride.keys()].some((n) => regras.has(n))) return true;
    const padroes = strings(anterior.includes);
    if (padroes === null) return false;
    const positivos = padroes.filter((p) => !p.startsWith('!'));
    return removidos.every((arq) => positivos.every((p) => !globPodeCasar(p, arq)));
  });
}

/**
 * Entradas tiradas de `base` para chegar a `head` (na mesma ordem), se todas forem positivas (sem `!`) e
 * sobrar ao menos uma positiva: `includes` só de negações poderia valer para o resto do projeto.
 */
function positivasRemovidas(base: readonly string[], head: readonly string[]): string[] | null {
  const removidas = linhasInseridas(head, base);
  if (removidas === null || removidas.some((e) => e.startsWith('!'))) return null;
  return head.some((e) => !e.startsWith('!')) ? removidas : null;
}

const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** `true` só quando o HEAD é a base com arquivos positivos tirados do `includes` de overrides de relaxamento. */
export function lintSoEndurecido(base: string, head: string): boolean {
  let b: unknown;
  let h: unknown;
  try {
    b = parseJsonc(base.replace(/^\uFEFF/, ''));
    h = parseJsonc(head.replace(/^\uFEFF/, ''));
  } catch {
    return false;
  }
  if (!objeto(b) || !objeto(h) || !Array.isArray(b.overrides) || !Array.isArray(h.overrides)) return false;
  if (b.overrides.length !== h.overrides.length) return false;
  const esperado = { ...b, overrides: [...b.overrides] };
  for (const [i, ob] of b.overrides.entries()) {
    const oh: unknown = h.overrides[i];
    if (!overrideDeRelaxamento(ob) || !objeto(oh) || !objeto(ob)) continue;
    const antes = strings(ob.includes);
    const depois = strings(oh.includes);
    const removidos = antes && depois ? positivasRemovidas(antes, depois) : null;
    if (removidos && saidaEndurece(b, b.overrides, i, removidos)) esperado.overrides[i] = { ...ob, includes: depois };
  }
  return igual(esperado, h);
}

/* ---------- Entrada única ---------- */

export interface Excecao {
  regra: 'cifra-lista-acrescida' | 'lint-endurecido';
  detalhe: string;
}

/** Exceção que vale para `arquivo` dado o par de conteúdos, ou `null` (o caminho segue classe 3). */
export function excecaoPorConteudo(arquivo: string, pares: readonly ParConteudo[] | undefined): Excecao | null {
  const par = pares?.find((p) => p.arquivo === arquivo);
  if (!par || par.base === null || par.head === null) return null;
  const schema = pares?.find((p) => p.arquivo === ARQUIVO_SCHEMA)?.head ?? null;
  if (arquivo === ARQUIVO_RECIFRA && listaDeCifraSoAcrescida(par.base, par.head, schema)) {
    return { regra: 'cifra-lista-acrescida', detalhe: 'só tabelas ou colunas novas na lista de recifragem (ADR-121)' };
  }
  if (arquivo === ARQUIVO_BIOME && lintSoEndurecido(par.base, par.head)) {
    return { regra: 'lint-endurecido', detalhe: 'só arquivos tirados de override de relaxamento do lint (ADR-121)' };
  }
  return null;
}
