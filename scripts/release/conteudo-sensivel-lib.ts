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
const REF = `${IDENT}(?:\\.${IDENT})?`;
const PAR = `${IDENT}: ${REF}`;
/** Formas aceitas para uma linha nova dentro de `CIPHERED_TABLES`. */
const LINHAS_DA_LISTA: readonly RegExp[] = [
  /^\s*$/,
  /^ +\{$/,
  /^ +\},$/,
  /^ +columns: \{$/,
  new RegExp(`^ +name: '[a-z][a-z0-9_]*',$`),
  new RegExp(`^ +${PAR},$`),
  new RegExp(`^ +columns: \\{ ${PAR}(?:, ${PAR})* \\},$`),
  /^ +\/\/ [^\n]*$/,
];
/** Nomes de identidade, auth, auditoria e infraestrutura: recifrar esses quebra login ou trilha (ADR-121). */
const IDENT_PROIBIDO = /(user|account|auth|token|mfa|session|password|secret|audit|consent|ratelimit|jobrun|release|clinics\b)/i;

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
  LINHAS_DA_LISTA.some((r) => r.test(l)) && (/^ +\/\/ /.test(l) || !IDENT_PROIBIDO.test(l));

/** `true` só quando o HEAD é a base com linhas novas aceitas no import de `./schema` e em `CIPHERED_TABLES`. */
export function listaDeCifraSoAcrescida(base: string, head: string): boolean {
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
  return (
    noImport.every((l) => LINHA_IMPORT.test(l) && !IDENT_PROIBIDO.test(l)) && naLista.every(linhaDaListaAceita)
  );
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

const strings = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((s) => typeof s === 'string') ? (v as string[]) : null;

/**
 * `head` é `base` sem algumas entradas positivas (sem `!`), na mesma ordem, e ainda com uma positiva:
 * `includes` só de negações poderia valer para todo o resto do projeto.
 */
function soPositivasRemovidas(base: readonly string[], head: readonly string[]): boolean {
  const removidas = linhasInseridas(head, base);
  return removidas !== null && removidas.every((e) => !e.startsWith('!')) && head.some((e) => !e.startsWith('!'));
}

const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** `true` só quando o HEAD é a base com arquivos positivos tirados do `includes` de overrides de relaxamento. */
export function lintSoEndurecido(base: string, head: string): boolean {
  let b: unknown;
  let h: unknown;
  try {
    b = parseJsonc(base.replace(/^﻿/, ''));
    h = parseJsonc(head.replace(/^﻿/, ''));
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
    if (antes && depois && soPositivasRemovidas(antes, depois)) esperado.overrides[i] = { ...ob, includes: depois };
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
  if (arquivo === ARQUIVO_RECIFRA && listaDeCifraSoAcrescida(par.base, par.head)) {
    return { regra: 'cifra-lista-acrescida', detalhe: 'só tabelas ou colunas novas na lista de recifragem (ADR-121)' };
  }
  if (arquivo === ARQUIVO_BIOME && lintSoEndurecido(par.base, par.head)) {
    return { regra: 'lint-endurecido', detalhe: 'só arquivos tirados de override de relaxamento do lint (ADR-121)' };
  }
  return null;
}
