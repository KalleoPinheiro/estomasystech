/**
 * Casos dirigidos da exceção por conteúdo (ADR-121): cada um fixa um comportamento que o teste de mutação mostrou
 * descoberto. Ficam à parte dos cenários de ponta a ponta para que estes continuem legíveis.
 */
import { describe, expect, it } from 'vitest';
import {
  ARQUIVO_BIOME,
  ARQUIVO_RECIFRA,
  chaveDeCursor,
  chavesNovas,
  colunaCifravel,
  colunasNovas,
  DIR_PERSISTENCIA,
  ehFonteDePersistencia,
  entradasDaLista,
  excecaoPorConteudo,
  globPodeCasar,
  lidaDecifrada,
  linhaDaListaAceita,
  linhaDeImportAceita,
  lintSoEndurecido,
  listaDeCifraSoAcrescida,
  overrideDeRelaxamento,
  regrasDe,
  semComentarios,
  tabelaSqlNoSchema,
  tabelasCitadas,
  tabelasDoSchema,
  virgulaAntesDeFechoEmString,
} from '../../scripts/release/conteudo-sensivel-lib';

/**
 * Os casos deste arquivo testam as outras regras da lista: `acrescida` dá a prova de leitura decifrada de cada
 * coluna citada no HEAD (exigida desde a decisão do PR 1126). A prova em si tem casos próprios.
 */
const provaDe = (head: string) =>
  [...head.matchAll(/\w: ([A-Za-z_]\w*)\.([A-Za-z_]\w*)/g)]
    .map(
      ([, t, c], i) =>
        `export function ler${i}(row: typeof ${t}.$inferSelect) {\n  return cipher.decrypt(row.${c});\n}`,
    )
    .join('\n');
const acrescida = (base: string, head: string, schema: string | null) =>
  listaDeCifraSoAcrescida(base, head, schema, [provaDe(head)]);

const CAMINHO_DO_SCHEMA = 'src/infrastructure/persistence/drizzle/schema.ts';
const ABRE_LISTA = 'export const CIPHERED_TABLES: readonly CipheredTable[] = [';
const juntar = (l: string[]) => l.join('\n');

const IMPORT_DRIZZLE =
  "import { pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';";
const TABELA_NOTAS =
  "export const evolutionNotes = pgTable('evolution_notes', { id: uuid('id').primaryKey(), content: text('content') });";
const TABELA_FOTOS =
  "export const woundPhotos = pgTable('wound_photos', { id: uuid('id').primaryKey(), caption: text('caption') });";
const schema = (...extras: string[]) =>
  juntar([IMPORT_DRIZZLE, TABELA_NOTAS, TABELA_FOTOS, ...extras, '']);
const SCHEMA = schema();

const ENTRADA_NOTAS = [
  '  {',
  "    name: 'evolution_notes',",
  '    table: evolutionNotes,',
  '    key: evolutionNotes.id,',
  '    columns: { content: evolutionNotes.content },',
  '  },',
];
const ENTRADA_FOTOS = [
  '  {',
  "    name: 'wound_photos',",
  '    table: woundPhotos,',
  '    key: woundPhotos.id,',
  '    columns: { caption: woundPhotos.caption },',
  '  },',
];

interface Partes {
  antes?: string[];
  imports?: string[];
  meio?: string[];
  lista?: string[];
  depois?: string[];
}
/** Arquivo de recifragem mínimo: import de `./schema`, lista e uma função depois. */
const recifra = (p: Partes = {}) =>
  juntar([
    "import { sql } from 'drizzle-orm';",
    ...(p.antes ?? []),
    'import {',
    '  evolutionNotes,',
    ...(p.imports ?? []),
    "} from './schema';",
    '',
    ...(p.meio ?? []),
    ABRE_LISTA,
    ...ENTRADA_NOTAS,
    ...(p.lista ?? []),
    '];',
    '',
    ...(p.depois ?? []),
    'export function recifrar() {',
    '  return sql`select 1`;',
    '}',
    '',
  ]);
const BASE = recifra();
const COM_FOTOS = recifra({
  imports: ['  woundPhotos,'],
  lista: ENTRADA_FOTOS,
});

describe('exceção por conteúdo · casos dirigidos da lista de recifragem', () => {
  it('Dado o arquivo mínimo, Quando acrescenta uma tabela válida, Então desce de classe (controle dos casos abaixo)', () => {
    expect(acrescida(BASE, COM_FOTOS, SCHEMA)).toBe(true);
  });

  it.each([
    [''],
    ['    {'],
    ['    },'],
    ['    columns: {'],
    ["    name: 'wound_photos_2',"],
    ['    table: woundPhotos,'],
    ['    key: woundPhotos.id,'],
    ['      caption: woundPhotos.caption,'],
    [
      '    columns: { caption: woundPhotos.caption, notes: woundPhotos.notes },',
    ],
    ['    // comentário que cita users e audit'],
  ])('Dada a linha %j da lista, Quando avalia, Então aceita', (linha) => {
    expect(linhaDaListaAceita(linha)).toBe(true);
  });

  it.each([
    ['x    {'],
    ['    { name: 1'],
    ['x    },'],
    ['    },x'],
    ['x    columns: {'],
    ['    columns: {x'],
    ["x    name: 'a',"],
    ["    name: 'a',x"],
    ['x    // comentário'],
    ['    // comentário\u2028fetch()'],
    ['    notes: auditLogs.notes,'],
    ['\tcaption: woundPhotos.caption,'],
  ])('Dada a linha %j da lista, Quando avalia, Então recusa', (linha) => {
    expect(linhaDaListaAceita(linha)).toBe(false);
  });

  it('Dadas linhas do import, Quando avalia, Então só aceita um nome por linha, sem prefixo e fora da lista proibida', () => {
    expect(linhaDeImportAceita('  woundPhotos,')).toBe(true);
    expect(linhaDeImportAceita('x  woundPhotos,')).toBe(false);
    expect(linhaDeImportAceita('  woundPhotos,x')).toBe(false);
    expect(linhaDeImportAceita('  userAccounts,')).toBe(false);
  });

  it('Dadas linhas novas, Quando lista as tabelas citadas, Então lê o import, o table e o prefixo, em ordem', () => {
    expect(tabelasCitadas(['  woundPhotos,'])).toEqual(['woundPhotos']);
    expect(tabelasCitadas(['x  woundPhotos,'])).toEqual([]);
    expect(tabelasCitadas(['  woundPhotos,x'])).toEqual([]);
    expect(tabelasCitadas(['    table: woundPhotos,'])).toEqual([
      'woundPhotos',
    ]);
    expect(tabelasCitadas(['x    table: woundPhotos,'])).toEqual([]);
    expect(tabelasCitadas(['    table: woundPhotos,x'])).toEqual([]);
    expect(tabelasCitadas(['    caption: woundPhotos.caption,'])).toEqual([
      'woundPhotos',
    ]);
    expect(tabelasCitadas(['    // woundPhotos.caption'])).toEqual([]);
    expect(tabelasCitadas(['    b: zeta.b,', '    a: alfa.a,'])).toEqual([
      'alfa',
      'zeta',
    ]);
  });

  it('Dadas linhas novas, Quando lista as colunas a cifrar, Então ignora o key e o comentário', () => {
    expect(colunasNovas(['a: woundPhotos.caption'])).toEqual([
      ['woundPhotos', 'caption'],
    ]);
    expect(colunasNovas(['xx key: woundPhotos.caption'])).toEqual([
      ['woundPhotos', 'caption'],
    ]);
    expect(colunasNovas(['    key: woundPhotos.id,'])).toEqual([]);
    expect(colunasNovas(['    // a: woundPhotos.caption'])).toEqual([]);
    expect(colunasNovas(['    columns: { a: t.x, b: t.y },'])).toEqual([
      ['t', 'x'],
      ['t', 'y'],
    ]);
  });

  it('Dado só um import novo de tabela cujo nome SQL é de identidade, Quando julga, Então não desce de classe', () => {
    const s = schema(
      "export const fotos = pgTable('user_fotos', { id: uuid('id') });",
    );
    expect(acrescida(BASE, recifra({ imports: ['  fotos,'] }), s)).toBe(false);
  });

  it('Dado só um import novo de tabela que o schema não declara, Quando julga, Então não desce de classe', () => {
    expect(acrescida(BASE, recifra({ imports: ['  fantasma,'] }), SCHEMA)).toBe(
      false,
    );
  });

  it('Dada coluna nova com nome de auditoria, Quando julga, Então não desce de classe mesmo com o resto válido', () => {
    const lista = [...ENTRADA_FOTOS];
    lista[4] = '    columns: { auditNote: woundPhotos.caption },';
    expect(
      acrescida(BASE, recifra({ imports: ['  woundPhotos,'], lista }), SCHEMA),
    ).toBe(false);
  });

  it('Dada a lógica mudada fora da lista junto com uma entrada válida, Quando julga, Então não desce de classe', () => {
    const head = COM_FOTOS.replace(
      '  return sql`select 1`;',
      '  return sql`select 2`;',
    );
    expect(acrescida(BASE, head, SCHEMA)).toBe(false);
  });

  it('Dado comentário inserido entre o import e a lista, Quando julga, Então não desce de classe', () => {
    const head = recifra({
      imports: ['  woundPhotos,'],
      meio: ['// nota'],
      lista: ENTRADA_FOTOS,
    });
    expect(acrescida(BASE, head, SCHEMA)).toBe(false);
  });

  it('Dado comentário inserido logo depois do fim da lista, Quando julga, Então não desce de classe', () => {
    const base = recifra({ depois: ['// fim', ''] });
    const head = recifra({
      imports: ['  woundPhotos,'],
      lista: ENTRADA_FOTOS,
      depois: ['// fim', '// extra', ''],
    });
    expect(acrescida(base, head, SCHEMA)).toBe(false);
  });

  it('Dado outro array fechado logo antes da lista, Quando acrescenta uma tabela, Então ainda acha o fim certo da lista', () => {
    const meio = ['const OUTRA = [', '];'];
    const base = recifra({ meio });
    const head = recifra({
      meio,
      imports: ['  woundPhotos,'],
      lista: ENTRADA_FOTOS,
    });
    expect(acrescida(base, head, SCHEMA)).toBe(true);
  });

  it('Dada a lista antes do import, Quando acrescenta uma tabela, Então não desce de classe', () => {
    const arquivo = (imports: string[], lista: string[]) =>
      juntar([
        ABRE_LISTA,
        ...ENTRADA_NOTAS,
        ...lista,
        '];',
        'import {',
        '  evolutionNotes,',
        ...imports,
        "} from './schema';",
        '',
      ]);
    expect(
      acrescida(
        arquivo([], []),
        arquivo(['  woundPhotos,'], ENTRADA_FOTOS),
        SCHEMA,
      ),
    ).toBe(false);
  });

  it('Dada a lista fechada sem a linha `];`, Quando acrescenta uma tabela, Então não desce de classe', () => {
    const sem = (t: string) => t.replace('\n];\n', '\n] as const;\n');
    expect(acrescida(sem(BASE), sem(COM_FOTOS), SCHEMA)).toBe(false);
  });

  it('Dado o import de `./schema` sem a linha de fechamento, Quando julga, Então não desce de classe', () => {
    const sem = (t: string) =>
      t.replace("} from './schema';", "} from './schema'");
    expect(acrescida(sem(BASE), sem(COM_FOTOS), SCHEMA)).toBe(false);
  });
});

describe('exceção por conteúdo · leitura da lista pela árvore', () => {
  it('Dada a lista vazia, Quando lê as entradas, Então devolve nenhuma', () => {
    const vazia = juntar([
      "import { a } from './schema';",
      'export const CIPHERED_TABLES = [];',
      '',
    ]);
    expect(entradasDaLista(vazia, vazia)).toEqual([]);
  });

  it('Dado o arquivo mínimo, Quando lê as entradas, Então devolve nome e tabela', () => {
    expect(entradasDaLista(BASE, COM_FOTOS)).toEqual([
      { nome: 'evolution_notes', tabela: 'evolutionNotes' },
      { nome: 'wound_photos', tabela: 'woundPhotos' },
    ]);
  });

  it('Dado um import padrão de outro módulo, Quando lê as entradas, Então não confunde com o de `./schema`', () => {
    const t = recifra({ antes: ["import cripto from 'node:crypto';"] });
    expect(entradasDaLista(t, t)).toHaveLength(1);
  });

  it.each([
    ['com apelido', "import { evolutionNotes as notas } from './schema';"],
    ['só de efeito', "import './schema';"],
    ['de namespace', "import * as tabelas from './schema';"],
  ])(
    'Dado import de `./schema` %s, Quando lê as entradas, Então recusa',
    (_, linha) => {
      const t = recifra({ antes: [linha] });
      expect(entradasDaLista(t, t)).toBeNull();
    },
  );

  it('Dada a lista montada por função, Quando lê as entradas, Então recusa', () => {
    const t = juntar([
      "import { a } from './schema';",
      'export const CIPHERED_TABLES = montar();',
      '',
    ]);
    expect(entradasDaLista(t, t)).toBeNull();
  });

  it('Dada a lista declarada duas vezes, Quando lê as entradas, Então recusa', () => {
    const t = `${BASE}\nlet CIPHERED_TABLES = [];\n`;
    expect(entradasDaLista(t, t)).toBeNull();
  });

  const comItem = (item: string[]) => recifra({ lista: item });
  it.each([
    [
      'propriedade a mais',
      [
        "  { name: 'wound_photos', table: woundPhotos, key: woundPhotos.id, columns: { caption: woundPhotos.caption }, extra: 1 },",
      ],
    ],
    [
      'nome calculado',
      [
        '  { name: nome, table: woundPhotos, key: woundPhotos.id, columns: { caption: woundPhotos.caption } },',
      ],
    ],
    [
      'tabela que não é identificador',
      [
        "  { name: 'wound_photos', table: t.woundPhotos, key: woundPhotos.id, columns: { caption: woundPhotos.caption } },",
      ],
    ],
    [
      'chave de outra tabela',
      [
        "  { name: 'wound_photos', table: woundPhotos, key: evolutionNotes.id, columns: { caption: woundPhotos.caption } },",
      ],
    ],
    [
      'sem a chave key',
      [
        "  { name: 'wound_photos', table: woundPhotos, chave: woundPhotos.id, columns: { caption: woundPhotos.caption } },",
      ],
    ],
    [
      'colunas fora de objeto',
      [
        "  { name: 'wound_photos', table: woundPhotos, key: woundPhotos.id, columns: colunas },",
      ],
    ],
    [
      'colunas vazias',
      [
        "  { name: 'wound_photos', table: woundPhotos, key: woundPhotos.id, columns: {} },",
      ],
    ],
    [
      'uma coluna de outra tabela',
      [
        "  { name: 'wound_photos', table: woundPhotos, key: woundPhotos.id, columns: { caption: woundPhotos.caption, content: evolutionNotes.content } },",
      ],
    ],
    [
      'propriedade abreviada',
      [
        "  { name: 'wound_photos', table: woundPhotos, key: woundPhotos.id, columns },",
      ],
    ],
    [
      'chave entre colchetes',
      [
        "  { ['name']: 'wound_photos', table: woundPhotos, key: woundPhotos.id, columns: { caption: woundPhotos.caption } },",
      ],
    ],
  ])('Dado item com %s, Quando lê as entradas, Então recusa', (_, item) => {
    expect(entradasDaLista(BASE, comItem(item))).toBeNull();
  });
});

describe('exceção por conteúdo · tabela e coluna no schema', () => {
  it('Dado o schema mínimo, Quando resolve a tabela, Então devolve o nome SQL (controle dos casos abaixo)', () => {
    expect(tabelaSqlNoSchema(SCHEMA, 'woundPhotos')).toBe('wound_photos');
  });

  it.each([
    ['propriedade de objeto', 'export const mapa = { woundPhotos: 1 };'],
    ['propriedade lida de outro objeto', 'export const x = outro.woundPhotos;'],
    ['assinatura de interface', 'interface Mapa { woundPhotos: string }'],
    ['tipo qualificado', 'type Linha = typeof woundPhotos.$inferSelect;'],
    ['typeof', 'type Tabela = typeof woundPhotos;'],
    [
      'chave estrangeira em função',
      "export const t2 = pgTable('t2', { foto: uuid('foto').references(() => woundPhotos.id) });",
    ],
    [
      'lista de colunas numa opção',
      'export const fk = { foreignColumns: [woundPhotos.id] };',
    ],
  ])(
    'Dada referência só de leitura (%s), Quando resolve a tabela, Então ainda acha',
    (_, extra) => {
      expect(tabelaSqlNoSchema(schema(extra), 'woundPhotos')).toBe(
        'wound_photos',
      );
    },
  );

  it.each([
    ['chamada da própria tabela', 'woundPhotos();'],
    ['lista solta de colunas', 'export const lista = [woundPhotos.id];'],
    ['lista como argumento', 'registrar([woundPhotos.id]);'],
  ])(
    'Dada referência que não é só leitura (%s), Quando resolve a tabela, Então não acha',
    (_, extra) => {
      expect(tabelaSqlNoSchema(schema(extra), 'woundPhotos')).toBeNull();
    },
  );

  it.each([
    ['sem export', "const fotos = pgTable('fotos', {});"],
    ['ambiente sem export', 'declare const fotos: ReturnType<typeof pgTable>;'],
    ['com let', "export let fotos = pgTable('fotos', {});"],
    ['com tipo', "export const fotos: Tabela = pgTable('fotos', {});"],
    [
      'em declaração dupla',
      "export const fotos = pgTable('fotos', {}), outra = 1;",
    ],
    ['com nome calculado', 'export const fotos = pgTable(nome, {});'],
    ['sem argumentos', 'export const fotos = pgTable();'],
    ['com maiúscula no início', "export const fotos = pgTable('Fotos', {});"],
    ['com hífen no fim', "export const fotos = pgTable('fotos-x', {});"],
  ])(
    'Dada a tabela declarada %s, Quando resolve, Então não acha',
    (_, declaracao) => {
      expect(tabelaSqlNoSchema(schema(declaracao), 'fotos')).toBeNull();
    },
  );

  it('Dada coluna clínica em text, Quando avalia, Então é cifrável', () => {
    expect(colunaCifravel(SCHEMA, 'woundPhotos', 'caption')).toBe(true);
  });

  const tabelaComColuna = (nome: string) =>
    schema(
      `export const notas = pgTable('notas', { id: uuid('id').primaryKey(), ${nome}: text('coluna_ok') });`,
    );
  it.each([
    ['grid'],
    ['pwhash'],
    ['myemail'],
    ['cellphone'],
    ['telefone2'],
    ['apitoken'],
    ['mypassword'],
    ['secretx'],
    ['nickname'],
    ['sobrenome'],
    ['celular'],
    ['contatoMae'],
    ['whatsapp'],
  ])('Dada coluna %s, Quando avalia, Então não é cifrável', (nome) => {
    expect(colunaCifravel(tabelaComColuna(nome), 'notas', nome)).toBe(false);
  });

  it('Dada coluna com nome inocente e nome SQL de contato, Quando avalia, Então não é cifrável', () => {
    const s = schema(
      "export const notas = pgTable('notas', { id: uuid('id').primaryKey(), texto: text('user_email') });",
    );
    expect(colunaCifravel(s, 'notas', 'texto')).toBe(false);
    expect(colunaCifravel(tabelaComColuna('texto'), 'notas', 'texto')).toBe(
      true,
    );
  });

  it('Dado schema que não parseia, Quando avalia a coluna, Então não é cifrável', () => {
    expect(colunaCifravel('export const = ;', 'woundPhotos', 'caption')).toBe(
      false,
    );
  });

  it('Dado `text` também declarado no arquivo, Quando avalia a coluna, Então não é cifrável', () => {
    expect(
      colunaCifravel(
        schema('const text = (n: string) => n;'),
        'woundPhotos',
        'caption',
      ),
    ).toBe(false);
  });

  it('Dado `text` só como nome de propriedade em outro lugar, Quando avalia a coluna, Então continua cifrável', () => {
    expect(
      colunaCifravel(
        schema('export const meta = { text: 1 };'),
        'woundPhotos',
        'caption',
      ),
    ).toBe(true);
  });

  it.each([
    [
      'de outro módulo',
      "import { pgTable, uuid } from 'drizzle-orm/pg-core';\nimport { text } from 'outro';",
    ],
    ['não importado', "import { pgTable, uuid } from 'drizzle-orm/pg-core';"],
  ])(
    'Dado `text` %s, Quando avalia a coluna, Então não é cifrável',
    (_, imports) => {
      const s = juntar([imports, TABELA_FOTOS, '']);
      expect(colunaCifravel(s, 'woundPhotos', 'caption')).toBe(false);
    },
  );

  it.each([
    [
      'com nome entre aspas',
      "{ id: uuid('id').primaryKey(), 'caption': text('caption') }",
    ],
    [
      'repetida',
      "{ id: uuid('id').primaryKey(), caption: text('caption'), caption: text('caption') }",
    ],
    ['abreviada', "{ id: uuid('id').primaryKey(), caption }"],
    [
      'em varchar',
      "{ id: uuid('id').primaryKey(), caption: varchar('caption') }",
    ],
  ])('Dada coluna %s, Quando avalia, Então não é cifrável', (_, colunas) => {
    const s = juntar([
      IMPORT_DRIZZLE,
      `export const woundPhotos = pgTable('wound_photos', ${colunas});`,
      '',
    ]);
    expect(colunaCifravel(s, 'woundPhotos', 'caption')).toBe(false);
  });

  it('Dada coluna citada por outro objeto dentro das colunas ou depois da tabela, Quando avalia, Então continua cifrável', () => {
    const s = juntar([
      IMPORT_DRIZZLE,
      "export const woundPhotos = pgTable('wound_photos', { id: uuid('id').primaryKey(), caption: text('caption'), notes: text('notes').default(cfg.caption) });",
      'export const z = cfg.caption;',
      '',
    ]);
    expect(colunaCifravel(s, 'woundPhotos', 'caption')).toBe(true);
  });

  it('Dada coluna usada como o terceiro argumento inteiro da tabela, Quando avalia, Então não é cifrável', () => {
    const s = juntar([
      IMPORT_DRIZZLE,
      "export const woundPhotos = pgTable('wound_photos', { id: uuid('id').primaryKey(), caption: text('caption') }, cfg.caption);",
      '',
    ]);
    expect(colunaCifravel(s, 'woundPhotos', 'caption')).toBe(false);
  });
});

const ERRO_COMPLEXIDADE = {
  level: 'error',
  options: { maxAllowedComplexity: 10 },
};
const raiz = (rules: unknown, overrides: unknown[]) =>
  JSON.stringify({ linter: { rules }, overrides }, null, 2);
const regra = (nivel: unknown) => ({
  complexity: { noExcessiveCognitiveComplexity: nivel },
});
const override = (
  includes: unknown,
  rules: unknown = regra({
    level: 'warn',
    options: { maxAllowedComplexity: 10 },
  }),
) => ({
  includes,
  linter: { rules },
});

describe('exceção por conteúdo · níveis e regras do biome', () => {
  it.each([
    [
      'erro somado a enabled true',
      { a: { r: 'error' }, b: { enabled: true }, c: { s: 'warn' } },
      false,
    ],
    ['texto que não é nível', { a: { r: { fix: 'none' } } }, false],
    ['nível dentro de lista', { a: { r: ['warn'] } }, true],
    ['valor nulo ao lado de warn', { a: { r: null, s: 'warn' } }, true],
    [
      'booleano true que não é enabled',
      { a: { recommended: true, r: 'warn' } },
      true,
    ],
    ['regra desligada por false', { a: { r: false } }, false],
    ['enabled que não é booleano', { a: { enabled: 'sim' } }, false],
  ])(
    'Dado override com %s, Quando avalia o relaxamento, Então devolve %s',
    (_, rules, esperado) => {
      expect(
        overrideDeRelaxamento({ includes: ['a.ts'], linter: { rules } }),
      ).toBe(esperado);
    },
  );

  it.each([
    [1],
    [[]],
    [{ a: [] }],
    [{ a: { r: { level: 'bogus' } } }],
    [{ a: { r: { level: 5 } } }],
  ])('Dadas regras %j, Quando lê, Então recusa', (rules) => {
    expect(regrasDe(rules)).toBeNull();
  });

  it('Dada regra com nível e opções, Quando lê, Então guarda os dois', () => {
    const mapa = regrasDe({
      a: { r: { level: 'warn', options: { max: 3 } }, s: 'off' },
    });
    expect(mapa?.get('a.r')).toEqual({ nivel: 'warn', opcoes: { max: 3 } });
    expect(mapa?.get('a.s')).toEqual({ nivel: 'off', opcoes: {} });
  });

  it.each([
    ['dois asteriscos no meio', 'src/**/a.ts', 'src/x/y/a.ts', true],
    ['asteriscos colados', 'a**b.ts', 'axyb.ts', true],
    ['caminho literal diferente', 'src/a.ts', 'src/b.ts', false],
  ])(
    'Dado glob com %s, Quando testa o arquivo, Então devolve %s',
    (_, padrao, arquivo, esperado) => {
      expect(globPodeCasar(padrao, arquivo)).toBe(esperado);
    },
  );

  it('Dada string com vírgula e espaços antes do colchete, Quando procura, Então acha', () => {
    expect(virgulaAntesDeFechoEmString('{"a": ",  ]"}')).toBe(true);
  });
});

describe('exceção por conteúdo · casos dirigidos do lint endurecido', () => {
  const regras = regra(ERRO_COMPLEXIDADE);
  it('Dado arquivo tirado de um override frouxo, Quando julga, Então endureceu (controle dos casos abaixo)', () => {
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/b.ts'])]),
        raiz(regras, [override(['src/b.ts'])]),
      ),
    ).toBe(true);
  });

  it('Dada regra do override que a raiz não tem, Quando tira um arquivo, Então não endureceu', () => {
    expect(
      lintSoEndurecido(
        raiz({}, [override(['src/a.ts', 'src/b.ts'])]),
        raiz({}, [override(['src/b.ts'])]),
      ),
    ).toBe(false);
  });

  it('Dada raiz sem regras de lint, Quando tira um arquivo, Então não endureceu', () => {
    const sem = (ov: unknown) => JSON.stringify({ overrides: [ov] });
    expect(
      lintSoEndurecido(
        sem(override(['src/a.ts', 'src/b.ts'])),
        sem(override(['src/b.ts'])),
      ),
    ).toBe(false);
  });

  it('Dada opção não numérica igual na raiz e no override, Quando tira um arquivo, Então endureceu', () => {
    const r = regra({
      level: 'warn',
      options: { maxAllowedComplexity: 10, modo: 'x' },
    });
    const cima = regra({
      level: 'error',
      options: { maxAllowedComplexity: 10, modo: 'x' },
    });
    expect(
      lintSoEndurecido(
        raiz(cima, [override(['src/a.ts', 'src/b.ts'], r)]),
        raiz(cima, [override(['src/b.ts'], r)]),
      ),
    ).toBe(true);
  });

  it('Dada opção não numérica que a raiz não tem, Quando tira um arquivo, Então não endureceu', () => {
    const r = regra({
      level: 'warn',
      options: { maxAllowedComplexity: 10, modo: 'x' },
    });
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/b.ts'], r)]),
        raiz(regras, [override(['src/b.ts'], r)]),
      ),
    ).toBe(false);
  });

  it('Dada a raiz sem o limite numérico do override, Quando tira um arquivo, Então não endureceu', () => {
    const cima = regra({ level: 'error' });
    expect(
      lintSoEndurecido(
        raiz(cima, [override(['src/a.ts', 'src/b.ts'])]),
        raiz(cima, [override(['src/b.ts'])]),
      ),
    ).toBe(false);
  });

  it('Dado override só com regras ignoradas, Quando tira um arquivo, Então não endureceu', () => {
    const r = { recommended: 'warn' };
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/b.ts'], r)]),
        raiz(regras, [override(['src/b.ts'], r)]),
      ),
    ).toBe(false);
  });

  it.each([
    ['nulo', null],
    ['com regras inválidas', override(['outro.ts'], { a: 5 })],
    ['com includes em texto', override('src/**')],
  ])(
    'Dado override anterior %s, Quando tira um arquivo do seguinte, Então não endureceu',
    (_, anterior) => {
      expect(
        lintSoEndurecido(
          raiz(regras, [anterior, override(['src/a.ts', 'src/b.ts'])]),
          raiz(regras, [anterior, override(['src/b.ts'])]),
        ),
      ).toBe(false);
    },
  );

  it('Dado override anterior só com negação, Quando tira um arquivo do seguinte, Então endureceu', () => {
    const anterior = override(['!src/a.ts']);
    expect(
      lintSoEndurecido(
        raiz(regras, [anterior, override(['src/a.ts', 'src/b.ts'])]),
        raiz(regras, [anterior, override(['src/b.ts'])]),
      ),
    ).toBe(true);
  });

  it('Dado override anterior que pega uma das duas regras e o arquivo tirado, Quando julga, Então não endureceu', () => {
    const duas = {
      complexity: {
        noExcessiveCognitiveComplexity: {
          level: 'warn',
          options: { maxAllowedComplexity: 10 },
        },
        noExcessiveLinesPerFunction: {
          level: 'warn',
          options: { maxLines: 120 },
        },
      },
    };
    const cima = {
      complexity: {
        noExcessiveCognitiveComplexity: ERRO_COMPLEXIDADE,
        noExcessiveLinesPerFunction: {
          level: 'error',
          options: { maxLines: 120 },
        },
      },
    };
    const anterior = override(['src/a.ts']);
    expect(
      lintSoEndurecido(
        raiz(cima, [anterior, override(['src/a.ts', 'src/b.ts'], duas)]),
        raiz(cima, [anterior, override(['src/b.ts'], duas)]),
      ),
    ).toBe(false);
  });

  it('Dado override anterior que pega só um de dois arquivos tirados, Quando julga, Então não endureceu', () => {
    const anterior = override(['src/a.ts']);
    expect(
      lintSoEndurecido(
        raiz(regras, [
          anterior,
          override(['src/a.ts', 'src/c.ts', 'src/b.ts']),
        ]),
        raiz(regras, [anterior, override(['src/b.ts'])]),
      ),
    ).toBe(false);
  });

  it('Dado override anterior com dois padrões e só o segundo pega o arquivo, Quando julga, Então não endureceu', () => {
    const anterior = override(['src/x.ts', 'src/a.ts']);
    expect(
      lintSoEndurecido(
        raiz(regras, [anterior, override(['src/a.ts', 'src/b.ts'])]),
        raiz(regras, [anterior, override(['src/b.ts'])]),
      ),
    ).toBe(false);
  });

  it('Dado um caminho literal e um glob tirados juntos, Quando julga, Então não endureceu', () => {
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/*.ts', 'src/b.ts'])]),
        raiz(regras, [override(['src/b.ts'])]),
      ),
    ).toBe(false);
  });

  it('Dado includes com algo que não é texto, Quando tira um arquivo, Então não endureceu', () => {
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/b.ts', 7])]),
        raiz(regras, [override(['src/b.ts', 7])]),
      ),
    ).toBe(false);
  });

  it('Dado includes em texto no override, Quando muda, Então não endureceu', () => {
    expect(
      lintSoEndurecido(
        raiz(regras, [override('src/a.ts')]),
        raiz(regras, [override([])]),
      ),
    ).toBe(false);
  });

  it('Dado override virado nulo no HEAD, Quando julga, Então não endureceu', () => {
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/b.ts'])]),
        raiz(regras, [null]),
      ),
    ).toBe(false);
  });

  it('Dado string do HEAD com vírgula antes de colchete, Quando julga, Então não endureceu mesmo que a leitura bata', () => {
    const base = raiz(regras, [override(['src/a.ts', 'src/b.ts', 'x]'])]);
    const head = raiz(regras, [override(['src/b.ts', 'x,]'])]);
    expect(lintSoEndurecido(base, head)).toBe(false);
  });

  it('Dados BOM no início e BOM dentro de string, Quando tira um arquivo, Então só o do início é ignorado', () => {
    const base = `\uFEFF${raiz(regras, [override(['src/a.ts', 'src/b.ts', 'x\uFEFF'])])}`;
    const head = `\uFEFF${raiz(regras, [override(['src/b.ts', 'x\uFEFF'])])}`;
    expect(lintSoEndurecido(base, head)).toBe(true);
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/b.ts', 'x\uFEFF'])]),
        head.slice(1),
      ),
    ).toBe(true);
  });

  it.each([
    ['base que é lista', '[]', '{"overrides":[]}'],
    ['base e HEAD sem overrides', '{}', '{}'],
    ['base sem overrides', '{}', '{"overrides":[]}'],
    ['base nula', 'null', '{"overrides":[]}'],
    ['HEAD que é lista', '{"overrides":[]}', '[]'],
  ])('Dado %s, Quando julga, Então não endureceu', (_, base, head) => {
    expect(lintSoEndurecido(base, head)).toBe(false);
  });
});

describe('exceção por conteúdo · escolha do par', () => {
  const schemaPar = { arquivo: CAMINHO_DO_SCHEMA, base: SCHEMA, head: SCHEMA };
  it('Dados o par da recifragem e o schema pelo caminho real, Quando julga, Então dá a exceção com o detalhe', () => {
    expect(
      excecaoPorConteudo(ARQUIVO_RECIFRA, [
        schemaPar,
        { arquivo: ARQUIVO_RECIFRA, base: BASE, head: COM_FOTOS },
        {
          arquivo: `${DIR_PERSISTENCIA}drizzle/fotos.ts`,
          base: null,
          head: provaDe(COM_FOTOS),
        },
      ]),
    ).toEqual({
      regra: 'cifra-lista-acrescida',
      detalhe: 'só tabelas ou colunas novas na lista de recifragem (ADR-121)',
    });
  });

  it('Dado o biome depois de outro par, Quando julga, Então usa o par do biome e dá o detalhe', () => {
    const regras = regra(ERRO_COMPLEXIDADE);
    const biome = {
      arquivo: ARQUIVO_BIOME,
      base: raiz(regras, [override(['src/a.ts', 'src/b.ts'])]),
      head: raiz(regras, [override(['src/b.ts'])]),
    };
    expect(excecaoPorConteudo(ARQUIVO_BIOME, [schemaPar, biome])).toEqual({
      regra: 'lint-endurecido',
      detalhe:
        'só arquivos tirados de override de relaxamento do lint (ADR-121)',
    });
  });

  it('Dado conteúdo de recifragem válido no caminho do biome, Quando julga, Então não vale a exceção da recifragem', () => {
    expect(
      excecaoPorConteudo(ARQUIVO_BIOME, [
        schemaPar,
        { arquivo: ARQUIVO_BIOME, base: BASE, head: COM_FOTOS },
      ]),
    ).toBeNull();
  });
});

describe('exceção por conteúdo · achados da revisão do PR 1126', () => {
  const ASSINATURAS = [
    IMPORT_DRIZZLE,
    TABELA_NOTAS,
    "export const prescriptionSignatures = pgTable('prescription_signatures', { prescriptionId: text('prescription_id').primaryKey(), signedPdf: text('signed_pdf'), signerCertSubject: text('signer_cert_subject'), signerCertSerial: text('signer_cert_serial') });",
    '',
  ].join('\n');
  const entrada = (chave: string, colunas: string) => [
    '  {',
    "    name: 'prescription_signatures',",
    '    table: prescriptionSignatures,',
    `    key: prescriptionSignatures.${chave},`,
    `    columns: { ${colunas} },`,
    '  },',
  ];
  const head = (chave: string, colunas: string) =>
    recifra({
      imports: ['  prescriptionSignatures,'],
      lista: entrada(chave, colunas),
    });

  it('Dada a chave primária e a coluna com o próprio nome, Quando julga, Então desce de classe', () => {
    expect(
      acrescida(
        BASE,
        head(
          'prescriptionId',
          'signerCertSubject: prescriptionSignatures.signerCertSubject',
        ),
        ASSINATURAS,
      ),
    ).toBe(true);
  });

  it('Dada a chave do cursor numa coluna que pode ser nula, Quando julga, Então não desce de classe', () => {
    expect(
      acrescida(
        BASE,
        head(
          'signedPdf',
          'signerCertSubject: prescriptionSignatures.signerCertSubject',
        ),
        ASSINATURAS,
      ),
    ).toBe(false);
  });

  it('Dada a coluna mapeada para outro nome, Quando julga, Então não desce de classe', () => {
    expect(
      acrescida(
        BASE,
        head(
          'prescriptionId',
          'signerCertSerial: prescriptionSignatures.signerCertSubject',
        ),
        ASSINATURAS,
      ),
    ).toBe(false);
  });

  it('Dadas colunas no schema, Quando avalia a chave do cursor, Então só aceita a de chave primária única', () => {
    expect(
      chaveDeCursor(ASSINATURAS, 'prescriptionSignatures', 'prescriptionId'),
    ).toBe(true);
    expect(
      chaveDeCursor(ASSINATURAS, 'prescriptionSignatures', 'signedPdf'),
    ).toBe(false);
    expect(
      chaveDeCursor(ASSINATURAS, 'prescriptionSignatures', 'inexistente'),
    ).toBe(false);
    expect(chaveDeCursor(ASSINATURAS, 'fantasma', 'id')).toBe(false);
    expect(
      chaveDeCursor(
        'export const = ;',
        'prescriptionSignatures',
        'prescriptionId',
      ),
    ).toBe(false);
    const repetida = ASSINATURAS.replace(
      "signedPdf: text('signed_pdf')",
      "prescriptionId: text('x').primaryKey()",
    );
    expect(
      chaveDeCursor(repetida, 'prescriptionSignatures', 'prescriptionId'),
    ).toBe(false);
    const semObjeto = juntar([
      IMPORT_DRIZZLE,
      "export const t = pgTable('t', colunas);",
      '',
    ]);
    expect(chaveDeCursor(semObjeto, 't', 'id')).toBe(false);
    const abreviada = juntar([
      IMPORT_DRIZZLE,
      "export const t = pgTable('t', { id });",
      '',
    ]);
    expect(chaveDeCursor(abreviada, 't', 'id')).toBe(false);
    const depois = juntar([
      IMPORT_DRIZZLE,
      "export const t = pgTable('t', { id: text('id').primaryKey().notNull() });",
      '',
    ]);
    expect(chaveDeCursor(depois, 't', 'id')).toBe(true);
  });

  it('Dadas linhas novas, Quando lista as chaves, Então só lê a linha key exata', () => {
    expect(
      chavesNovas([
        '    key: t.id,',
        '    a: t.b,',
        'x    key: t.c,',
        '    key: t.d,x',
      ]),
    ).toEqual([['t', 'id']]);
  });

  it('Dada lista allow maior na raiz que no override, Quando tira um arquivo, Então não endureceu', () => {
    const cima = {
      suspicious: {
        noConsole: { level: 'error', options: { allow: ['log'] } },
      },
    };
    const r = {
      suspicious: { noConsole: { level: 'warn', options: { allow: [] } } },
    };
    expect(
      lintSoEndurecido(
        raiz(cima, [override(['src/a.ts', 'src/b.ts'], r)]),
        raiz(cima, [override(['src/b.ts'], r)]),
      ),
    ).toBe(false);
  });

  it('Dado JSON que quebra a retirada de comentários, Quando julga, Então não endureceu e não lança', () => {
    expect(lintSoEndurecido('{ /*', '{ /*')).toBe(false);
    expect(lintSoEndurecido('{}', '{ "a": "sem fim }')).toBe(false);
  });
});

describe('exceção por conteúdo · segunda revisão automática do PR 1126', () => {
  const regras = regra(ERRO_COMPLEXIDADE);
  const schemaPar = { arquivo: CAMINHO_DO_SCHEMA, base: SCHEMA, head: SCHEMA };

  it('Dada opção que só a raiz escreve, Quando tira um arquivo, Então não endureceu (o override usa o padrão do Biome)', () => {
    const r = regra({ level: 'warn', options: {} });
    expect(
      lintSoEndurecido(
        raiz(regras, [override(['src/a.ts', 'src/b.ts'], r)]),
        raiz(regras, [override(['src/b.ts'], r)]),
      ),
    ).toBe(false);
  });

  it('Dada opção que só o override escreve, Quando tira um arquivo, Então não endureceu (a raiz usa o padrão do Biome)', () => {
    const cima = regra({ level: 'error', options: {} });
    expect(
      lintSoEndurecido(
        raiz(cima, [override(['src/a.ts', 'src/b.ts'])]),
        raiz(cima, [override(['src/b.ts'])]),
      ),
    ).toBe(false);
  });

  it('Dada a mesma regra sem opções nos dois lados, Quando tira um arquivo, Então endureceu', () => {
    const cima = regra({ level: 'error', options: {} });
    const r = regra('warn');
    expect(
      lintSoEndurecido(
        raiz(cima, [override(['src/a.ts', 'src/b.ts'], r)]),
        raiz(cima, [override(['src/b.ts'], r)]),
      ),
    ).toBe(true);
  });

  it('Dado biome.json em que só um comentário mudou, Quando julga, Então não endureceu', () => {
    const corpo = raiz(regras, [override(['src/a.ts', 'src/b.ts'])]);
    expect(lintSoEndurecido(corpo, `// nota\n${corpo}`)).toBe(false);
    expect(lintSoEndurecido(corpo, corpo)).toBe(false);
  });

  it('Dado comentário de bloco entre dígitos, Quando julga, Então não lê um número colado', () => {
    const base = raiz(regras, [override(['src/a.ts', 'src/b.ts'])]);
    const head = raiz(regras, [override(['src/b.ts'])]).replace(
      '"maxAllowedComplexity": 10',
      '"maxAllowedComplexity": 1/* nota */0',
    );
    expect(head).toContain('1/* nota */0');
    expect(lintSoEndurecido(base, head)).toBe(false);
  });

  it('Dados comentários fora e dentro de string, Quando tira os comentários, Então só os de fora viram espaço', () => {
    expect(semComentarios('1/* a */0')).toBe('1 0');
    expect(semComentarios('{"a": "/* x */ // y"} // fim\n')).toBe(
      '{"a": "/* x */ // y"} \n',
    );
    expect(semComentarios('{"a": "\\" /* x */"}')).toBe('{"a": "\\" /* x */"}');
    expect(semComentarios('a // b')).toBe('a \n');
    expect(() => semComentarios('{ /* sem fim')).toThrow('comentário sem fim');
  });

  it('Dado o mesmo conteúdo dos dois lados (só o modo do arquivo mudou), Quando julga, Então segue classe 3', () => {
    const corpo = raiz(regras, [override(['src/a.ts', 'src/b.ts'])]);
    expect(
      excecaoPorConteudo(ARQUIVO_BIOME, [
        schemaPar,
        { arquivo: ARQUIVO_BIOME, base: corpo, head: corpo },
      ]),
    ).toBeNull();
    expect(
      excecaoPorConteudo(ARQUIVO_RECIFRA, [
        schemaPar,
        { arquivo: ARQUIVO_RECIFRA, base: BASE, head: BASE },
      ]),
    ).toBeNull();
    expect(acrescida(BASE, BASE, SCHEMA)).toBe(false);
  });

  it('Dado HEAD que troca um caminho com BOM dentro da string pelo mesmo sem BOM, Quando julga, Então não endureceu', () => {
    const base = raiz(regras, [override(['src/a.ts', 'src/b.ts', 'x\uFEFF'])]);
    const head = raiz(regras, [override(['src/b.ts', 'x'])]);
    expect(lintSoEndurecido(base, head)).toBe(false);
  });
});

describe('exceção por conteúdo · prova de que a coluna nova já é lida decifrada', () => {
  const repositorio = (corpo: string) =>
    [
      "import { prescriptionSignatures } from './schema';",
      'type Linha = typeof prescriptionSignatures.$inferSelect;',
      'export class R {',
      corpo,
      '}',
      '',
    ].join('\n');
  const TABELAS = ['prescriptionSignatures', 'nursingPrescriptions'];
  it.each([
    [
      'decrypt da coluna',
      '  a(row: Linha) { return this.cipher.decrypt(row.signedPdf); }',
      true,
    ],
    [
      'decryptNullable da coluna',
      '  a(row: Linha) { return this.cipher.decryptNullable(row.signedPdf); }',
      true,
    ],
    [
      'chamada quebrada em linhas',
      '  a(row: Linha) {\n    return this.cipher.decrypt(\n      row.signedPdf,\n    );\n  }',
      true,
    ],
    [
      'decrypt de outra coluna',
      '  a(row: Linha) { return this.cipher.decrypt(row.signedPdfSha256); }',
      false,
    ],
    [
      'encrypt da coluna',
      '  a(row: Linha) { return this.cipher.encrypt(row.signedPdf); }',
      false,
    ],
    [
      'decrypt só em comentário',
      '  // this.cipher.decrypt(row.signedPdf)\n  a(_: Linha) {}',
      false,
    ],
    [
      'decrypt só em string',
      "  a(_: Linha) { return 'this.cipher.decrypt(row.signedPdf)'; }",
      false,
    ],
    [
      'decrypt de função solta',
      '  a(row: Linha) { return decrypt(row.signedPdf); }',
      false,
    ],
    [
      'decrypt de um nome solto',
      '  a(signedPdf: Linha) { return this.cipher.decrypt(signedPdf); }',
      false,
    ],
    [
      'decrypt sem argumento',
      '  a(_: Linha) { return this.cipher.decrypt(); }',
      false,
    ],
    [
      'decrypt de elemento por índice',
      "  a(row: Linha) { return this.cipher.decrypt(row['signedPdf']); }",
      false,
    ],
    [
      'decrypt da coluna como segundo argumento',
      '  a(row: Linha) { return this.cipher.decrypt(x, row.signedPdf); }',
      false,
    ],
  ])(
    'Dado repositório com %s, Quando procura a prova, Então devolve %s',
    (_, corpo, esperado) => {
      expect(
        lidaDecifrada(
          [repositorio(corpo)],
          'prescriptionSignatures',
          'signedPdf',
          TABELAS,
        ),
      ).toBe(esperado);
    },
  );

  it('Dada a leitura decifrada em arquivo que não cita a tabela, Quando procura a prova, Então não vale', () => {
    const outro = 'export const a = (row) => cipher.decrypt(row.signedPdf);\n';
    expect(
      lidaDecifrada([outro], 'prescriptionSignatures', 'signedPdf', TABELAS),
    ).toBe(false);
    const comTabela = repositorio('  a(_: Linha) {}');
    expect(
      lidaDecifrada(
        [outro, comTabela],
        'prescriptionSignatures',
        'signedPdf',
        TABELAS,
      ),
    ).toBe(false);
    expect(
      lidaDecifrada([], 'prescriptionSignatures', 'signedPdf', TABELAS),
    ).toBe(false);
  });

  it('Dada a tabela citada só em comentário, Quando procura a prova, Então não vale', () => {
    const fonte =
      '// prescriptionSignatures\nexport const a = (row) => cipher.decrypt(row.signedPdf);\n';
    expect(
      lidaDecifrada([fonte], 'prescriptionSignatures', 'signedPdf', TABELAS),
    ).toBe(false);
  });

  describe('a leitura decifrada é da própria tabela (revisão automática do PR 1126)', () => {
    const prova = (fonte: string, coluna = 'signedPdf') =>
      lidaDecifrada([fonte], 'prescriptionSignatures', coluna, TABELAS);
    const cabeca =
      "import { nursingPrescriptions, prescriptionSignatures } from './schema';\n";

    it('Dado o decrypt no método de outra tabela e a tabela citada em outro método, Quando procura a prova, Então não vale', () => {
      const fonte = `${cabeca}export class R {
  a(row: typeof nursingPrescriptions.$inferSelect) { return this.cipher.decrypt(row.signedPdf); }
  b() { return this.db.select().from(prescriptionSignatures); }
}
`;
      expect(prova(fonte)).toBe(false);
    });

    it('Dado o decrypt numa função que cita as duas tabelas, Quando procura a prova, Então não vale', () => {
      const fonte = `${cabeca}export async function a(db, cipher) {
  const rows = await db.select().from(prescriptionSignatures).innerJoin(nursingPrescriptions, x);
  return rows.map((row) => cipher.decrypt(row.signedPdf));
}
`;
      expect(prova(fonte)).toBe(false);
    });

    it('Dada a projeção que dá o nome da coluna a outra coluna, Quando procura a prova, Então não vale', () => {
      const comApelido = (
        valor: string,
      ) => `${cabeca}export async function a(db, cipher) {
  const [row] = await db.select({ signedPdf: ${valor} }).from(prescriptionSignatures);
  return cipher.decrypt(row.signedPdf);
}
`;
      expect(
        prova(comApelido('prescriptionSignatures.signerCertSubject')),
      ).toBe(false);
      expect(prova(comApelido('nursingPrescriptions.signedPdf'))).toBe(false);
      expect(prova(comApelido('prescriptionSignatures.signedPdf'))).toBe(true);
      expect(prova(comApelido('outro.signerCertSubject'))).toBe(true);
    });

    it('Dado o padrão real da retenção (apelido `subject` num join de duas tabelas), Quando procura a prova de uma coluna `subject`, Então não vale', () => {
      const fonte = `${cabeca}export async function apagar(tx, cipher) {
  const rows = await tx
    .select({ subject: prescriptionSignatures.signerCertSubject })
    .from(prescriptionSignatures)
    .innerJoin(nursingPrescriptions, eq(nursingPrescriptions.id, prescriptionSignatures.prescriptionId));
  for (const row of rows) cipher.decrypt(row.subject);
}
`;
      expect(prova(fonte, 'subject')).toBe(false);
    });

    it.each([
      [
        'type do topo que cita só a tabela',
        'type L = typeof prescriptionSignatures.$inferSelect;',
        true,
      ],
      [
        'interface do topo que cita só a tabela',
        'interface L { a: typeof prescriptionSignatures.$inferSelect }',
        true,
      ],
      [
        'type do topo que cita as duas tabelas',
        'type L = typeof prescriptionSignatures.$inferSelect & typeof nursingPrescriptions.$inferSelect;',
        false,
      ],
      [
        'type do topo que não cita tabela',
        'type L = { signedPdf: string };',
        false,
      ],
    ])(
      'Dado o método tipado por %s, Quando procura a prova, Então devolve %s',
      (_, tipo, esperado) => {
        const fonte = `${cabeca}${tipo}\nexport class R {\n  a(row: L) { return this.cipher.decrypt(row.signedPdf); }\n}\n`;
        expect(prova(fonte)).toBe(esperado);
      },
    );

    it('Dada a função de seta no topo tipada pela tabela, Quando procura a prova, Então vale', () => {
      const fonte = `${cabeca}export const ler = (row: typeof prescriptionSignatures.$inferSelect) => cipher.decrypt(row.signedPdf);\n`;
      expect(prova(fonte)).toBe(true);
      expect(
        lidaDecifrada([fonte], 'prescriptionSignatures', 'signedPdf', []),
      ).toBe(true);
    });

    it('Dadas duas tabelas e uma coluna qualquer, Quando o decrypt só está na unidade da outra, Então nunca vale', () => {
      const nomes = ['woundPhotos', 'carePlans', 'anamneses', 'evolutionNotes'];
      for (const t of nomes)
        for (const u of nomes) {
          if (t === u) continue;
          for (const c of ['notes', 'content', 'goals']) {
            const fonte = `export class R {\n  a(row: typeof ${u}.$inferSelect) { return this.cipher.decrypt(row.${c}); }\n  b() { return ${t}; }\n}\n`;
            expect(lidaDecifrada([fonte], t, c, nomes)).toBe(false);
            expect(lidaDecifrada([fonte], u, c, nomes)).toBe(true);
          }
        }
    });

    it('Dado um schema, Quando lista as tabelas, Então devolve só as de pgTable', () => {
      const schema = [
        "import { pgTable, text } from 'drizzle-orm/pg-core';",
        "export const a = pgTable('a', { x: text('x') });",
        "export const b = pgTable('b', {}), c = outra('c');",
        "const d = pgTable('d', {});",
        'export const e = 1;',
        "export function f() { return pgTable('f', {}); }",
        '',
      ].join('\n');
      expect(tabelasDoSchema(schema)).toEqual(['a', 'b', 'd']);
      expect(tabelasDoSchema(null)).toEqual([]);
      expect(tabelasDoSchema('export const = ;')).toEqual([]);
    });
  });

  it.each([
    ['src/infrastructure/persistence/drizzle/drizzle-x-repository.ts', true],
    ['src/infrastructure/persistence/x.ts', true],
    ['src/infrastructure/persistence/drizzle/x.test.ts', false],
    ['src/infrastructure/persistence/drizzle/x.tsx', false],
    ['src/infrastructure/persistence/drizzle/x.ts.txt', false],
    [
      'src/infrastructure/persistence/drizzle/reencrypt-clinical-data.ts',
      false,
    ],
    ['src/infrastructure/persistence/drizzle/schema.ts', false],
    ['src/lib/x.ts', false],
    ['x/src/infrastructure/persistence/x.ts', false],
  ])(
    'Dado o caminho %s, Quando decide se é fonte da prova, Então devolve %s',
    (arquivo, esperado) => {
      expect(ehFonteDePersistencia(arquivo)).toBe(esperado);
    },
  );

  it('Dada a prova só fora da persistência, na recifragem ou apagada, Quando julga a lista, Então segue classe 3', () => {
    const schemaPar = {
      arquivo: CAMINHO_DO_SCHEMA,
      base: SCHEMA,
      head: SCHEMA,
    };
    const lista = { arquivo: ARQUIVO_RECIFRA, base: BASE, head: COM_FOTOS };
    const prova = provaDe(COM_FOTOS);
    const julgar = (
      extra: { arquivo: string; base: string | null; head: string | null }[],
    ) => excecaoPorConteudo(ARQUIVO_RECIFRA, [schemaPar, lista, ...extra]);
    expect(julgar([])).toBeNull();
    expect(
      julgar([{ arquivo: 'src/lib/fotos.ts', base: null, head: prova }]),
    ).toBeNull();
    expect(
      julgar([
        {
          arquivo: `${DIR_PERSISTENCIA}drizzle/fotos.ts`,
          base: prova,
          head: null,
        },
      ]),
    ).toBeNull();
    expect(
      julgar([
        {
          arquivo: `${DIR_PERSISTENCIA}drizzle/fotos.ts`,
          base: null,
          head: prova,
        },
      ]),
    ).not.toBeNull();
  });
});
