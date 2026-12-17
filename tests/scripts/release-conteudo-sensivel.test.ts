import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { classificarRisco } from '../../scripts/release/classificar-risco-lib';
import {
  ARQUIVO_BIOME,
  ARQUIVO_RECIFRA,
  ARQUIVO_SCHEMA,
  ARQUIVOS_COM_EXCECAO,
  CAMINHO_LITERAL,
  colunaCifravel,
  colunasNovas,
  diretivas,
  entradasDaLista,
  excecaoPorConteudo,
  globPodeCasar,
  linhasInseridas,
  lintSoEndurecido,
  listaDeCifraSoAcrescida,
  overrideDeRelaxamento,
  regrasDe,
  tabelaSqlNoSchema,
  tabelasCitadas,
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

const fixture = (nome: string) =>
  readFileSync(
    path.join(import.meta.dirname, 'fixtures/conteudo-sensivel', nome),
    'utf8',
  );
const RECIFRA_BASE = fixture('recifra-pr1119-base.ts.txt');
const RECIFRA_HEAD = fixture('recifra-pr1119-head.ts.txt');
const SCHEMA = fixture('schema-pr1119-head.ts.txt');
const CAMINHO_REPOSITORIO =
  'src/infrastructure/persistence/drizzle/drizzle-prescription-signature-repository.ts';
const REPOSITORIO = fixture('repositorio-assinatura-pr1119.ts.txt');
/** A lista do PR 1119 com uma coluna em texto puro a mais: o hash do PDF da receita assinada. */
const COM_HASH_DO_PDF = RECIFRA_HEAD.replace(
  '      signerCertSubject: prescriptionSignatures.signerCertSubject,\n',
  '      signerCertSubject: prescriptionSignatures.signerCertSubject,\n      signedPdfSha256: prescriptionSignatures.signedPdfSha256,\n',
);
/** Schema com a tabela clínica fictícia das entradas novas dos testes. */
const SCHEMA_COM_FOTOS = `${SCHEMA}\nexport const woundPhotos = pgTable(\n  'wound_photos',\n  { id: uuid('id').primaryKey(), caption: text('caption') },\n);\n`;
/** Schema mínimo para as propriedades de muitas sementes: só o que a entrada nova cita (ler o real 200 vezes é lento). */
const SCHEMA_MINIMO =
  "import { pgTable, text, uuid } from 'drizzle-orm/pg-core';\nexport const woundPhotos = pgTable(\n  'wound_photos',\n  { id: uuid('id').primaryKey(), caption: text('caption') },\n);\n";
const BIOME_BASE = fixture('biome-pr1116-base.json.txt');
const BIOME_HEAD = fixture('biome-pr1116-head.json.txt');

/** PRNG determinístico (mulberry32): mesma semente, mesmos casos; a falha diz a semente. */
function prng(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEMENTES = Array.from({ length: 200 }, (_, i) => i + 1);

const linhas = (t: string) => t.split('\n');
const juntar = (l: string[]) => l.join('\n');
const inserir = (texto: string, antesDe: string, novas: string[]) => {
  const l = linhas(texto);
  const i = l.indexOf(antesDe);
  if (i < 0) throw new Error(`âncora ausente: ${antesDe}`);
  l.splice(i, 0, ...novas);
  return juntar(l);
};
const FIM_DA_LISTA = '];';
const FIM_DO_IMPORT = "} from './schema';";
const ENTRADA_NOVA = [
  '  {',
  "    name: 'wound_photos',",
  '    table: woundPhotos,',
  '    key: woundPhotos.id,',
  '    columns: { caption: woundPhotos.caption },',
  '  },',
];

describe('exceção por conteúdo · lista de recifragem (ADR-121)', () => {
  it('Dado o diff real da PR 1119 (tabela nova na lista), Quando julga, Então a lista foi só acrescida', () => {
    expect(acrescida(RECIFRA_BASE, RECIFRA_HEAD, SCHEMA_COM_FOTOS)).toBe(true);
  });

  it('Dado o diff real da PR 995 (mudou a lógica da recifragem), Quando julga, Então não desce de classe', () => {
    expect(
      acrescida(
        fixture('recifra-pr995-base.ts.txt'),
        fixture('recifra-pr995-head.ts.txt'),
        SCHEMA_COM_FOTOS,
      ),
    ).toBe(false);
  });

  it('Dado o mesmo diff ao contrário (tabela tirada da lista), Quando julga, Então não desce de classe', () => {
    expect(acrescida(RECIFRA_HEAD, RECIFRA_BASE, SCHEMA_COM_FOTOS)).toBe(false);
  });

  it('Dado entrada nova em bloco, com coluna inline e comentário, Quando julga, Então aceita', () => {
    const head = inserir(
      inserir(RECIFRA_BASE, FIM_DA_LISTA, ENTRADA_NOVA),
      FIM_DO_IMPORT,
      ['  woundPhotos,'],
    );
    expect(acrescida(RECIFRA_BASE, head, SCHEMA_COM_FOTOS)).toBe(true);
  });

  it.each([
    [
      'tabela de identidade',
      ['  {', "    name: 'user_accounts',", '    table: userAccounts,', '  },'],
    ],
    ['coluna de token', ['    columns: { value: authTokens.tokenHash },']],
    ['tabela de auditoria', ['    table: auditEvents,']],
    ['expressão no lugar de coluna', ['    columns: { x: sql`now()` },']],
    ['chamada de função', ['    key: pick(patients.id),']],
    ['espalhamento', ['  ...OUTRAS,']],
    ['comentário de bloco', ['  /* x */']],
  ])(
    'Dado linha nova com %s na lista, Quando julga, Então não desce de classe',
    (_, novas) => {
      expect(
        acrescida(
          RECIFRA_BASE,
          inserir(RECIFRA_BASE, FIM_DA_LISTA, novas),
          SCHEMA_COM_FOTOS,
        ),
      ).toBe(false);
    },
  );

  it.each([
    ['import renomeado', '  userAccounts as notes,'],
    ['import de identidade', '  authTokens,'],
    ['dois nomes numa linha', '  a, b,'],
  ])(
    'Dado %s no import de ./schema, Quando julga, Então não desce de classe',
    (_, nova) => {
      expect(
        acrescida(
          RECIFRA_BASE,
          inserir(RECIFRA_BASE, FIM_DO_IMPORT, [nova]),
          SCHEMA_COM_FOTOS,
        ),
      ).toBe(false);
    },
  );

  it('Dado linha nova fora do import e da lista, Quando julga, Então não desce de classe', () => {
    const head = inserir(RECIFRA_BASE, 'const BATCH_SIZE = 200;', [
      '// só um comentário',
    ]);
    expect(acrescida(RECIFRA_BASE, head, SCHEMA_COM_FOTOS)).toBe(false);
  });

  it('Dado import novo de outro módulo, Quando julga, Então não desce de classe', () => {
    const head = inserir(RECIFRA_BASE, 'import {', ["import { x } from 'y';"]);
    expect(acrescida(RECIFRA_BASE, head, SCHEMA_COM_FOTOS)).toBe(false);
  });

  it('Dado arquivo sem a lista ou sem o import de ./schema, Quando julga, Então não desce de classe', () => {
    const semLista = RECIFRA_BASE.replace(
      'export const CIPHERED_TABLES',
      'export const OUTRA',
    );
    const semImport = RECIFRA_BASE.replace(FIM_DO_IMPORT, "} from './outro';");
    expect(acrescida(semLista, semLista, SCHEMA_COM_FOTOS)).toBe(false);
    expect(acrescida(semImport, semImport, SCHEMA_COM_FOTOS)).toBe(false);
    expect(acrescida(RECIFRA_BASE, semLista, SCHEMA_COM_FOTOS)).toBe(false);
  });

  it('Dado a lista antes do import, Quando julga, Então não desce de classe', () => {
    const l = linhas(RECIFRA_BASE);
    const ini = l.indexOf(
      'export const CIPHERED_TABLES: readonly CipheredTable[] = [',
    );
    const fim = l.indexOf(FIM_DA_LISTA, ini);
    const lista = l.splice(ini, fim - ini + 1);
    l.unshift(...lista);
    const invertido = juntar(l);
    expect(acrescida(invertido, invertido, SCHEMA_COM_FOTOS)).toBe(false);
  });

  it('Propriedade: apagar qualquer linha do arquivo nunca desce de classe', () => {
    for (const semente of SEMENTES) {
      const l = linhas(RECIFRA_HEAD);
      const i = Math.floor(prng(semente)() * l.length);
      l.splice(i, 1);
      expect(
        acrescida(RECIFRA_HEAD, juntar(l), SCHEMA_COM_FOTOS),
        `semente ${semente}, linha ${i}`,
      ).toBe(false);
    }
  });

  it('Propriedade: mudar qualquer linha do arquivo nunca desce de classe', () => {
    for (const semente of SEMENTES) {
      const r = prng(semente);
      const l = linhas(RECIFRA_HEAD);
      const i = Math.floor(r() * l.length);
      const pos = Math.floor(r() * ((l[i] ?? '').length + 1));
      l[i] = `${(l[i] ?? '').slice(0, pos)}x${(l[i] ?? '').slice(pos)}`;
      expect(
        acrescida(RECIFRA_HEAD, juntar(l), SCHEMA_COM_FOTOS),
        `semente ${semente}, linha ${i}`,
      ).toBe(false);
    }
  });

  it('Propriedade: entradas novas entre itens aleatórios da lista são aceitas', () => {
    const l = linhas(RECIFRA_BASE);
    const ini = l.indexOf(
      'export const CIPHERED_TABLES: readonly CipheredTable[] = [',
    );
    const fim = l.indexOf(FIM_DA_LISTA, ini);
    const fronteiras = [ini + 1];
    for (let j = ini + 1; j < fim; j++)
      if (l[j] === '  },') fronteiras.push(j + 1);
    expect(fronteiras.length).toBeGreaterThan(5);
    for (const semente of SEMENTES) {
      const r = prng(semente);
      const head = [...l];
      const onde = fronteiras[Math.floor(r() * fronteiras.length)] ?? ini + 1;
      head.splice(onde, 0, ...ENTRADA_NOVA);
      expect(
        acrescida(RECIFRA_BASE, juntar(head), SCHEMA_MINIMO),
        `semente ${semente}`,
      ).toBe(true);
    }
  });
});

describe('exceção por conteúdo · linhas inseridas', () => {
  it('Dado base subsequência do head, Quando compara, Então devolve só as novas', () => {
    expect(linhasInseridas(['a', 'c'], ['a', 'b', 'c', 'd'])).toEqual([
      'b',
      'd',
    ]);
    expect(linhasInseridas([], ['a'])).toEqual(['a']);
    expect(linhasInseridas(['a'], ['a'])).toEqual([]);
  });

  it('Dado linha da base que sumiu ou mudou de ordem, Quando compara, Então null', () => {
    expect(linhasInseridas(['a', 'b'], ['a'])).toBeNull();
    expect(linhasInseridas(['a', 'b'], ['b', 'a'])).toBeNull();
    expect(linhasInseridas(['a'], [])).toBeNull();
  });
});

const biome = (overrides: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify(
    {
      linter: {
        enabled: true,
        rules: {
          complexity: {
            noExcessiveCognitiveComplexity: {
              level: 'error',
              options: { maxAllowedComplexity: 10 },
            },
          },
        },
      },
      ...extra,
      overrides,
    },
    null,
    2,
  );
const frouxo = (includes: string[]) => ({
  includes,
  linter: {
    rules: {
      complexity: {
        noExcessiveCognitiveComplexity: {
          level: 'warn',
          options: { maxAllowedComplexity: 10 },
        },
      },
    },
  },
});
const estrito = (includes: string[]) => ({
  includes,
  linter: {
    rules: {
      complexity: {
        noExcessiveLinesPerFunction: {
          level: 'error',
          options: { maxLines: 320 },
        },
      },
    },
  },
});

describe('exceção por conteúdo · lint endurecido no biome.json (ADR-121)', () => {
  it('Dado o diff real da PR 1116 (arquivos saíram da exceção de complexidade), Quando julga, Então só endureceu', () => {
    expect(lintSoEndurecido(BIOME_BASE, BIOME_HEAD)).toBe(true);
  });

  it('Dado o mesmo diff ao contrário (arquivos entraram na exceção), Quando julga, Então não desce de classe', () => {
    expect(lintSoEndurecido(BIOME_HEAD, BIOME_BASE)).toBe(false);
  });

  it('Dado override de relaxamento com regra off, Quando reconhece, Então é de relaxamento', () => {
    expect(overrideDeRelaxamento(frouxo(['a']))).toBe(true);
    expect(
      overrideDeRelaxamento({
        includes: ['a'],
        linter: { rules: { style: { noX: 'off' } } },
      }),
    ).toBe(true);
    expect(
      overrideDeRelaxamento({
        includes: ['a'],
        linter: { rules: { recommended: false, a: { enabled: false } } },
      }),
    ).toBe(true);
  });

  it.each([
    ['com regra em error', estrito(['a'])],
    [
      'com enabled true',
      {
        includes: ['a'],
        linter: { rules: { a: { enabled: true, level: 'warn' } } },
      },
    ],
    ['sem regra nenhuma', { includes: ['a'], linter: { rules: {} } }],
    [
      'com outra chave além de includes e linter',
      { ...frouxo(['a']), formatter: { enabled: false } },
    ],
    [
      'com linter além de rules',
      { includes: ['a'], linter: { enabled: true, rules: { a: 'off' } } },
    ],
    ['que não é objeto', ['a']],
  ])(
    'Dado override %s, Quando reconhece, Então não é de relaxamento',
    (_, o) => {
      expect(overrideDeRelaxamento(o)).toBe(false);
    },
  );

  it('Dado arquivo tirado de override de relaxamento, Quando julga, Então só endureceu', () => {
    expect(
      lintSoEndurecido(
        biome([frouxo(['a.ts', 'b.ts', 'c.ts'])]),
        biome([frouxo(['a.ts', 'c.ts'])]),
      ),
    ).toBe(true);
  });

  it.each([
    ['arquivo novo na exceção', [frouxo(['a.ts'])], [frouxo(['a.ts', 'b.ts'])]],
    [
      'negação tirada da exceção',
      [frouxo(['src/**', '!src/a.ts'])],
      [frouxo(['src/**'])],
    ],
    [
      'exceção só com negação',
      [frouxo(['a.ts', '!b.ts'])],
      [frouxo(['!b.ts'])],
    ],
    ['exceção esvaziada', [frouxo(['a.ts'])], [frouxo([])]],
    ['ordem trocada', [frouxo(['a.ts', 'b.ts'])], [frouxo(['b.ts', 'a.ts'])]],
    [
      'override inteiro apagado',
      [frouxo(['a.ts']), estrito(['b.ts'])],
      [estrito(['b.ts'])],
    ],
    [
      'arquivo tirado de override estrito',
      [estrito(['a.ts', 'b.ts'])],
      [estrito(['a.ts'])],
    ],
    [
      'nível afrouxado',
      [frouxo(['a.ts'])],
      [
        {
          ...frouxo(['a.ts']),
          linter: {
            rules: { complexity: { noExcessiveCognitiveComplexity: 'off' } },
          },
        },
      ],
    ],
    ['override novo', [frouxo(['a.ts'])], [frouxo(['a.ts']), frouxo(['b.ts'])]],
  ])('Dado %s, Quando julga, Então não desce de classe', (_, antes, depois) => {
    expect(lintSoEndurecido(biome(antes), biome(depois))).toBe(false);
  });

  it('Dado mudança fora dos overrides junto com o endurecimento, Quando julga, Então não desce de classe', () => {
    const base = biome([frouxo(['a.ts', 'b.ts'])]);
    const head = biome([frouxo(['a.ts'])], { linter: { enabled: false } });
    expect(lintSoEndurecido(base, head)).toBe(false);
  });

  it('Dado JSON ilegível ou sem overrides, Quando julga, Então não desce de classe', () => {
    expect(lintSoEndurecido('{', biome([]))).toBe(false);
    expect(lintSoEndurecido(biome([]), '{')).toBe(false);
    expect(lintSoEndurecido('{}', '{}')).toBe(false);
    expect(lintSoEndurecido('[]', '[]')).toBe(false);
  });

  it('Dado BOM e comentários (biome.json é JSONC), Quando julga, Então lê normalmente', () => {
    const base = `﻿// lint\n${biome([frouxo(['a.ts', 'b.ts'])])}`;
    expect(lintSoEndurecido(base, biome([frouxo(['a.ts'])]))).toBe(true);
  });

  it('Propriedade: tirar arquivos positivos de overrides de relaxamento sempre é endurecer', () => {
    const base = JSON.parse(BIOME_BASE) as {
      overrides: { includes: string[] }[];
    };
    for (const semente of SEMENTES) {
      const r = prng(semente);
      const head = structuredClone(base);
      for (const [i, o] of head.overrides.entries()) {
        if (!overrideDeRelaxamento(base.overrides[i])) continue;
        const positivas = o.includes.filter((e) => !e.startsWith('!'));
        const manter = positivas[Math.floor(r() * positivas.length)];
        o.includes = o.includes.filter(
          (e) => e.startsWith('!') || e === manter || r() < 0.5,
        );
      }
      expect(
        lintSoEndurecido(BIOME_BASE, JSON.stringify(head, null, 2)),
        `semente ${semente}`,
      ).toBe(true);
    }
  });

  it('Propriedade: pôr qualquer arquivo novo em qualquer override nunca desce de classe', () => {
    const base = JSON.parse(BIOME_BASE) as {
      overrides: { includes: string[] }[];
    };
    for (const semente of SEMENTES) {
      const r = prng(semente);
      const head = structuredClone(base);
      const o = head.overrides[Math.floor(r() * head.overrides.length)];
      if (!o) continue;
      o.includes.splice(
        Math.floor(r() * (o.includes.length + 1)),
        0,
        `src/novo-${semente}.ts`,
      );
      expect(
        lintSoEndurecido(BIOME_BASE, JSON.stringify(head, null, 2)),
        `semente ${semente}`,
      ).toBe(false);
    }
  });
});

describe('exceção por conteúdo · na classificação', () => {
  const entrada = (
    arquivos: string[],
    conteudos?: { arquivo: string; base: string | null; head: string | null }[],
  ) =>
    classificarRisco({
      arquivos,
      migracao: null,
      pacotesAlterados: [],
      scriptsAlterados: [],
      conteudos,
    });

  it('Dado só a lista de recifragem acrescida, Quando classifica, Então classe 1 sem aprovação humana', () => {
    const r = entrada(
      [ARQUIVO_RECIFRA],
      [
        { arquivo: ARQUIVO_RECIFRA, base: RECIFRA_BASE, head: RECIFRA_HEAD },
        { arquivo: ARQUIVO_SCHEMA, base: null, head: SCHEMA },
        { arquivo: CAMINHO_REPOSITORIO, base: null, head: REPOSITORIO },
      ],
    );
    expect(r).toMatchObject({ classe: 1, aprovacaoHumana: false });
    expect(r.motivos).toContainEqual(
      expect.objectContaining({
        regra: 'cifra-lista-acrescida',
        arquivo: ARQUIVO_RECIFRA,
      }),
    );
  });

  it('Dada a lista do PR 1119 com o hash do PDF da receita, que é texto puro, Quando classifica, Então classe 3', () => {
    expect(COM_HASH_DO_PDF).toContain(
      'signedPdfSha256: prescriptionSignatures.signedPdfSha256',
    );
    const r = entrada(
      [ARQUIVO_RECIFRA],
      [
        { arquivo: ARQUIVO_RECIFRA, base: RECIFRA_BASE, head: COM_HASH_DO_PDF },
        { arquivo: ARQUIVO_SCHEMA, base: null, head: SCHEMA },
        { arquivo: CAMINHO_REPOSITORIO, base: null, head: REPOSITORIO },
      ],
    );
    expect(r).toMatchObject({ classe: 3, aprovacaoHumana: true });
  });

  it('Dada a lista do PR 1119 sem os arquivos de persistência, Quando classifica, Então classe 3 (sem prova de cifra)', () => {
    const r = entrada(
      [ARQUIVO_RECIFRA],
      [
        { arquivo: ARQUIVO_RECIFRA, base: RECIFRA_BASE, head: RECIFRA_HEAD },
        { arquivo: ARQUIVO_SCHEMA, base: null, head: SCHEMA },
      ],
    );
    expect(r).toMatchObject({ classe: 3, aprovacaoHumana: true });
  });

  it('Dado só o biome.json endurecido, Quando classifica, Então classe 1 sem aprovação humana', () => {
    const r = entrada(
      [ARQUIVO_BIOME],
      [{ arquivo: ARQUIVO_BIOME, base: BIOME_BASE, head: BIOME_HEAD }],
    );
    expect(r).toMatchObject({ classe: 1, aprovacaoHumana: false });
    expect(r.motivos).toContainEqual(
      expect.objectContaining({ regra: 'lint-endurecido' }),
    );
  });

  it('Dado lista acrescida e outro caminho sensível no mesmo diff, Quando classifica, Então continua classe 3', () => {
    const r = entrada(
      [ARQUIVO_RECIFRA, 'src/lib/auth/session.ts'],
      [
        { arquivo: ARQUIVO_RECIFRA, base: RECIFRA_BASE, head: RECIFRA_HEAD },
        { arquivo: ARQUIVO_SCHEMA, base: null, head: SCHEMA },
      ],
    );
    expect(r).toMatchObject({ classe: 3, aprovacaoHumana: true });
  });

  it.each([
    ['sem conteúdo', undefined],
    [
      'base ausente',
      [{ arquivo: ARQUIVO_RECIFRA, base: null, head: RECIFRA_HEAD }],
    ],
    [
      'head ausente (arquivo apagado)',
      [{ arquivo: ARQUIVO_RECIFRA, base: RECIFRA_BASE, head: null }],
    ],
    [
      'par de outro arquivo',
      [{ arquivo: ARQUIVO_BIOME, base: RECIFRA_BASE, head: RECIFRA_HEAD }],
    ],
  ])(
    'Dado %s, Quando classifica a lista de recifragem, Então falha fechada na classe 3',
    (_, conteudos) => {
      expect(entrada([ARQUIVO_RECIFRA], conteudos)).toMatchObject({
        classe: 3,
        aprovacaoHumana: true,
      });
    },
  );

  it('Dado o conteúdo da recifragem num caminho sensível sem exceção, Quando classifica, Então continua classe 3', () => {
    const outro = 'src/lib/data-cipher.ts';
    expect(
      entrada(
        [outro],
        [{ arquivo: outro, base: RECIFRA_BASE, head: RECIFRA_HEAD }],
      ),
    ).toMatchObject({ classe: 3 });
    expect(
      excecaoPorConteudo(outro, [
        { arquivo: outro, base: RECIFRA_BASE, head: RECIFRA_HEAD },
      ]),
    ).toBeNull();
  });

  it('Dado o conteúdo do biome no stryker.config.json, Quando classifica, Então continua classe 3', () => {
    const outro = 'stryker.config.json';
    expect(
      entrada(
        [outro],
        [{ arquivo: outro, base: BIOME_BASE, head: BIOME_HEAD }],
      ),
    ).toMatchObject({ classe: 3 });
  });

  it('Dado os caminhos com exceção, Quando lista, Então são só a recifragem e o biome.json', () => {
    expect(ARQUIVOS_COM_EXCECAO).toEqual([ARQUIVO_RECIFRA, ARQUIVO_BIOME]);
  });
});

describe('exceção por conteúdo · brechas achadas na revisão (ADR-121)', () => {
  const ENTRADA_APELIDO = [
    '  {',
    "    name: 'staff_directory',",
    '    table: staffDirectory,',
    '    key: staffDirectory.id,',
    '    columns: { role: staffDirectory.role, emailHash: staffDirectory.emailHash },',
    '  },',
  ];
  const comApelido = inserir(
    inserir(RECIFRA_BASE, FIM_DA_LISTA, ENTRADA_APELIDO),
    FIM_DO_IMPORT,
    ['  staffDirectory,'],
  );

  it('Dado tabela de identidade reexportada com outro nome no schema, Quando julga, Então não desce de classe', () => {
    const schema = `${SCHEMA}\nexport { userAccounts as staffDirectory };\n`;
    expect(acrescida(RECIFRA_BASE, comApelido, schema)).toBe(false);
  });

  it('Dado tabela de identidade atribuída a outro nome no schema, Quando julga, Então não desce de classe', () => {
    const schema = `${SCHEMA}\nexport const staffDirectory = userAccounts;\n`;
    expect(acrescida(RECIFRA_BASE, comApelido, schema)).toBe(false);
  });

  it('Dado pgTable novo que aponta para a tabela user_accounts, Quando julga, Então não desce de classe', () => {
    const schema = `${SCHEMA}\nexport const staffDirectory = pgTable(\n  'user_accounts',\n  {},\n);\n`;
    expect(acrescida(RECIFRA_BASE, comApelido, schema)).toBe(false);
  });

  it('Dado pgTable novo de tabela clínica com nome próprio, Quando julga, Então desce de classe', () => {
    const schema = `${SCHEMA}\nexport const staffDirectory = pgTable(\n  'staff_directory',\n  { id: uuid('id').primaryKey(), role: text('role') },\n);\n`;
    const soRole = comApelido.replace(
      'columns: { role: staffDirectory.role, emailHash: staffDirectory.emailHash },',
      'columns: { role: staffDirectory.role },',
    );
    expect(soRole).not.toBe(comApelido);
    expect(acrescida(RECIFRA_BASE, soRole, schema)).toBe(true);
    expect(acrescida(RECIFRA_BASE, comApelido, schema)).toBe(false);
  });

  it('Dado schema ausente, Quando julga, Então não desce de classe', () => {
    expect(acrescida(RECIFRA_BASE, RECIFRA_HEAD, null)).toBe(false);
  });

  it('Dado tabela existente que não está declarada com pgTable literal, Quando julga, Então não desce de classe', () => {
    const semDecl = SCHEMA.replace(
      'export const prescriptionSignatures = pgTable(',
      'export const prescriptionSignatures = tabela(',
    );
    expect(acrescida(RECIFRA_BASE, RECIFRA_HEAD, semDecl)).toBe(false);
  });

  it('Dado coluna citada só por identificador solto (sem tabela.coluna), Quando julga, Então não desce de classe', () => {
    const head = inserir(RECIFRA_BASE, FIM_DA_LISTA, [
      '  {',
      '    columns: { role: staffRole },',
      '  },',
    ]);
    expect(acrescida(RECIFRA_BASE, head, SCHEMA)).toBe(false);
  });

  it.each([
    ['\\r', '\r'],
    ['U+2028', ' '],
    ['U+2029', ' '],
    ['U+200E', '‎'],
    ['tabulação', '\t'],
  ])(
    'Dado comentário com %s escondendo código, Quando julga, Então não desce de classe',
    (_, sep) => {
      const head = inserir(RECIFRA_BASE, FIM_DA_LISTA, [
        `  // tabelas clínicas${sep}...(() => [])(),`,
      ]);
      expect(acrescida(RECIFRA_BASE, head, SCHEMA)).toBe(false);
    },
  );

  it('Dado comentário com acento, Quando julga, Então aceita', () => {
    const head = inserir(RECIFRA_BASE, FIM_DA_LISTA, [
      '  // próxima tabela clínica: ver ADR-121',
    ]);
    expect(acrescida(RECIFRA_BASE, head, SCHEMA)).toBe(true);
  });

  it('Dado linhas novas, Quando lista as tabelas citadas, Então pega import, table e prefixo de coluna, sem comentário', () => {
    expect(
      tabelasCitadas([
        '  a,',
        '    table: b,',
        '    key: c.id,',
        '    columns: { x: d.x, y: e.y },',
        '  // f.g',
      ]),
    ).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('Dado schema com declaração repetida ou nome calculado, Quando resolve, Então null', () => {
    const decl =
      "import { pgTable } from 'drizzle-orm/pg-core';\nexport const t = pgTable(\n  't_a',\n  {},\n);\n";
    expect(tabelaSqlNoSchema(decl, 't')).toBe('t_a');
    expect(
      tabelaSqlNoSchema(`${decl}export const t = pgTable('t_a', {});\n`, 't'),
    ).toBeNull();
    expect(
      tabelaSqlNoSchema('export const t = pgTable(NOME, {});', 't'),
    ).toBeNull();
    expect(tabelaSqlNoSchema(decl, 'u')).toBeNull();
  });

  const override = (includes: string[], nivel: string) => ({
    includes,
    linter: { rules: { suspicious: { noConsole: nivel } } },
  });
  const comTopo = (overrides: unknown[], topo = 'error') =>
    JSON.stringify({
      linter: { rules: { suspicious: { noConsole: topo } } },
      overrides,
    });

  it('Dado override warn por cima de um off anterior que casa com o arquivo, Quando tira o arquivo, Então não desce de classe', () => {
    const base = comTopo([
      override(['src/**'], 'off'),
      override(['src/a.ts', 'src/b.ts'], 'warn'),
    ]);
    const head = comTopo([
      override(['src/**'], 'off'),
      override(['src/b.ts'], 'warn'),
    ]);
    expect(lintSoEndurecido(base, head)).toBe(false);
  });

  it('Dado override anterior com a mesma regra que não casa com o arquivo, Quando tira o arquivo, Então desce de classe', () => {
    const base = comTopo([
      override(['**/tests/**'], 'off'),
      override(['src/a.ts', 'src/b.ts'], 'warn'),
    ]);
    const head = comTopo([
      override(['**/tests/**'], 'off'),
      override(['src/b.ts'], 'warn'),
    ]);
    expect(lintSoEndurecido(base, head)).toBe(true);
  });

  it('Dado regra de cima que não está em error, Quando tira o arquivo, Então não desce de classe', () => {
    const base = comTopo([override(['src/a.ts', 'src/b.ts'], 'warn')], 'off');
    const head = comTopo([override(['src/b.ts'], 'warn')], 'off');
    expect(lintSoEndurecido(base, head)).toBe(false);
  });

  it('Dado regra de cima em error com limite maior que o do override, Quando tira o arquivo, Então não desce de classe', () => {
    const regra = (nivel: string, max: number) => ({
      level: nivel,
      options: { maxAllowedComplexity: max },
    });
    const cfg = (includes: string[]) =>
      JSON.stringify({
        linter: {
          rules: {
            complexity: { noExcessiveCognitiveComplexity: regra('error', 50) },
          },
        },
        overrides: [
          {
            includes,
            linter: {
              rules: {
                complexity: {
                  noExcessiveCognitiveComplexity: regra('warn', 10),
                },
              },
            },
          },
        ],
      });
    expect(lintSoEndurecido(cfg(['a.ts', 'b.ts']), cfg(['b.ts']))).toBe(false);
  });

  it('Dado regras fora do formato grupo.regra, Quando lê, Então null', () => {
    expect(
      regrasDe({ suspicious: { noConsole: 'error' } })?.get(
        'suspicious.noConsole',
      ),
    ).toEqual({ nivel: 'error', opcoes: {} });
    expect(regrasDe({ preset: 'recommended', recommended: true })?.size).toBe(
      0,
    );
    expect(regrasDe({ suspicious: 'off' })).toBeNull();
    expect(regrasDe({ suspicious: { noConsole: { fix: 'none' } } })).toBeNull();
    expect(regrasDe({ suspicious: { noConsole: 'talvez' } })).toBeNull();
    expect(regrasDe('x')).toBeNull();
  });

  it.each([
    ['**/tests/**', 'tests/a.ts', true],
    ['**/tests/**', 'src/app/tests/a.ts', true],
    ['**/tests/**', 'src/app/a.ts', false],
    ['src/*.ts', 'src/a.ts', true],
    ['src/*.ts', 'src/b/a.ts', false],
    ['*.ts', 'src/a.ts', true],
    ['src/a.ts', 'x/src/a.ts', true],
    ['src/{a,b}.ts', 'qualquer', true],
    ['src/[ab].ts', 'qualquer', true],
    ['src/a?.ts', 'qualquer', true],
  ])(
    'Dado glob %s e arquivo %s, Quando confere por cima, Então %s',
    (padrao, arquivo, casa) => {
      expect(globPodeCasar(padrao, arquivo)).toBe(casa);
    },
  );
});

describe('exceção por conteúdo · brechas da revisão rodada 2 (ADR-121)', () => {
  const ENTRADA_STAFF = [
    '  {',
    "    name: 'staff_directory',",
    '    table: staffDirectory,',
    '    key: staffDirectory.id,',
    '    columns: { role: staffDirectory.role },',
    '  },',
  ];
  const comStaff = inserir(
    inserir(RECIFRA_BASE, FIM_DA_LISTA, ENTRADA_STAFF),
    FIM_DO_IMPORT,
    ['  staffDirectory,'],
  );
  const comFotos = (entrada: string[] = ENTRADA_NOVA) =>
    inserir(inserir(RECIFRA_BASE, FIM_DA_LISTA, entrada), FIM_DO_IMPORT, [
      '  woundPhotos,',
    ]);
  const PATIENTS_COLUNAS =
    '    columns: { notes: patients.notes, cpf: patients.cpf },';

  it('Dado pgTable composto com a tabela de identidade (&&), Quando julga, Então não desce de classe', () => {
    const schema = `${SCHEMA}\nexport const staffDirectory = pgTable('staff_directory', {}) && userAccounts;\n`;
    expect(acrescida(RECIFRA_BASE, comStaff, schema)).toBe(false);
  });

  it('Dado declaração comentada seguida de apelido, Quando julga, Então não desce de classe', () => {
    const schema = `${SCHEMA}\n/*\nexport const staffDirectory = pgTable('staff_directory', {});\n*/\nexport const staffDirectory = userAccounts;\n`;
    expect(acrescida(RECIFRA_BASE, comStaff, schema)).toBe(false);
  });

  it('Dado pgTable redeclarado ou importado com apelido no schema, Quando resolve, Então null', () => {
    expect(tabelaSqlNoSchema(SCHEMA_COM_FOTOS, 'woundPhotos')).toBe(
      'wound_photos',
    );
    const falso = `${SCHEMA_COM_FOTOS}\nfunction pgTable(_n: string, _c: unknown) { return userAccounts; }\n`;
    expect(tabelaSqlNoSchema(falso, 'woundPhotos')).toBeNull();
    const apelido = SCHEMA_COM_FOTOS.replace(
      /\bpgTable,/,
      'pgTable as pgTableReal,',
    );
    expect(apelido).not.toBe(SCHEMA_COM_FOTOS);
    expect(tabelaSqlNoSchema(apelido, 'woundPhotos')).toBeNull();
  });

  it('Dado schema que não parseia, Quando resolve, Então null', () => {
    expect(
      tabelaSqlNoSchema(
        `${SCHEMA_COM_FOTOS}\nexport const = ;\n`,
        'woundPhotos',
      ),
    ).toBeNull();
  });

  it('Dado coluna da tabela nova trocada por atribuição no schema, Quando julga, Então não desce de classe', () => {
    for (const extra of [
      'woundPhotos.caption = userAccounts.passwordHash;',
      'Object.assign(woundPhotos, { caption: userAccounts.passwordHash });',
      'delete woundPhotos.caption;',
      'export const fotos = [woundPhotos];',
      'export const legenda = woundPhotos.caption;',
    ]) {
      const schema = `${SCHEMA_COM_FOTOS}\n${extra}\n`;
      expect(acrescida(RECIFRA_BASE, comFotos(), schema), extra).toBe(false);
    }
    const leitura = `${SCHEMA_COM_FOTOS}\nexport type Foto = typeof woundPhotos.$inferSelect;\nexport const outra = pgTable('outra', { c: uuid('c').references(() => woundPhotos.id) });\n`;
    expect(acrescida(RECIFRA_BASE, comFotos(), leitura)).toBe(true);
  });

  it('Dado diretiva com chave columns duplicada que apagaria o cpf, Quando julga, Então não desce de classe', () => {
    const duplicada = (diretiva: string | null) => {
      const l = linhas(RECIFRA_BASE);
      const i = l.indexOf(PATIENTS_COLUNAS);
      if (i < 0) throw new Error('âncora ausente');
      l.splice(
        i + 1,
        0,
        ...(diretiva ? [diretiva] : []),
        '    columns: { notes: patients.notes },',
      );
      return juntar(l);
    };
    expect(
      acrescida(
        RECIFRA_BASE,
        duplicada(
          '    // biome-ignore lint/suspicious/noDuplicateObjectKeys: x',
        ),
        SCHEMA,
      ),
    ).toBe(false);
    expect(
      acrescida(RECIFRA_BASE, duplicada('    // @ts-expect-error'), SCHEMA),
    ).toBe(false);
    expect(acrescida(RECIFRA_BASE, duplicada(null), SCHEMA)).toBe(false);
  });

  it('Dado só uma diretiva nova num comentário da lista, Quando julga, Então não desce de classe', () => {
    const entrada = [...ENTRADA_NOVA];
    entrada.splice(1, 0, '    // @ts-ignore');
    expect(acrescida(RECIFRA_BASE, comFotos(entrada), SCHEMA_COM_FOTOS)).toBe(
      false,
    );
    const nota = [...ENTRADA_NOVA];
    nota.splice(1, 0, '    // fotos de ferida (LGPD art. 11)');
    expect(acrescida(RECIFRA_BASE, comFotos(nota), SCHEMA_COM_FOTOS)).toBe(
      true,
    );
  });

  it('Dado entrada nova no meio de um item existente, Quando julga, Então não desce de classe', () => {
    const l = linhas(RECIFRA_BASE);
    const i = l.indexOf(PATIENTS_COLUNAS);
    l.splice(i, 0, ...ENTRADA_NOVA);
    const head = inserir(juntar(l), FIM_DO_IMPORT, ['  woundPhotos,']);
    expect(acrescida(RECIFRA_BASE, head, SCHEMA_COM_FOTOS)).toBe(false);
  });

  it('Dado entrada com coluna de outra tabela ou nome diferente do SQL, Quando julga, Então não desce de classe', () => {
    const outraTabela = ENTRADA_NOVA.map((l) =>
      l.includes('columns:') ? '    columns: { caption: patients.cpf },' : l,
    );
    expect(
      acrescida(RECIFRA_BASE, comFotos(outraTabela), SCHEMA_COM_FOTOS),
    ).toBe(false);
    const outroNome = ENTRADA_NOVA.map((l) =>
      l.includes('name:') ? "    name: 'patients'," : l,
    );
    expect(acrescida(RECIFRA_BASE, comFotos(outroNome), SCHEMA_COM_FOTOS)).toBe(
      false,
    );
  });

  it('Dado a lista real, Quando lê os itens, Então cada um tem nome e tabela', () => {
    const itens = entradasDaLista(RECIFRA_BASE, RECIFRA_HEAD);
    expect(itens?.length).toBeGreaterThan(5);
    expect(itens).toContainEqual({ nome: 'patients', tabela: 'patients' });
    expect(
      entradasDaLista(RECIFRA_BASE, `${RECIFRA_HEAD}\nconst = ;`),
    ).toBeNull();
  });

  it('Dado comentários e strings, Quando procura diretivas, Então só pega comentário de verdade', () => {
    expect(diretivas("const u = 'http://x // @ts-ignore'; // nota")).toEqual(
      [],
    );
    expect(
      diretivas('/* @ts-ignore */ const a = 1;\n/// <reference path="x" />'),
    ).toEqual(['/* @ts-ignore */', '/// <reference path="x" />']);
  });

  it('Dado glob tirado do includes de relaxamento, Quando julga, Então não desce de classe', () => {
    const override = (includes: string[]) => ({
      includes,
      linter: { rules: { suspicious: { noConsole: 'warn' } } },
    });
    const biome = (overrides: unknown[]) =>
      JSON.stringify({
        linter: { rules: { suspicious: { noConsole: 'error' } } },
        overrides,
      });
    const offAntes = {
      includes: ['src/legacy/old/*.ts'],
      linter: { rules: { suspicious: { noConsole: 'off' } } },
    };
    expect(
      lintSoEndurecido(
        biome([offAntes, override(['src/legacy/**', 'src/b.ts'])]),
        biome([offAntes, override(['src/b.ts'])]),
      ),
    ).toBe(false);
    for (const glob of [
      'src/legacy/**',
      'src/*.ts',
      'src/{a,b}.ts',
      'src/a?.ts',
      '!src/c.ts',
    ]) {
      const base = biome([override([glob, 'src/b.ts'])]);
      const head = biome([override(['src/b.ts'])]);
      expect(lintSoEndurecido(base, head), glob).toBe(false);
    }
    const rota = 'src/app/\\[id\\]/page.tsx';
    expect(CAMINHO_LITERAL.test(rota)).toBe(true);
    expect(CAMINHO_LITERAL.test('src/app/[id]/page.tsx')).toBe(false);
    expect(
      lintSoEndurecido(
        biome([override([rota, 'src/b.ts'])]),
        biome([override(['src/b.ts'])]),
      ),
    ).toBe(true);
  });
});

describe('exceção por conteúdo · brechas da revisão rodada 3 (ADR-121)', () => {
  const comFotos = (colunas: string) =>
    inserir(
      inserir(RECIFRA_BASE, FIM_DA_LISTA, [
        '  {',
        "    name: 'wound_photos',",
        '    table: woundPhotos,',
        '    key: woundPhotos.id,',
        `    columns: { ${colunas} },`,
        '  },',
      ]),
      FIM_DO_IMPORT,
      ['  woundPhotos,'],
    );
  const schemaFotos = (campos: string, extra = '') =>
    `${SCHEMA}\nexport const woundPhotos = pgTable(\n  'wound_photos',\n  { id: uuid('id').primaryKey(), ${campos} },${extra}\n);\n`;

  it('Dado índice cego, vínculo ou nome de tabela permitida na lista, Quando julga, Então não desce de classe', () => {
    const entradaPatients = (colunas: string) =>
      inserir(RECIFRA_BASE, FIM_DA_LISTA, [
        '  {',
        "    name: 'patients',",
        '    table: patients,',
        '    key: patients.id,',
        `    columns: { ${colunas} },`,
        '  },',
      ]);
    for (const colunas of [
      'cpfHash: patients.cpfHash',
      'clinicId: patients.clinicId',
      'fullName: patients.fullName',
    ]) {
      expect(
        acrescida(RECIFRA_BASE, entradaPatients(colunas), SCHEMA),
        colunas,
      ).toBe(false);
    }
  });

  it('Dado coluna cifrável e coluna proibida no schema, Quando confere, Então só a de texto livre passa', () => {
    expect(colunaCifravel(SCHEMA, 'patients', 'notes')).toBe(true);
    expect(colunaCifravel(SCHEMA, 'patients', 'cpf')).toBe(true);
    expect(colunaCifravel(SCHEMA, 'patients', 'cpfHash')).toBe(false);
    expect(colunaCifravel(SCHEMA, 'patients', 'clinicId')).toBe(false);
    expect(colunaCifravel(SCHEMA, 'guardians', 'phone')).toBe(false);
    expect(colunaCifravel(SCHEMA, 'patients', 'naoExiste')).toBe(false);
    expect(colunaCifravel(SCHEMA, 'naoExiste', 'notes')).toBe(false);
    const caso = (campo: string, extra = '') =>
      colunaCifravel(schemaFotos(campo, extra), 'woundPhotos', 'caption');
    expect(caso("caption: text('caption')")).toBe(true);
    expect(caso("caption: text('caption').notNull().default('')")).toBe(true);
    expect(caso("caption: text('caption').unique()")).toBe(false);
    expect(
      caso("caption: text('caption').references(() => patients.notes)"),
    ).toBe(false);
    expect(caso("caption: integer('caption')")).toBe(false);
    expect(caso("caption: text('user_name')")).toBe(false);
    expect(caso('caption: text(NOME)')).toBe(false);
    expect(
      caso(
        "caption: text('caption')",
        "\n  (t) => [index('idx_fotos').on(t.caption)],",
      ),
    ).toBe(false);
    const referenciada = `${schemaFotos("caption: text('caption')")}\nexport const outra = pgTable('outra', { c: text('c').references(() => woundPhotos.caption) });\n`;
    expect(colunaCifravel(referenciada, 'woundPhotos', 'caption')).toBe(false);
    const textoFalso = schemaFotos("caption: text('caption')").replace(
      /\btext,/,
      'text as texto,',
    );
    expect(textoFalso).not.toBe(schemaFotos("caption: text('caption')"));
    expect(colunaCifravel(textoFalso, 'woundPhotos', 'caption')).toBe(false);
  });

  it('Dado coluna nova proibida em item existente, Quando julga, Então não desce de classe', () => {
    const l = linhas(RECIFRA_BASE);
    const i = l.indexOf('      subjective: evolutionNotes.subjective,');
    expect(i).toBeGreaterThan(0);
    l.splice(i + 1, 0, '      patientId: evolutionNotes.patientId,');
    expect(acrescida(RECIFRA_BASE, juntar(l), SCHEMA)).toBe(false);
    expect(
      acrescida(
        RECIFRA_BASE,
        comFotos('caption: woundPhotos.caption'),
        schemaFotos("caption: text('caption')"),
      ),
    ).toBe(true);
    expect(
      acrescida(
        RECIFRA_BASE,
        comFotos('phone: woundPhotos.phone'),
        schemaFotos("phone: text('phone')"),
      ),
    ).toBe(false);
  });

  it('Dado linhas novas, Quando lista as colunas a cifrar, Então ignora key e comentário', () => {
    expect(
      colunasNovas([
        '    key: a.id,',
        '    columns: { x: a.x, y: a.y },',
        '      z: b.z,',
        '    // w: c.w',
      ]),
    ).toEqual([
      ['a', 'x'],
      ['a', 'y'],
      ['b', 'z'],
    ]);
  });

  it('Dado schema que troca a tabela por cadeia de propriedades ou argumento, Quando julga, Então não desce de classe', () => {
    const base = schemaFotos("caption: text('caption')");
    for (const extra of [
      "Object.assign(woundPhotos.id.table, { [Symbol.for('drizzle:Name')]: 'user_accounts' });",
      "Object.assign(woundPhotos.caption, { name: 'password_hash' });",
      'export const coluna = woundPhotos.caption;',
      'if (process.argv.length > 99) woundPhotos.caption.name = "x";',
    ]) {
      expect(
        acrescida(
          RECIFRA_BASE,
          comFotos('caption: woundPhotos.caption'),
          `${base}\n${extra}\n`,
        ),
        extra,
      ).toBe(false);
    }
  });

  it('Dado config do Biome aninhada, Quando classifica, Então é classe 3', () => {
    for (const arquivo of [
      'src/lib/biome.json',
      'src/domain/biome.jsonc',
      '.biome.json',
      'biome.jsonc',
    ]) {
      const r = classificarRisco({
        arquivos: [arquivo],
        migracao: null,
        pacotesAlterados: [],
        scriptsAlterados: [],
      });
      expect(r.classe, arquivo).toBe(3);
    }
  });

  it('Dado vírgula antes de fecho dentro de string do biome.json, Quando julga, Então não desce de classe', () => {
    expect(virgulaAntesDeFechoEmString('{ "a": "x,]" }')).toBe(true);
    expect(virgulaAntesDeFechoEmString('{ "a": ["x", "y",] } // ",]"')).toBe(
      false,
    );
    const biome = (inc: string[]) =>
      JSON.stringify({
        linter: { rules: { suspicious: { noConsole: 'error' } } },
        overrides: [
          {
            includes: inc,
            linter: { rules: { suspicious: { noConsole: 'warn' } } },
          },
        ],
      });
    expect(
      lintSoEndurecido(biome(['src/a.ts', 'src/b.ts']), biome(['src/b.ts'])),
    ).toBe(true);
    expect(
      lintSoEndurecido(
        biome(['src/a.ts', 'src/b,}.ts']),
        biome(['src/b,}.ts']),
      ),
    ).toBe(false);
  });
});
