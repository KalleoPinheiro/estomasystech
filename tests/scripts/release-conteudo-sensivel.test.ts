import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { classificarRisco } from '../../scripts/release/classificar-risco-lib';
import {
  ARQUIVO_BIOME,
  ARQUIVO_RECIFRA,
  ARQUIVOS_COM_EXCECAO,
  excecaoPorConteudo,
  linhasInseridas,
  lintSoEndurecido,
  listaDeCifraSoAcrescida,
  overrideDeRelaxamento,
} from '../../scripts/release/conteudo-sensivel-lib';

const fixture = (nome: string) =>
  readFileSync(
    path.join(import.meta.dirname, 'fixtures/conteudo-sensivel', nome),
    'utf8',
  );
const RECIFRA_BASE = fixture('recifra-pr1119-base.ts.txt');
const RECIFRA_HEAD = fixture('recifra-pr1119-head.ts.txt');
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
    expect(listaDeCifraSoAcrescida(RECIFRA_BASE, RECIFRA_HEAD)).toBe(true);
  });

  it('Dado o diff real da PR 995 (mudou a lógica da recifragem), Quando julga, Então não desce de classe', () => {
    expect(
      listaDeCifraSoAcrescida(
        fixture('recifra-pr995-base.ts.txt'),
        fixture('recifra-pr995-head.ts.txt'),
      ),
    ).toBe(false);
  });

  it('Dado o mesmo diff ao contrário (tabela tirada da lista), Quando julga, Então não desce de classe', () => {
    expect(listaDeCifraSoAcrescida(RECIFRA_HEAD, RECIFRA_BASE)).toBe(false);
  });

  it('Dado entrada nova em bloco, com coluna inline e comentário, Quando julga, Então aceita', () => {
    const head = inserir(
      inserir(RECIFRA_BASE, FIM_DA_LISTA, ENTRADA_NOVA),
      FIM_DO_IMPORT,
      ['  woundPhotos,'],
    );
    expect(listaDeCifraSoAcrescida(RECIFRA_BASE, head)).toBe(true);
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
        listaDeCifraSoAcrescida(
          RECIFRA_BASE,
          inserir(RECIFRA_BASE, FIM_DA_LISTA, novas),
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
        listaDeCifraSoAcrescida(
          RECIFRA_BASE,
          inserir(RECIFRA_BASE, FIM_DO_IMPORT, [nova]),
        ),
      ).toBe(false);
    },
  );

  it('Dado linha nova fora do import e da lista, Quando julga, Então não desce de classe', () => {
    const head = inserir(RECIFRA_BASE, 'const BATCH_SIZE = 200;', [
      '// só um comentário',
    ]);
    expect(listaDeCifraSoAcrescida(RECIFRA_BASE, head)).toBe(false);
  });

  it('Dado import novo de outro módulo, Quando julga, Então não desce de classe', () => {
    const head = inserir(RECIFRA_BASE, 'import {', ["import { x } from 'y';"]);
    expect(listaDeCifraSoAcrescida(RECIFRA_BASE, head)).toBe(false);
  });

  it('Dado arquivo sem a lista ou sem o import de ./schema, Quando julga, Então não desce de classe', () => {
    const semLista = RECIFRA_BASE.replace(
      'export const CIPHERED_TABLES',
      'export const OUTRA',
    );
    const semImport = RECIFRA_BASE.replace(FIM_DO_IMPORT, "} from './outro';");
    expect(listaDeCifraSoAcrescida(semLista, semLista)).toBe(false);
    expect(listaDeCifraSoAcrescida(semImport, semImport)).toBe(false);
    expect(listaDeCifraSoAcrescida(RECIFRA_BASE, semLista)).toBe(false);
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
    expect(listaDeCifraSoAcrescida(invertido, invertido)).toBe(false);
  });

  it('Propriedade: apagar qualquer linha do arquivo nunca desce de classe', () => {
    for (const semente of SEMENTES) {
      const l = linhas(RECIFRA_HEAD);
      const i = Math.floor(prng(semente)() * l.length);
      l.splice(i, 1);
      expect(
        listaDeCifraSoAcrescida(RECIFRA_HEAD, juntar(l)),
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
        listaDeCifraSoAcrescida(RECIFRA_HEAD, juntar(l)),
        `semente ${semente}, linha ${i}`,
      ).toBe(false);
    }
  });

  it('Propriedade: entradas novas em lugares aleatórios da lista são aceitas', () => {
    const l = linhas(RECIFRA_BASE);
    const ini = l.indexOf(
      'export const CIPHERED_TABLES: readonly CipheredTable[] = [',
    );
    const fim = l.indexOf(FIM_DA_LISTA, ini);
    for (const semente of SEMENTES) {
      const r = prng(semente);
      const head = [...l];
      const onde = ini + 1 + Math.floor(r() * (fim - ini));
      head.splice(onde, 0, ...ENTRADA_NOVA);
      expect(
        listaDeCifraSoAcrescida(RECIFRA_BASE, juntar(head)),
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
  JSON.stringify({ linter: { enabled: true }, ...extra, overrides }, null, 2);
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
      [{ arquivo: ARQUIVO_RECIFRA, base: RECIFRA_BASE, head: RECIFRA_HEAD }],
    );
    expect(r).toMatchObject({ classe: 1, aprovacaoHumana: false });
    expect(r.motivos).toContainEqual(
      expect.objectContaining({
        regra: 'cifra-lista-acrescida',
        arquivo: ARQUIVO_RECIFRA,
      }),
    );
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
      [{ arquivo: ARQUIVO_RECIFRA, base: RECIFRA_BASE, head: RECIFRA_HEAD }],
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
