import { describe, expect, it } from 'vitest';
import {
  ARQUIVO_DE_PRODUTO,
  classificarRisco,
  formatarRisco,
  type Motivo,
  PORTAO_DENTRO_DO_PRODUTO,
  REGRAS_REVISADAS_NA_RELEASE,
  type RelatorioMigracao,
  type ResultadoRisco,
  soRevisaoNaRelease,
} from '../../scripts/release/classificar-risco-lib';
import {
  ARQUIVOS_POR_REGRA,
  agruparMotivos,
  type CommitClassificado,
  formatarResumo,
  LIMITE_ITENS_REVISAR,
  lerRisco,
  montarResumo,
  mudaOJuiz,
  prDoAssunto,
  regraDeControle,
  situacao,
} from '../../scripts/release/resumo-release-lib';

// ADR-122: classe 3 só de produto não pede clique no PR; o dono a revisa no disparo do Release deploy.

const naoAditiva: RelatorioMigracao = {
  ok: true,
  classificacao: 'nao_aditiva',
};
const risco = (
  arquivos: string[],
  migracao: RelatorioMigracao | null = null,
  pacotes: string[] = [],
  scripts: string[] = [],
) =>
  classificarRisco({
    arquivos,
    migracao,
    pacotesAlterados: pacotes,
    scriptsAlterados: scripts,
  });

/** Um arquivo que cai em cada regra de classe 3 (produto e controle). */
const PRODUTO: Record<string, () => ResultadoRisco> = {
  'escopo-de-empresa': () => risco(['src/lib/auth/tenant-scope.ts']),
  cifra: () => risco(['src/lib/crypto/data-cipher.ts']),
  auditoria: () => risco(['src/domain/audit/evento.ts']),
  auth: () => risco(['src/proxy.ts']),
  'migracao-nao-aditiva': () => risco(['drizzle/0200_x.sql'], naoAditiva),
};
const CONTROLE: Record<string, string[]> = {
  workflow: ['.github/workflows/ci.yml'],
  codeowners: ['.github/CODEOWNERS'],
  portao: ['scripts/release/classificar-risco-lib.ts'],
  hook: ['.claude/settings.json'],
  limiar: ['stryker.config.json'],
  imagem: ['Dockerfile'],
  deploy: ['deploy/compose.yml'],
  backup: ['scripts/backup-db.sh'],
};

describe('classe de risco · revisão na release (ADR-122)', () => {
  it.each(Object.entries(PRODUTO))(
    'Dado só %s, Quando classifica, Então classe 3 com revisão na release e aprovação humana',
    (regra, r) => {
      const resultado = r();
      expect(resultado).toMatchObject({
        classe: 3,
        aprovacaoHumana: true,
        revisaoNaRelease: true,
      });
      expect(resultado.motivos.every((m) => m.regra === regra)).toBe(true);
    },
  );

  it.each(Object.entries(CONTROLE))(
    'Dado %s junto de cifra, Quando classifica, Então clique no PR (sem revisão na release)',
    (_, arquivos) => {
      const r = risco([...arquivos, 'src/lib/crypto/data-cipher.ts']);
      expect(r.classe).toBe(3);
      expect(r.aprovacaoHumana).toBe(true);
      expect(r).not.toHaveProperty('revisaoNaRelease');
    },
  );

  it.each([
    [
      'relatório de migração ausente',
      () => risco(['drizzle/0200_x.sql'], null),
    ],
    [
      'migração com erro',
      () =>
        risco(['drizzle/0200_x.sql'], { ok: false, classificacao: 'aditiva' }),
    ],
    [
      'comando de portão no package.json',
      () => risco(['package.json'], null, [], ['test']),
    ],
  ])(
    'Dado %s, Quando classifica, Então clique no PR (falha fechada)',
    (_, r) => {
      const resultado = r();
      expect(resultado).toMatchObject({ classe: 3, aprovacaoHumana: true });
      expect(resultado).not.toHaveProperty('revisaoNaRelease');
    },
  );

  it('Dado classe 0, 1 ou 2, Quando classifica, Então sem revisão na release', () => {
    for (const r of [
      risco(['docs/a.md']),
      risco(['src/app/a.ts']),
      risco(['drizzle/0200_x.sql'], { ok: true, classificacao: 'aditiva' }),
    ]) {
      expect(r.classe).toBeLessThan(3);
      expect(r).not.toHaveProperty('revisaoNaRelease');
    }
  });

  it('Dado todas as combinações de duas regras de produto, Quando classifica, Então revisão na release', () => {
    const regras = Object.keys(PRODUTO);
    for (const a of regras) {
      for (const b of regras) {
        const motivos = [...PRODUTO[a]().motivos, ...PRODUTO[b]().motivos];
        expect(soRevisaoNaRelease(motivos)).toBe(true);
      }
    }
  });

  it('Dado qualquer arquivo de controle somado a qualquer regra de produto, Quando classifica, Então nunca revisão na release', () => {
    const extras: Record<string, () => ResultadoRisco> = {
      'escopo-de-empresa': () => risco(['src/lib/auth/tenant-scope.ts']),
      cifra: () => risco(['src/lib/crypto/data-cipher.ts']),
      auth: () => risco(['src/proxy.ts']),
    };
    for (const controle of Object.values(CONTROLE)) {
      for (const produto of Object.values(extras)) {
        const arquivos = [
          ...controle,
          ...produto().motivos.map((m) => m.arquivo ?? ''),
        ];
        expect(risco(arquivos)).not.toHaveProperty('revisaoNaRelease');
      }
    }
  });

  it('Dado a lista fechada, Quando lida, Então traz só as cinco regras de produto (dependência fica no PR)', () => {
    expect([...REGRAS_REVISADAS_NA_RELEASE].sort()).toEqual([
      'auditoria',
      'auth',
      'cifra',
      'escopo-de-empresa',
      'migracao-nao-aditiva',
    ]);
  });

  it('Dado dependência sensível, Quando classifica, Então clique no PR', () => {
    const r = risco(['package.json', 'package-lock.json'], null, ['next']);
    expect(r.classe).toBe(3);
    expect(r).not.toHaveProperty('revisaoNaRelease');
  });

  // Revisão do PR 1133, achado 1: classe 1 ou 2 fora do produto (script de instalação, lockfile) somada a produto
  // escondia o arquivo dos motivos e pulava o clique.
  it.each([
    ['script de instalação no package.json', ['package.json'], ['postinstall']],
    ['prepare alterado', ['package.json'], ['prepare']],
    ['lockfile de dependência de desenvolvimento', ['package-lock.json'], []],
    ['configuração do npm', ['.npmrc'], []],
    ['script fora do portão', ['scripts/seed-dev.ts'], []],
    ['config na raiz', ['next.config.ts'], []],
  ])(
    'Dado %s junto de auth, Quando classifica, Então clique no PR',
    (_, extras, scripts) => {
      const r = risco(
        [...extras, 'src/lib/auth/access-policy.ts'],
        null,
        [],
        scripts,
      );
      expect(r.classe).toBe(3);
      expect(r).not.toHaveProperty('revisaoNaRelease');
    },
  );

  // Achado 2: nome de arquivo de produto fora de src/ casa com a regra de produto antes da do portão.
  it.each([
    'scripts/gate/crypto-check.ts',
    'scripts/release/data-cipher-check.ts',
    '.claude/hooks/blind-index-guard.ts',
    '.husky/crypto.ts',
    'deploy/migrate/crypto.ts',
    'scripts/gate/tenant-scope-x.ts',
  ])('Dado %s, Quando classifica, Então clique no PR', (arquivo) => {
    const r = risco([arquivo]);
    expect(r.classe).toBe(3);
    expect(r).not.toHaveProperty('revisaoNaRelease');
  });

  it('Dado produto com teste, documentação e migração aditiva, Quando classifica, Então revisão na release', () => {
    const r = risco(
      [
        'src/proxy.ts',
        'tests/proxy.test.ts',
        'e2e/login.spec.ts',
        'docs/x.md',
        'README.md',
        'src/app/a.ts',
      ],
      null,
    );
    expect(r).toMatchObject({ classe: 3, revisaoNaRelease: true });
  });

  it.each([
    ['arquivo de produto', 'src/x.ts', true],
    ['migração', 'drizzle/meta/_journal.json', true],
    ['teste', 'tests/a.test.ts', true],
    ['e2e', 'e2e/a.spec.ts', true],
    ['documentação', 'docs/a/b.md', true],
    ['markdown na raiz', 'CHANGELOG.md', true],
    ['markdown fora da raiz', 'scripts/a.md', false],
    ['prefixo parecido', 'srcx/a.ts', false],
    ['subpasta com nome de produto', 'scripts/src/a.ts', false],
    ['package.json', 'package.json', false],
    ['workflow', '.github/workflows/a.yml', false],
    ['changeset', '.changeset/brave-cats-sing.md', true],
    ['config do changeset', '.changeset/config.json', false],
    ['changeset em subpasta', '.changeset/x/a.md', false],
    ['spec', '.specs/features/agenda/spec.md', true],
    ['spec que não é markdown', '.specs/features/agenda/a.ts', false],
  ])(
    'Dado %s, Quando confere se é produto, Então %s',
    (_, arquivo, esperado) => {
      expect(ARQUIVO_DE_PRODUTO.test(arquivo)).toBe(esperado);
    },
  );

  it('Dado produto com changeset e spec, como todo PR de produto, Quando classifica, Então revisão na release', () => {
    // Rodada 2: sem isto, nenhum PR de produto real (todos trazem changeset) chegava à revisão na release.
    const r = risco([
      'src/lib/auth/tenant-scope.ts',
      '.changeset/brave-cats-sing.md',
      '.specs/features/escopo/spec.md',
    ]);
    expect(r).toMatchObject({ classe: 3, revisaoNaRelease: true });
  });

  it('Dado produto com a config do changeset, Quando classifica, Então clique no PR', () => {
    const r = risco(['src/proxy.ts', '.changeset/config.json']);
    expect(r.classe).toBe(3);
    expect(r.revisaoNaRelease).toBeUndefined();
  });

  it.each([
    ['sozinho', ['tests/lib/tenant-scope.test.ts']],
    [
      'com produto',
      ['src/lib/auth/tenant-scope.ts', 'tests/lib/tenant-scope.test.ts'],
    ],
  ])(
    'Dado o teste que guarda a lista de systemScope %s, Quando classifica, Então clique no PR',
    (_, arquivos) => {
      // O teste é um portão (allowlist de systemScope) que mora em tests/; mexer nele pede o clique.
      const r = risco(arquivos);
      expect(r.classe).toBe(3);
      expect(r.revisaoNaRelease).toBeUndefined();
      expect(
        PORTAO_DENTRO_DO_PRODUTO.test('tests/lib/tenant-scope.test.ts'),
      ).toBe(true);
    },
  );

  it('Dado motivo sem arquivo entre todos, Quando confere, Então clique no PR', () => {
    const auth: Motivo = {
      classe: 3,
      regra: 'auth',
      arquivo: 'src/proxy.ts',
      detalhe: 'x',
    };
    expect(soRevisaoNaRelease([auth], [auth])).toBe(true);
    expect(
      soRevisaoNaRelease(
        [auth],
        [auth, { classe: 1, regra: 'codigo', detalhe: 'x' }],
      ),
    ).toBe(false);
    expect(
      soRevisaoNaRelease(
        [auth],
        [auth, { classe: 1, regra: 'codigo', arquivo: 'x.ts', detalhe: 'x' }],
      ),
    ).toBe(false);
  });

  it('Dado motivos vazios ou de classe menor, Quando confere, Então não é revisão na release', () => {
    expect(soRevisaoNaRelease([])).toBe(false);
    expect(
      soRevisaoNaRelease([{ classe: 2, regra: 'cifra', detalhe: 'x' }]),
    ).toBe(false);
    expect(
      soRevisaoNaRelease([
        { classe: 3, regra: 'cifra', detalhe: 'x' },
        { classe: 3, regra: 'workflow', detalhe: 'y' },
      ]),
    ).toBe(false);
  });

  it('Dado classe 3 de produto, Quando formata, Então diz que o dono revisa no disparo da release', () => {
    expect(formatarRisco(risco(['src/proxy.ts'])).split('\n')[0]).toBe(
      'Classe de risco: 3 (exige aprovação humana, no disparo da release: sem clique no PR, ADR-122)',
    );
    expect(
      formatarRisco(risco(['.github/workflows/ci.yml'])).split('\n')[0],
    ).toBe('Classe de risco: 3 (exige aprovação humana)');
    expect(formatarRisco(risco(['src/app/a.ts'])).split('\n')[0]).toBe(
      'Classe de risco: 1',
    );
  });
});

/* ---------- Resumo da release ---------- */

const produto = risco(['src/proxy.ts']);
const controle = risco(['.github/workflows/ci.yml']);
const codigo = risco(['src/app/a.ts']);
const commit = (
  n: number,
  r: ResultadoRisco | null,
  assunto = `feat: item ${n} (#${1000 + n})`,
): CommitClassificado => ({
  sha: `${String(n).padStart(2, '0')}${'a'.repeat(38)}`,
  assunto,
  risco: r,
});

describe('resumo da release · leitura', () => {
  it.each([
    ['feat(x): título (#1126)', 1126],
    ['feat(x): título (#958 parte 2) (#1119)', 1119],
    ['feat(x): título (#7)   ', 7],
    ['feat(x): sem número', null],
    ['feat(x): (#12) no meio', null],
    ['feat(x): (#abc)', null],
  ])('Dado o assunto %j, Quando lê o PR, Então %j', (assunto, pr) => {
    expect(prDoAssunto(assunto)).toBe(pr);
  });

  it('Dado a saída do classificador, Quando lê, Então aceita só a forma conhecida', () => {
    expect(lerRisco(JSON.parse(JSON.stringify(produto)))).toEqual(produto);
    expect(lerRisco(JSON.parse(JSON.stringify(codigo)))).toEqual(codigo);
    expect(lerRisco(null)).toBeNull();
    expect(lerRisco('x')).toBeNull();
    expect(lerRisco({ ...produto, schema: 'outro/v1' })).toBeNull();
    expect(lerRisco({ ...produto, classe: 4 })).toBeNull();
    expect(lerRisco({ ...produto, classe: '3' })).toBeNull();
    expect(lerRisco({ ...produto, aprovacaoHumana: 'true' })).toBeNull();
    expect(lerRisco({ ...produto, motivos: 'x' })).toBeNull();
    expect(lerRisco({ ...produto, revisaoNaRelease: 'true' })).toBeNull();
    for (const classe of [0, 1, 2, 3])
      expect(lerRisco({ ...codigo, classe })).not.toBeNull();
  });

  it('Dado cada resultado, Quando decide a situação, Então toda classe 3 e o ilegível pedem revisão', () => {
    expect(situacao(null)).toBe('revisar');
    expect(situacao(produto)).toBe('revisar');
    expect(situacao(controle)).toBe('revisar');
    expect(situacao(codigo)).toBe('fora-da-classe-3');
    expect(situacao({ ...produto, classe: 2 })).toBe('fora-da-classe-3');
    expect(situacao({ ...controle, revisaoNaRelease: false })).toBe('revisar');
  });

  it('Dado as regras de uma tag que passem a pedir menos clique, Quando o resumo decide, Então a classe 3 de controle continua listada', () => {
    // O resumo não sabe se houve clique no PR; listar toda classe 3 não falha aberto se as regras afrouxarem.
    const afrouxado: ResultadoRisco = { ...controle, revisaoNaRelease: true };
    expect(situacao(afrouxado)).toBe('revisar');
    expect(regraDeControle(controle)).toBe(true);
    expect(regraDeControle(produto)).toBe(false);
    expect(regraDeControle(codigo)).toBe(false);
    expect(regraDeControle(null)).toBe(false);
  });
});

describe('resumo da release · montagem e texto', () => {
  it('Dado commits variados, Quando monta, Então conta toda classe 3 e o não classificado', () => {
    const r = montarResumo('v0.18.0', 'f'.repeat(40), [
      commit(1, produto),
      commit(2, controle),
      commit(3, codigo),
      commit(4, null),
    ]);
    expect(r.revisar).toBe(3);
    expect(r.itens.map((i) => [i.pr, i.situacao, i.regraDeControle])).toEqual([
      [1001, 'revisar', false],
      [1002, 'revisar', true],
      [1003, 'fora-da-classe-3', false],
      [1004, 'revisar', false],
    ]);
    expect(r.itens.map((i) => [i.pr, i.situacao])).toEqual([
      [1001, 'revisar'],
      [1002, 'revisar'],
      [1003, 'fora-da-classe-3'],
      [1004, 'revisar'],
    ]);
    expect(r.itens[3].motivos).toEqual([]);
    expect(r.itens[0].motivos).toEqual(produto.motivos);
  });

  it('Dado só classe 1 e 2, Quando formata, Então diz que não há classe 3 para revisar', () => {
    const texto = formatarResumo(
      montarResumo('v0.18.0', 'f'.repeat(40), [
        commit(3, codigo),
        commit(5, { ...produto, classe: 2 }),
      ]),
      'dono/repo',
    );
    expect(texto).toBe(
      [
        '### Classe 3 desde v0.18.0 (ADR-122)',
        '',
        'Nada de classe 3 para você revisar nesta release.',
        '',
        '2 commits na main de v0.18.0 até `ffffffff`.',
      ].join('\n'),
    );
  });

  it('Dado classe 3 de controle, Quando formata, Então entra na lista de revisão com a nota da regra', () => {
    const texto = formatarResumo(
      montarResumo('v0.18.0', 'f'.repeat(40), [
        commit(2, controle),
        commit(3, codigo),
      ]),
      'dono/repo',
    );
    expect(texto).toBe(
      [
        '### Classe 3 desde v0.18.0 (ADR-122)',
        '',
        '**1 para você revisar antes de aprovar o Environment `producao`:**',
        '',
        '- [`02aaaaaa`](https://github.com/dono/repo/commit/02aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) (título cita [#1002](https://github.com/dono/repo/pull/1002)) feat: item 2 (#1002): workflow em `.github/workflows/ci.yml` _(regra de controle: o portão pede clique no PR)_',
        '',
        '2 commits na main de v0.18.0 até `ffffffff`.',
      ].join('\n'),
    );
    expect(texto).not.toContain('Com clique no PR');
  });

  it('Dado itens a revisar, Quando formata, Então os lista primeiro, com o commit não classificado e sem PR', () => {
    const texto = formatarResumo(
      montarResumo('v0.18.0', 'f'.repeat(40), [
        commit(1, produto),
        commit(4, null, 'chore: direto na main'),
      ]),
      'dono/repo',
    );
    expect(texto).toBe(
      [
        '### Classe 3 desde v0.18.0 (ADR-122)',
        '',
        '**2 para você revisar antes de aprovar o Environment `producao`:**',
        '',
        '- [`01aaaaaa`](https://github.com/dono/repo/commit/01aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) (título cita [#1001](https://github.com/dono/repo/pull/1001)) feat: item 1 (#1001): auth em `src/proxy.ts`',
        '- [`04aaaaaa`](https://github.com/dono/repo/commit/04aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) chore: direto na main: **não classificado**, leia o diff do commit',
        '',
        '2 commits na main de v0.18.0 até `ffffffff`.',
      ].join('\n'),
    );
  });

  it('Dado um commit que muda o classificador, Quando monta, Então todo commit seguinte entra como não classificado', () => {
    // Revisão rodada 3: uma regra de produto nova tira o clique no PR e o juiz da publicação anterior nem a vê.
    const juiz = risco(['scripts/release/classificar-risco-lib.ts']);
    const r = montarResumo('v1', 'f'.repeat(40), [
      { ...commit(1, codigo), arquivos: ['src/app/a.ts'] },
      {
        ...commit(2, juiz),
        arquivos: ['scripts/release/classificar-risco-lib.ts'],
      },
      {
        ...commit(3, codigo),
        arquivos: ['src/lib/consent/gate.ts', '.changeset/x.md'],
      },
      commit(4, codigo),
    ]);
    expect(
      r.itens.map((i) => [
        i.pr,
        i.situacao,
        i.juizMudouEm?.slice(0, 2) ?? null,
      ]),
    ).toEqual([
      [1001, 'fora-da-classe-3', null],
      [1002, 'revisar', null],
      [1003, 'revisar', '02'],
      [1004, 'revisar', '02'],
    ]);
    expect(r.revisar).toBe(3);
    const texto = formatarResumo(r, 'd/r');
    expect(texto).toContain(
      '- [`03aaaaaa`](https://github.com/d/r/commit/03aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) (título cita [#1003](https://github.com/d/r/pull/1003)) feat: item 3 (#1003): **não classificado**, o classificador mudou em `02aaaaaa` depois da última publicação; leia o diff do commit',
    );
  });

  it.each([
    [
      'arquivo do portão pelo diff',
      { arquivos: ['scripts/gate/base.ts'] },
      true,
    ],
    [
      'renomeado para fora do juiz',
      { arquivos: ['scripts/release/x.ts', 'scripts/x.ts'] },
      true,
    ],
    [
      'motivo portao sem diff',
      { risco: risco(['package.json'], null, [], ['check:risco']) },
      true,
    ],
    ['só produto', { arquivos: ['src/x.ts'] }, false],
    ['script fora do juiz', { arquivos: ['scripts/seed-dev.ts'] }, false],
  ])(
    'Dado %s, Quando confere se muda o juiz, Então %s',
    (_, extra, esperado) => {
      expect(mudaOJuiz({ ...commit(1, codigo), ...extra })).toBe(esperado);
    },
  );

  it('Dado classe 3 com outros arquivos no commit, Quando formata, Então conta os que os motivos não nomeiam', () => {
    const comTesteApagado = {
      ...commit(1, produto),
      arquivos: ['src/proxy.ts', 'tests/api/login-hardening.test.ts'],
    };
    const doisOutros = {
      ...commit(2, produto),
      arquivos: ['src/proxy.ts', 'a.md', 'b.md', 'b.md'],
    };
    const so = { ...commit(3, produto), arquivos: ['src/proxy.ts'] };
    const r = montarResumo('v1', 'f'.repeat(40), [
      comTesteApagado,
      doisOutros,
      so,
    ]);
    expect(r.itens.map((i) => i.outrosArquivos)).toEqual([1, 2, 0]);
    const linhas = formatarResumo(r, 'd/r').split('\n');
    expect(linhas[4]).toMatch(
      /: auth em `src\/proxy\.ts` \(\+1 outro arquivo no commit\)$/,
    );
    expect(linhas[5]).toMatch(
      /: auth em `src\/proxy\.ts` \(\+2 outros arquivos no commit\)$/,
    );
    expect(linhas[6]).toMatch(/: auth em `src\/proxy\.ts`$/);
  });

  it('Dado mais itens que o limite, Quando formata, Então avisa da release grande; no limite, não', () => {
    const no = Array.from({ length: LIMITE_ITENS_REVISAR }, (_, i) =>
      commit(i + 1, produto),
    );
    const acima = [...no, commit(LIMITE_ITENS_REVISAR + 1, produto)];
    expect(
      formatarResumo(montarResumo('v1', 'f'.repeat(40), no), 'd/r'),
    ).not.toContain('Release grande');
    expect(
      formatarResumo(montarResumo('v1', 'f'.repeat(40), acima), 'd/r'),
    ).toContain(
      `Release grande: ${LIMITE_ITENS_REVISAR + 1} itens passam do limite de ${LIMITE_ITENS_REVISAR}. Considere publicar em partes.`,
    );
  });

  it('Dado assunto ou arquivo com marcação, Quando formata, Então não quebra a lista nem abre link', () => {
    const motivo: Motivo = {
      classe: 3,
      regra: 'auth',
      arquivo: 'src/a|b`c.ts',
      detalhe: 'x',
    };
    const sujo = commit(
      1,
      { ...produto, motivos: [motivo] },
      'feat: [clique](http://x) <b>\nlinha|2` (#1001)',
    );
    const linha = formatarResumo(
      montarResumo('v1', 'f'.repeat(40), [sujo]),
      'd/r',
    ).split('\n')[4];
    expect(linha).toBe(
      '- [`01aaaaaa`](https://github.com/d/r/commit/01aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) (título cita [#1001](https://github.com/d/r/pull/1001)) feat:  clique (http://x)  b  linha 2  (#1001): auth em `src/a b c.ts`',
    );
  });

  it('Dado vários arquivos por regra, Quando agrupa, Então nomeia os primeiros e conta o resto, sem repetir', () => {
    const m = (regra: string, arquivo?: string): Motivo => ({
      classe: 3,
      regra,
      arquivo,
      detalhe: 'x',
    });
    expect(ARQUIVOS_POR_REGRA).toBe(2);
    expect(
      agruparMotivos([
        m('cifra', 'a.ts'),
        m('auth', 'b.ts'),
        m('cifra', 'a.ts'),
        m('cifra', 'c.ts'),
        m('cifra', 'd.ts'),
        m('cifra', 'e.ts'),
      ]),
    ).toEqual(['cifra em `a.ts`, `c.ts` e mais 2', 'auth em `b.ts`']);
    expect(agruparMotivos([m('dependencia-sensivel')])).toEqual([
      'dependencia-sensivel em `(diff)`',
    ]);
    expect(agruparMotivos([m('a', 'x'), m('a', 'y')])).toEqual([
      'a em `x`, `y`',
    ]);
    expect(agruparMotivos([])).toEqual([]);
  });
});

describe('Feature: lista de arquivos que não deu para ler (ADR-122)', () => {
  it('Dado um commit sem a lista de arquivos, Quando monta, Então ele e os seguintes entram como não classificados', () => {
    expect(codigo.classe).toBeLessThan(3);
    const r = montarResumo('v1.0.0', 'b'.repeat(40), [
      { ...commit(1, null), arquivos: null },
      { ...commit(2, codigo), arquivos: ['src/app/a.ts'] },
    ]);
    expect(r.itens.map((i) => i.situacao)).toEqual(['revisar', 'revisar']);
    expect(r.itens[1]?.juizMudouEm).toBe(commit(1, null).sha);
    expect(r.revisar).toBe(2);
  });

  it('Dado a lista de arquivos lida, Quando monta, Então o commit seguinte abaixo da classe 3 fica fora do resumo', () => {
    const r = montarResumo('v1.0.0', 'b'.repeat(40), [
      { ...commit(1, null), arquivos: ['src/app/b.ts'] },
      { ...commit(2, codigo), arquivos: ['src/app/a.ts'] },
    ]);
    expect(r.itens.map((i) => i.situacao)).toEqual([
      'revisar',
      'fora-da-classe-3',
    ]);
    expect(r.itens[1]?.juizMudouEm).toBeNull();
  });
});
