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
import ts from 'typescript';
import { parseJsonc, stripComments } from '../gate/gate-config';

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
/**
 * Onde moram os repositórios que leem as colunas cifradas. Com a recifragem alterada, a casca lê o HEAD dos `.ts`
 * daqui (menos a própria recifragem e o schema) para provar que cada coluna nova já é lida decifrada.
 */
export const DIR_PERSISTENCIA = 'src/infrastructure/persistence/';
/** Caminhos cujo conteúdo a casca lê da base e do HEAD para as exceções. */
export const ARQUIVOS_COM_EXCECAO: readonly string[] = [ARQUIVO_RECIFRA, ARQUIVO_BIOME];

/* ---------- Lista de cifra só acrescida ---------- */

const ABRE_IMPORT = 'import {';
const FECHA_IMPORT = "} from './schema';";
const ABRE_LISTA = 'export const CIPHERED_TABLES: readonly CipheredTable[] = [';
const FECHA_LISTA = '];';

/** Comentário de linha inteira: não referencia nada. */
const COMENTARIO = /^ +\/\/ /;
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
  COMENTARIO,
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
    if (linha === base[j]) j++;
    else novas.push(linha);
  }
  return j === base.length ? novas : null;
}

const fatia = (linhas: readonly string[], [ini, fim]: [number, number]) => linhas.slice(ini, fim + 1);
const fora = (linhas: readonly string[], a: [number, number], b: [number, number]) => [
  linhas.slice(0, a[0]),
  linhas.slice(a[1] + 1, b[0]),
  linhas.slice(b[1] + 1),
];
const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Comentário não referencia nada; as outras formas não podem citar tabela de identidade, auth ou auditoria. */
export const linhaDaListaAceita = (l: string): boolean =>
  !CARACTERE_PERIGOSO.test(l) &&
  LINHAS_DA_LISTA.some((r) => r.test(l)) &&
  (COMENTARIO.test(l) || !IDENT_PROIBIDO.test(l));

export const linhaDeImportAceita = (l: string): boolean =>
  !CARACTERE_PERIGOSO.test(l) && LINHA_IMPORT.test(l) && !IDENT_PROIBIDO.test(l);

/** Tabelas citadas pelas linhas novas: o nome do import, o `table:` e o prefixo de cada `tabela.coluna`. */
export function tabelasCitadas(novas: readonly string[]): string[] {
  const nomes = new Set<string>();
  for (const l of novas) {
    if (COMENTARIO.test(l)) continue;
    const imp = /^ {2}([A-Za-z_]\w*),$/.exec(l);
    if (imp?.[1]) nomes.add(imp[1]);
    const tab = /^ +table: ([A-Za-z_]\w*),$/.exec(l);
    if (tab?.[1]) nomes.add(tab[1]);
    for (const [, tabela] of l.matchAll(/([A-Za-z_]\w*)\./g)) nomes.add(String(tabela));
  }
  return [...nomes].sort();
}

/* ---------- Leitura pela árvore do TypeScript (revisão rodada 2) ---------- */

/** Árvore do arquivo, só se ele parseia sem erro de sintaxe; não executa nada. */
function arvore(texto: string): ts.SourceFile | null {
  const sf = ts.createSourceFile('arquivo.ts', texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const diag = (sf as unknown as { parseDiagnostics?: readonly unknown[] }).parseDiagnostics;
  return diag && diag.length === 0 ? sf : null;
}

function visitar(no: ts.Node, f: (n: ts.Node) => void): void {
  f(no);
  no.forEachChild((filho) => visitar(filho, f));
}

const exportado = (s: ts.Statement): boolean =>
  ts.canHaveModifiers(s) && (ts.getModifiers(s) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

/** Nome declarado pelo nó (variável, função, classe, parâmetro, import...), se houver. */
function nomeDeclarado(n: ts.Node): string | null {
  if (
    (ts.isVariableDeclaration(n) ||
      ts.isFunctionDeclaration(n) ||
      ts.isClassDeclaration(n) ||
      ts.isParameter(n) ||
      ts.isBindingElement(n) ||
      ts.isImportSpecifier(n) ||
      ts.isImportClause(n) ||
      ts.isNamespaceImport(n) ||
      ts.isImportEqualsDeclaration(n) ||
      ts.isEnumDeclaration(n) ||
      ts.isModuleDeclaration(n) ||
      ts.isInterfaceDeclaration(n) ||
      ts.isTypeAliasDeclaration(n)) &&
    n.name &&
    ts.isIdentifier(n.name)
  ) {
    return n.name.text;
  }
  return null;
}

/** `pgTable` vem de `drizzle-orm/pg-core` sem apelido e nada mais no arquivo declara esse nome. */
function pgTableLegitimo(sf: ts.SourceFile): boolean {
  return importadoDoDrizzle(sf, 'pgTable') && declaracoesDe(sf, 'pgTable') === 1;
}

/**
 * A referência a `ident` é uma das formas que o schema usa: `() => ident.coluna` (chave estrangeira),
 * `[ident.coluna]` dentro de uma opção (`foreignColumns`) ou posição de tipo (`typeof ident`). Qualquer outra,
 * como `ident.coluna.table`, argumento de função, atribuição ou `delete`, poderia trocar a tabela ou a coluna
 * que a recifragem enxerga em tempo de execução.
 */
function referenciaSoLeitura(id: ts.Identifier): boolean {
  const p = id.parent;
  if ((ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p) || ts.isPropertySignature(p)) && p.name === id) {
    return true;
  }
  if (ts.isQualifiedName(p) || (ts.isTypeQueryNode(p) && p.exprName === id)) return true;
  if (!ts.isPropertyAccessExpression(p) || p.expression !== id || !ts.isIdentifier(p.name)) return false;
  const pai = p.parent;
  if (ts.isArrowFunction(pai)) return pai.body === p;
  return ts.isArrayLiteralExpression(pai) && ts.isPropertyAssignment(pai.parent) && pai.parent.initializer === pai;
}

/**
 * Nome SQL da tabela `ident` no `schema.ts`: exige uma única declaração de topo `export const ident =
 * pgTable('nome', …)`, com a chamada nua ao `pgTable` legítimo e o nome literal; e que todo outro uso de `ident`
 * no arquivo só leia (`ident.coluna`, `typeof ident`). Fecha o apelido (`= userAccounts`), a expressão
 * composta (`pgTable(...) && userAccounts`), a declaração comentada e a troca de colunas por atribuição.
 */
export function tabelaSqlNoSchema(schema: string, ident: string): string | null {
  const sf = arvore(schema);
  const chamada = sf ? chamadaDaTabela(sf, ident) : null;
  const nome = chamada?.arguments[0];
  return nome && ts.isStringLiteral(nome) ? nome.text : null;
}

/** A chamada `pgTable('nome', …)` que declara `ident`, nas condições de `tabelaSqlNoSchema`; senão `null`. */
function chamadaDaTabela(sf: ts.SourceFile, ident: string): ts.CallExpression | null {
  if (!pgTableLegitimo(sf) || declaracoesDe(sf, ident) !== 1) return null;
  let chamada: ts.CallExpression | null = null;
  let nomeDeclarado: ts.Identifier | null = null;
  for (const s of sf.statements) {
    if (!ts.isVariableStatement(s) || !exportado(s)) continue;
    if (!(s.declarationList.flags & ts.NodeFlags.Const) || s.declarationList.declarations.length !== 1) continue;
    const d = s.declarationList.declarations[0];
    if (!d || !ts.isIdentifier(d.name) || d.name.text !== ident || d.type || d.exclamationToken) continue;
    const ini = d.initializer;
    if (!ini || !ts.isCallExpression(ini) || !ts.isIdentifier(ini.expression) || ini.expression.text !== 'pgTable') continue;
    const nome = ini.arguments[0];
    if (!nome || !ts.isStringLiteral(nome) || !/^[a-z][a-z0-9_]*$/.test(nome.text)) continue;
    chamada = ini;
    nomeDeclarado = d.name;
  }
  if (chamada === null) return null;
  let soLeitura = true;
  visitar(sf, (n) => {
    if (ts.isIdentifier(n) && n.text === ident && n !== nomeDeclarado && !referenciaSoLeitura(n)) soLeitura = false;
  });
  return soLeitura ? chamada : null;
}

function declaracoesDe(sf: ts.SourceFile, nome: string): number {
  let total = 0;
  visitar(sf, (n) => {
    if (nomeDeclarado(n) === nome) total++;
  });
  return total;
}

/** Coluna que não pode ser cifrada: chave, vínculo, índice cego, contato ou nome (a busca e o login dependem dela). */
const COLUNA_PROIBIDA = /(id$|hash|email|phone|telefone|celular|contato|whatsapp|token|password|secret|name|nome)/i;
/** Métodos aceitos depois de `text('coluna')`: nada de `references`, `primaryKey`, `unique`. */
const METODOS_DE_COLUNA = new Set(['notNull', 'default']);

/**
 * `true` só se `tabela.coluna` é, no schema, `coluna: text('nome_sql')` com no máximo `.notNull()` e `.default(…)`,
 * nome fora de chave, vínculo, índice cego, contato ou nome de pessoa, e a coluna não aparece em índice ou
 * restrição da própria tabela nem é referenciada por outra (`tabela.coluna` em qualquer lugar do schema).
 * Fecha a coluna errada numa tabela permitida (revisão rodada 3).
 */
export function colunaCifravel(schema: string, tabela: string, coluna: string): boolean {
  const sf = arvore(schema);
  return sf !== null && colunaCifravelNa(sf, tabela, coluna);
}

function colunaCifravelNa(sf: ts.SourceFile, tabela: string, coluna: string): boolean {
  const chamada = chamadaDaTabela(sf, tabela);
  const campos = chamada?.arguments[1];
  if (!chamada || !campos || !ts.isObjectLiteralExpression(campos) || COLUNA_PROIBIDA.test(coluna)) return false;
  if (!importadoDoDrizzle(sf, 'text') || declaracoesDe(sf, 'text') !== 1) return false;
  const achadas = campos.properties.filter((p) => p.name && ts.isIdentifier(p.name) && p.name.text === coluna);
  const prop = achadas[0];
  if (achadas.length !== 1 || !prop || !ts.isPropertyAssignment(prop)) return false;
  let e: ts.Expression = prop.initializer;
  while (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
    if (!METODOS_DE_COLUNA.has(e.expression.name.text)) return false;
    e = e.expression.expression;
  }
  const sql = ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'text' ? e.arguments[0] : null;
  if (!sql || !ts.isStringLiteral(sql) || COLUNA_PROIBIDA.test(sql.text)) return false;
  let usada = false;
  const extras = chamada.arguments.slice(2);
  visitar(sf, (n) => {
    if (!ts.isPropertyAccessExpression(n) || n.name.text !== coluna) return;
    const deFora = ts.isIdentifier(n.expression) && n.expression.text === tabela;
    if (deFora || extras.some((x) => n.pos >= x.pos && n.end <= x.end)) usada = true;
  });
  return !usada;
}

/**
 * `true` só se `tabela.coluna` é, no schema, uma coluna da própria tabela com `.primaryKey()` na cadeia. A recifragem
 * pagina por ela (`gt(chave, último)`): chave que pode ser nula ou repetida pularia linhas (revisão do PR 1126).
 */
export function chaveDeCursor(schema: string, tabela: string, coluna: string): boolean {
  const sf = arvore(schema);
  const campos = sf ? chamadaDaTabela(sf, tabela)?.arguments[1] : undefined;
  if (!campos || !ts.isObjectLiteralExpression(campos)) return false;
  const achadas = campos.properties.filter((p) => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === coluna);
  const prop = achadas.length === 1 ? achadas[0] : undefined;
  let e = prop && ts.isPropertyAssignment(prop) ? prop.initializer : undefined;
  while (e && ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
    if (e.expression.name.text === 'primaryKey') return true;
    e = e.expression.expression;
  }
  return false;
}

/** Pares `tabela.coluna` das linhas `key:` novas: a coluna pela qual a recifragem pagina. */
export function chavesNovas(novas: readonly string[]): [string, string][] {
  const pares: [string, string][] = [];
  for (const l of novas) {
    const m = /^ +key: ([A-Za-z_]\w*)\.([A-Za-z_]\w*),$/.exec(l);
    if (m) pares.push([String(m[1]), String(m[2])]);
  }
  return pares;
}

/** `nome` importado de `drizzle-orm/pg-core` sem apelido. */
function importadoDoDrizzle(sf: ts.SourceFile, nome: string): boolean {
  let achou = 0;
  visitar(sf, (n) => {
    if (
      ts.isImportSpecifier(n) &&
      n.name.text === nome &&
      !n.propertyName &&
      !n.isTypeOnly &&
      !n.parent.parent.isTypeOnly &&
      ts.isStringLiteral(n.parent.parent.parent.moduleSpecifier) &&
      n.parent.parent.parent.moduleSpecifier.text === 'drizzle-orm/pg-core'
    ) {
      achou++;
    }
  });
  return achou === 1;
}

/** Pares `tabela.coluna` que as linhas novas mandam cifrar (o `key:` só localiza a linha, não é cifrado). */
export function colunasNovas(novas: readonly string[]): [string, string][] {
  const pares: [string, string][] = [];
  for (const l of novas) {
    if (COMENTARIO.test(l) || /^ +key: /.test(l)) continue;
    for (const [, t, c] of l.matchAll(/\w: ([A-Za-z_]\w*)\.([A-Za-z_]\w*)/g)) pares.push([String(t), String(c)]);
  }
  return pares;
}

/** Chamada `x.decrypt(...)`, `x.decryptNullable(...)`... cujo primeiro argumento é `algo.<coluna>`. */
function decifraColuna(no: ts.Node, coluna: string): boolean {
  if (!ts.isCallExpression(no) || !ts.isPropertyAccessExpression(no.expression)) return false;
  if (!/^decrypt/.test(no.expression.name.text)) return false;
  const arg = no.arguments[0];
  return arg !== undefined && ts.isPropertyAccessExpression(arg) && arg.name.text === coluna;
}

/** Nomes `X` de `export const X = pgTable(…)` no schema (as tabelas que a prova distingue). */
export function tabelasDoSchema(schema: string | null): string[] {
  const sf = schema === null ? null : arvore(schema);
  if (!sf) return [];
  return sf.statements.flatMap((s) =>
    ts.isVariableStatement(s)
      ? s.declarationList.declarations.flatMap((d) =>
          ts.isIdentifier(d.name) &&
          d.initializer &&
          ts.isCallExpression(d.initializer) &&
          ts.isIdentifier(d.initializer.expression) &&
          d.initializer.expression.text === 'pgTable'
            ? [d.name.text]
            : [],
        )
      : [],
  );
}

/** Identificadores citados dentro de `no` (comentário e string não são identificadores). */
function identificadores(no: ts.Node): Set<string> {
  const nomes = new Set<string>();
  visitar(no, (n) => {
    if (ts.isIdentifier(n)) nomes.add(n.text);
  });
  return nomes;
}

/** Tabela que cada nome representa no arquivo: a própria tabela e o `type`/`interface` do topo que cita só ela. */
function representantes(sf: ts.SourceFile, tabelas: ReadonlySet<string>): Map<string, string> {
  const rep = new Map<string, string>([...tabelas].map((t) => [t, t]));
  for (const s of sf.statements) {
    if (!ts.isTypeAliasDeclaration(s) && !ts.isInterfaceDeclaration(s)) continue;
    const citadas = [...identificadores(s)].filter((n) => tabelas.has(n));
    if (citadas.length === 1 && citadas[0] !== undefined) rep.set(s.name.text, citadas[0]);
  }
  return rep;
}

/** A função, o método ou a declaração do topo (ou do corpo da classe) em que `no` está. */
function unidadeDe(no: ts.Node): ts.Node {
  let u = no;
  while (!ts.isSourceFile(u.parent) && !ts.isClassLike(u.parent)) u = u.parent;
  return u;
}

/** Propriedade `coluna: T.outra` (ou de outra tabela) na unidade: na linha lida, o nome é apelido de outra coluna. */
function apelidaColuna(u: ts.Node, rep: ReadonlyMap<string, string>, tabela: string, coluna: string): boolean {
  let apelida = false;
  visitar(u, (n) => {
    if (!ts.isPropertyAssignment(n) || !ts.isIdentifier(n.name) || n.name.text !== coluna) return;
    const v = n.initializer;
    if (!ts.isPropertyAccessExpression(v) || !ts.isIdentifier(v.expression) || !rep.has(v.expression.text)) return;
    if (v.expression.text !== tabela || v.name.text !== coluna) apelida = true;
  });
  return apelida;
}

/** A unidade do `decrypt*` cita só `tabela` entre as tabelas do schema e não dá à coluna o nome de outra. */
function unidadeSoDaTabela(u: ts.Node, rep: ReadonlyMap<string, string>, tabela: string, coluna: string): boolean {
  const citadas = new Set([...identificadores(u)].flatMap((n) => (rep.has(n) ? [rep.get(n)] : [])));
  return citadas.size === 1 && citadas.has(tabela) && !apelidaColuna(u, rep, tabela, coluna);
}

/**
 * Prova de que `tabela.coluna` já é lida decifrada (decisão do dono no PR 1126): em algum arquivo de persistência
 * do HEAD, a função ou o método que chama `x.decrypt*(y.coluna)` cita a tabela (direto ou por um `type` do topo que
 * só a cita), não cita outra tabela do schema e não apelida outra coluna com esse nome. Lido pela árvore do
 * TypeScript, então comentário e string não contam. Sem a prova, uma coluna em texto puro (como o hash do PDF da
 * receita assinada) entraria na lista e o job a cifraria, quebrando quem lê o valor puro. O mesmo nome de coluna
 * decifrado para outra tabela no mesmo arquivo não vale (revisão automática do PR 1126).
 */
export function lidaDecifrada(
  fontes: readonly string[],
  tabela: string,
  coluna: string,
  tabelas: readonly string[],
): boolean {
  const conjunto = new Set([...tabelas, tabela]);
  return fontes.some((fonte) => {
    const sf = ts.createSourceFile('fonte.ts', fonte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const rep = representantes(sf, conjunto);
    let prova = false;
    visitar(sf, (n) => {
      if (!prova && decifraColuna(n, coluna) && unidadeSoDaTabela(unidadeDe(n), rep, tabela, coluna)) prova = true;
    });
    return prova;
  });
}

/** Comentário que muda o que o compilador ou o lint veem (`@ts-`, `biome-ignore`, `eslint`, `///`...). */
const COMENTARIO_DIRETIVA = /^\/\/\/|@ts-|biome-ignore|eslint|prettier-ignore|@jsx|#!/i;

/** Comentários do arquivo que são diretivas, na ordem, lidos pelo scanner do TypeScript (string não conta). */
export function diretivas(texto: string): string[] {
  const sc = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, texto);
  const achadas: string[] = [];
  for (let t = sc.scan(); t !== ts.SyntaxKind.EndOfFileToken; t = sc.scan()) {
    const comentario = t === ts.SyntaxKind.SingleLineCommentTrivia || t === ts.SyntaxKind.MultiLineCommentTrivia;
    if (comentario && COMENTARIO_DIRETIVA.test(sc.getTokenText())) achadas.push(sc.getTokenText());
  }
  return achadas;
}

/** Nomes das propriedades de um objeto literal só com `chave: valor` simples e sem repetição; senão `null`. */
function propriedades(o: ts.ObjectLiteralExpression): Map<string, ts.Expression> | null {
  const mapa = new Map<string, ts.Expression>();
  for (const p of o.properties) {
    if (!ts.isPropertyAssignment(p) || !ts.isIdentifier(p.name) || mapa.has(p.name.text)) return null;
    mapa.set(p.name.text, p.initializer);
  }
  return mapa;
}

export interface EntradaDaLista {
  nome: string;
  tabela: string;
}

const colunaDe = (e: ts.Expression | undefined, tabela: string): boolean =>
  !!e &&
  ts.isPropertyAccessExpression(e) &&
  ts.isIdentifier(e.expression) &&
  e.expression.text === tabela &&
  ts.isIdentifier(e.name);

/**
 * Cada item de `CIPHERED_TABLES` no HEAD é `{ name: 'literal', table: T, key: T.c, columns: { k: T.c, … } }`, sem
 * chave repetida, espalhamento ou nome calculado, e todas as colunas são da própria `T`. O import de `./schema`
 * não tem apelido. Nenhum comentário do arquivo é diretiva. Fecha a chave `columns` duplicada que apagaria
 * colunas já cifradas. As diretivas do HEAD têm de ser as mesmas da base. `null` se algo foge disso.
 */
export function entradasDaLista(base: string, texto: string): EntradaDaLista[] | null {
  const sf = arvore(texto);
  if (!sf || !igual(diretivas(texto), diretivas(base))) return null;
  let lista: ts.ArrayLiteralExpression | null = null;
  let listas = 0;
  let importOk = true;
  for (const s of sf.statements) {
    if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === './schema') {
      const nomes = s.importClause?.namedBindings;
      if (!nomes || !ts.isNamedImports(nomes) || nomes.elements.some((e) => e.propertyName)) importOk = false;
    }
    if (!ts.isVariableStatement(s)) continue;
    for (const d of s.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.name.text === 'CIPHERED_TABLES') {
        listas++;
        if (d.initializer && ts.isArrayLiteralExpression(d.initializer)) lista = d.initializer;
      }
    }
  }
  if (!importOk || listas !== 1 || !lista) return null;
  const entradas: EntradaDaLista[] = [];
  for (const el of lista.elements) {
    const entrada = ts.isObjectLiteralExpression(el) ? entradaDe(el) : null;
    if (!entrada) return null;
    entradas.push(entrada);
  }
  return entradas;
}

function entradaDe(el: ts.ObjectLiteralExpression): EntradaDaLista | null {
  const p = propriedades(el);
  if (!p || p.size !== 4) return null;
  const nome = p.get('name');
  const tabela = p.get('table');
  const colunas = p.get('columns');
  if (!nome || !ts.isStringLiteral(nome) || !tabela || !ts.isIdentifier(tabela)) return null;
  if (!colunaDe(p.get('key'), tabela.text) || !colunas || !ts.isObjectLiteralExpression(colunas)) return null;
  const cols = propriedades(colunas);
  const ok =
    !!cols &&
    cols.size > 0 &&
    [...cols].every(([k, c]) => colunaDe(c, tabela.text) && ts.isPropertyAccessExpression(c) && c.name.text === k);
  return ok ? { nome: nome.text, tabela: tabela.text } : null;
}

/**
 * `true` só quando o HEAD é a base com linhas novas aceitas no import de `./schema` e em `CIPHERED_TABLES`, e
 * cada tabela citada por elas é declarada no `schema` do HEAD com nome SQL fora da lista proibida.
 */
export function listaDeCifraSoAcrescida(
  base: string,
  head: string,
  schema: string | null,
  fontes: readonly string[],
): boolean {
  const b = base.split('\n');
  const h = head.split('\n');
  const abreLista = (l: string) => l === ABRE_LISTA;
  const bi = regiaoImport(b);
  const hi = regiaoImport(h);
  const bl = regiao(b, abreLista, FECHA_LISTA);
  const hl = regiao(h, abreLista, FECHA_LISTA);
  if (!bi || !hi || !bl || !hl || bi[1] >= bl[0] || hi[1] >= hl[0]) return false;
  if (!igual(fora(b, bi, bl), fora(h, hi, hl))) return false;
  const noImport = linhasInseridas(fatia(b, bi), fatia(h, hi));
  const naLista = linhasInseridas(fatia(b, bl), fatia(h, hl));
  if (noImport === null || naLista === null || noImport.length + naLista.length === 0) return false;
  if (!noImport.every(linhaDeImportAceita) || !naLista.every(linhaDaListaAceita)) return false;
  const entradas = entradasDaLista(base, head);
  if (entradas === null) return false;
  return tabelasCitadas([...noImport, ...naLista]).every((t) => {
    const sql = schema === null ? null : tabelaSqlNoSchema(schema, t);
    return sql !== null && !IDENT_PROIBIDO.test(sql) && entradas.every((e) => e.tabela !== t || e.nome === sql);
  }) &&
    colunasNovas([...noImport, ...naLista]).every(
      ([t, c]) => schema !== null && colunaCifravel(schema, t, c) && lidaDecifrada(fontes, t, c, tabelasDoSchema(schema)),
    ) &&
    chavesNovas(naLista).every(([t, c]) => schema !== null && chaveDeCursor(schema, t, c));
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
export function overrideDeRelaxamento(o: unknown): o is Override {
  if (!objeto(o) || !chavesSo(o, ['includes', 'linter']) || !objeto(o.linter) || !chavesSo(o.linter, ['rules'])) {
    return false;
  }
  const n = niveis(o.linter.rules, { estritos: 0, frouxos: 0 });
  return n.estritos === 0 && n.frouxos > 0;
}

interface Override {
  includes?: unknown;
  linter: { rules?: unknown };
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
      else if (objeto(cfg) && NIVEIS.has(cfg.level as string))
        mapa.set(`${grupo}.${nome}`, { nivel: cfg.level as string, opcoes: objeto(cfg.options) ? cfg.options : {} });
      else return null;
    }
  }
  return mapa;
}

/**
 * Quem sai do override passa a seguir a regra de cima. Só é endurecer se a regra de cima está em `error` com
 * as mesmas opções, limites numéricos (`maxAllowedComplexity`, `maxLines`...) iguais ou menores que os do override
 * e as demais opções iguais (uma lista `allow` maior na raiz afrouxaria; revisão do PR 1126).
 */
function regraDeCimaMaisEstrita(doOverride: Regra, deCima: Regra | undefined): boolean {
  if (deCima?.nivel !== 'error') return false;
  // Opção que só um dos lados escreve cai no padrão do Biome nesse lado, que não conhecemos: as chaves têm de ser
  // as mesmas (revisão automática do PR 1126).
  if (!igual(Object.keys(doOverride.opcoes).sort(), Object.keys(deCima.opcoes).sort())) return false;
  return Object.entries(doOverride.opcoes).every(([k, v]) => {
    const limite = deCima.opcoes[k];
    if (typeof v !== 'number') return igual(limite, v);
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
  const doOverride = regrasDe((overrides[i] as Override).linter.rules);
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

/** Caminho de arquivo sem curinga: nada de `* ? { } !`, e colchete só escapado (`\\[id\\]` das rotas Next). */
export const CAMINHO_LITERAL = /^(?:[^*?{}![\]\\]|\\[[\]])+$/;

/**
 * Entradas tiradas de `base` para chegar a `head` (na mesma ordem), se todas forem caminhos
 * literais (sem `!` nem curinga: um glob tirado poderia esconder arquivos que outro override pega) e
 * sobrar ao menos uma positiva: `includes` só de negações poderia valer para o resto do projeto.
 */
function positivasRemovidas(base: readonly string[], head: readonly string[]): string[] | null {
  const removidas = linhasInseridas(head, base);
  if (removidas === null || !removidas.every((e) => CAMINHO_LITERAL.test(e))) return null;
  return head.some((e) => !e.startsWith('!')) ? removidas : null;
}

/**
 * String JSON com `,` antes de `]` ou `}`: o `parseJsonc` tira essa vírgula também dentro de string e leria um
 * glob diferente do que o Biome lê (revisão rodada 3). Falha fechada: não desce de classe.
 */
export function virgulaAntesDeFechoEmString(texto: string): boolean {
  const semComentario = stripComments(texto, 'ts');
  return [...semComentario.matchAll(/"(?:[^"\\]|\\.)*"/g)].some((m) => /,\s*[\]}]/.test(m[0]));
}

/**
 * Troca cada comentário por espaço (`//` até o fim da linha, `/* *\/` inteiro), fora de strings, como o Biome lê:
 * `1/* x *\/0` são dois números e não `10` (o `parseJsonc` cola os pedaços; revisão automática do PR 1126).
 * Comentário de bloco sem fim lança.
 */
export function semComentarios(texto: string): string {
  let out = '';
  let emString = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (emString) {
      out += c;
      if (c === '\\') out += texto[++i] ?? '';
      else if (c === '"') emString = false;
    } else if (c === '"') {
      emString = true;
      out += c;
    } else if (c === '/' && texto[i + 1] === '/') {
      while (i < texto.length && texto[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && texto[i + 1] === '*') {
      i = texto.indexOf('*/', i + 2);
      if (i < 0) throw new Error('comentário sem fim');
      i++;
      out += ' ';
    } else out += c;
  }
  return out;
}

/** `true` só quando o HEAD é a base com arquivos positivos tirados do `includes` de overrides de relaxamento. */
export function lintSoEndurecido(base: string, head: string): boolean {
  let b: unknown;
  let h: unknown;
  try {
    if (virgulaAntesDeFechoEmString(base) || virgulaAntesDeFechoEmString(head)) return false;
    b = parseJsonc(semComentarios(base.replace(/^\uFEFF/, '')));
    h = parseJsonc(semComentarios(head.replace(/^\uFEFF/, '')));
  } catch {
    return false;
  }
  if (!objeto(b) || !objeto(h) || !Array.isArray(b.overrides) || !Array.isArray(h.overrides)) return false;
  const esperado = { ...b, overrides: [...b.overrides] };
  // Só comentário ou espaço mudou: nada endureceu, segue classe 3 (revisão automática do PR 1126).
  let algumRemovido = false;
  for (const [i, ob] of b.overrides.entries()) {
    const oh: unknown = h.overrides[i];
    if (!overrideDeRelaxamento(ob) || !objeto(oh)) continue;
    const antes = strings(ob.includes);
    const depois = strings(oh.includes);
    const removidos = antes && depois ? positivasRemovidas(antes, depois) : null;
    if (removidos && removidos.length > 0 && saidaEndurece(b, b.overrides, i, removidos)) {
      esperado.overrides[i] = { ...ob, includes: depois };
      algumRemovido = true;
    }
  }
  return algumRemovido && igual(esperado, h);
}

/* ---------- Entrada única ---------- */

export interface Excecao {
  regra: 'cifra-lista-acrescida' | 'lint-endurecido';
  detalhe: string;
}

/** Arquivo `.ts` de persistência que serve de prova de leitura decifrada (não a recifragem, o schema nem teste). */
export function ehFonteDePersistencia(arquivo: string): boolean {
  return (
    arquivo.startsWith(DIR_PERSISTENCIA) &&
    arquivo.endsWith('.ts') &&
    !arquivo.endsWith('.test.ts') &&
    arquivo !== ARQUIVO_RECIFRA &&
    arquivo !== ARQUIVO_SCHEMA
  );
}

/** Exceção que vale para `arquivo` dado o par de conteúdos, ou `null` (o caminho segue classe 3). */
export function excecaoPorConteudo(arquivo: string, pares: readonly ParConteudo[] | undefined): Excecao | null {
  const par = pares?.find((p) => p.arquivo === arquivo);
  // Conteúdo igual (só o modo do arquivo mudou, como um `chmod +x`): não há o que provar, segue classe 3
  // (revisão automática do PR 1126).
  if (!par || par.base === null || par.head === null || par.base === par.head) return null;
  const schema = pares?.find((p) => p.arquivo === ARQUIVO_SCHEMA)?.head ?? null;
  const fontes = (pares ?? [])
    .filter((p) => ehFonteDePersistencia(p.arquivo))
    .flatMap((p) => (p.head === null ? [] : [p.head]));
  if (arquivo === ARQUIVO_RECIFRA && listaDeCifraSoAcrescida(par.base, par.head, schema, fontes)) {
    return { regra: 'cifra-lista-acrescida', detalhe: 'só tabelas ou colunas novas na lista de recifragem (ADR-121)' };
  }
  if (arquivo === ARQUIVO_BIOME && lintSoEndurecido(par.base, par.head)) {
    return { regra: 'lint-endurecido', detalhe: 'só arquivos tirados de override de relaxamento do lint (ADR-121)' };
  }
  return null;
}
