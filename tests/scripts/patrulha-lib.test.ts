import { describe, expect, it } from 'vitest';
import {
  type Achado,
  achadoE2E,
  achadosAudit,
  achadosJobs,
  achadosVitest,
  achadoWorkflow,
  chaveDaIssue,
  classificar,
  contarRepeticoes,
  errosGlobaisPlaywright,
  falhasPlaywright,
  formatarCorpo,
  formatarResumo,
  type IssueAberta,
  idDoTeste,
  limparErro,
  type PwRelatorio,
  planejar,
} from '../../scripts/patrulha/lib';

// Patrulha noturna (ADR-123): as regras que viram relatório em issue. Os relatórios abaixo têm o formato do
// `--reporter=json` do Playwright 1.61 e do Vitest 4, conferido com saída real ao escrever o script.

const relatorioPw: PwRelatorio = {
  suites: [
    {
      title: 'sessao-expirada.spec.ts',
      file: 'sessao-expirada.spec.ts',
      specs: [
        {
          title: 'volta ao login',
          file: 'sessao-expirada.spec.ts',
          line: 48,
          tests: [
            {
              status: 'flaky',
              results: [
                {
                  status: 'failed',
                  error: { message: '\u001b[31mTimeout\u001b[39m 5000ms' },
                },
                { status: 'passed' },
              ],
            },
          ],
        },
      ],
      suites: [
        {
          title: 'ficha',
          file: 'sessao-expirada.spec.ts',
          specs: [
            {
              title: 'abre a ficha',
              file: 'sessao-expirada.spec.ts',
              line: 90,
              tests: [
                {
                  status: 'unexpected',
                  results: [
                    { status: 'failed', error: { message: 'expect falhou' } },
                  ],
                },
              ],
            },
            {
              title: 'passa',
              file: 'sessao-expirada.spec.ts',
              line: 120,
              tests: [{ status: 'expected', results: [{ status: 'passed' }] }],
            },
          ],
        },
      ],
    },
  ],
  errors: [{ message: 'global-setup: servidor não subiu' }],
};

const rodada = {
  data: '2026-12-18',
  runUrl: 'https://github.com/o/r/actions/runs/1',
};

describe('falhasPlaywright', () => {
  it('pega os testes que falharam e os que só passaram no retry, com arquivo:linha e título completo', () => {
    const falhas = falhasPlaywright(relatorioPw, 'e2e');
    expect(falhas).toEqual([
      {
        local: 'e2e/sessao-expirada.spec.ts:48',
        arquivo: 'e2e/sessao-expirada.spec.ts',
        titulo: 'volta ao login',
        erro: 'Timeout 5000ms',
        soNoRetry: true,
      },
      {
        local: 'e2e/sessao-expirada.spec.ts:90',
        arquivo: 'e2e/sessao-expirada.spec.ts',
        titulo: 'ficha › abre a ficha',
        erro: 'expect falhou',
        soNoRetry: false,
      },
    ]);
  });

  it('relatório sem suites não tem falha', () => {
    expect(falhasPlaywright({}, 'e2e')).toEqual([]);
  });

  it('lê os erros fora de teste', () => {
    expect(errosGlobaisPlaywright(relatorioPw)).toEqual([
      'global-setup: servidor não subiu',
    ]);
  });
});

describe('classificar e contarRepeticoes', () => {
  it('nenhuma repetição que passou é quebrado; alguma é instável; sem repetição não decide', () => {
    expect(classificar({ total: 5, passaram: 0 })).toBe('quebrado');
    expect(classificar({ total: 5, passaram: 3 })).toBe('instavel');
    expect(classificar({ total: 5, passaram: 5 })).toBe('instavel');
    expect(classificar(undefined)).toBe('sem-repeticao');
    expect(classificar({ total: 0, passaram: 0 })).toBe('sem-repeticao');
  });

  it('soma as tentativas das rodadas de repetição por arquivo e título', () => {
    const rep: PwRelatorio = {
      suites: [
        {
          title: 'a.spec.ts',
          file: 'a.spec.ts',
          specs: [
            {
              title: 't',
              file: 'a.spec.ts',
              line: 3,
              tests: [
                { status: 'expected', results: [{ status: 'passed' }] },
                { status: 'unexpected', results: [{ status: 'failed' }] },
                { status: 'unexpected', results: [{ status: 'timedOut' }] },
              ],
            },
          ],
        },
      ],
    };
    expect(
      contarRepeticoes([rep, rep], 'e2e').get(
        idDoTeste({ arquivo: 'e2e/a.spec.ts', titulo: 't' }),
      ),
    ).toEqual({ total: 6, passaram: 2 });
  });

  it('dois testes na mesma linha (laço de viewports) não somam a contagem um do outro', () => {
    const rodada: PwRelatorio = {
      suites: [
        {
          title: 'p.spec.ts',
          file: 'p.spec.ts',
          specs: [
            {
              title: 'celular',
              file: 'p.spec.ts',
              line: 160,
              tests: [
                { status: 'unexpected', results: [{ status: 'failed' }] },
              ],
            },
            {
              title: 'desktop',
              file: 'p.spec.ts',
              line: 160,
              tests: [{ status: 'expected', results: [{ status: 'passed' }] }],
            },
          ],
        },
      ],
    };
    const contagem = contarRepeticoes(Array(5).fill(rodada), 'e2e');
    const celular = contagem.get(
      idDoTeste({ arquivo: 'e2e/p.spec.ts', titulo: 'celular' }),
    );
    expect(celular).toEqual({ total: 5, passaram: 0 });
    expect(classificar(celular)).toBe('quebrado');
  });
});

describe('achadoE2E', () => {
  const [flaky, quebrado] = falhasPlaywright(relatorioPw, 'e2e');
  const comando = [
    'npm run build',
    'npx playwright test -c playwright.prod.config.ts',
  ];

  it('a reprodução repete só aquele teste, sem retry, depois do preparo', () => {
    const a = achadoE2E(quebrado, comando, { total: 5, passaram: 0 });
    expect(a.reproducao).toEqual([
      'npm run build',
      'for i in 1 2 3 4 5; do npx playwright test -c playwright.prod.config.ts e2e/sessao-expirada.spec.ts:90 --retries=0; done',
    ]);
    expect(a.classe).toBe('quebrado');
    expect(a.titulo).toBe(
      'Patrulha: E2E quebrado em e2e/sessao-expirada.spec.ts:90',
    );
    expect(a.rotulos).toEqual(['patrulha', 'bug']);
  });

  it('flaky sem repetição continua instável; repetição que nunca passa vira quebrado', () => {
    expect(achadoE2E(flaky, comando, undefined).classe).toBe('instavel');
    expect(achadoE2E(flaky, comando, undefined).oQue).not.toContain(
      'undefined',
    );
    expect(achadoE2E(flaky, comando, { total: 5, passaram: 0 }).classe).toBe(
      'quebrado',
    );
    expect(achadoE2E(quebrado, comando, undefined).titulo).toContain(
      'E2E com falha em',
    );
  });

  it('a chave não muda quando o teste troca de linha nem de classe, e muda entre configurações', () => {
    const outraLinha = { ...quebrado, local: 'e2e/sessao-expirada.spec.ts:95' };
    const a = achadoE2E(quebrado, comando, { total: 5, passaram: 0 });
    expect(
      achadoE2E(outraLinha, comando, { total: 5, passaram: 2 }).chave,
    ).toBe(a.chave);
    expect(
      achadoE2E(quebrado, ['npx playwright test'], undefined).chave,
    ).not.toBe(a.chave);
  });
});

describe('achadosVitest', () => {
  it('um achado por caso que falhou e um por arquivo que nem carregou', () => {
    const achados = achadosVitest(
      {
        testResults: [
          {
            name: '/repo/tests/integration/a.test.ts',
            status: 'failed',
            assertionResults: [
              {
                fullName: 'grupo caso "x"',
                status: 'failed',
                failureMessages: ['AssertionError'],
              },
              { fullName: 'ok', status: 'passed' },
            ],
          },
          {
            name: '/repo/tests/integration/b.test.ts',
            status: 'failed',
            message: 'Cannot find module',
            assertionResults: [],
          },
          {
            name: '/repo/tests/integration/c.test.ts',
            status: 'passed',
            assertionResults: [],
          },
        ],
      },
      '/repo',
      'vitest.integracao.config.mts',
    );
    expect(achados.map((a) => a.reproducao[0])).toEqual([
      `npx vitest run -c vitest.integracao.config.mts tests/integration/a.test.ts -t 'grupo caso "x"'`,
      'npx vitest run -c vitest.integracao.config.mts tests/integration/b.test.ts',
    ]);
    expect(achados[1].erro).toBe('Cannot find module');
  });

  it('o filtro -t escapa a regex e as aspas do shell', () => {
    const [a] = achadosVitest(
      {
        testResults: [
          {
            name: '/repo/t.ts',
            status: 'failed',
            assertionResults: [
              {
                fullName: "auditoria (ADR-075, Postgres real) d'água $HOME",
                status: 'failed',
              },
            ],
          },
        ],
      },
      '/repo',
      'c.mts',
    );
    expect(a.reproducao[0]).toBe(
      `npx vitest run -c c.mts t.ts -t 'auditoria \\(ADR-075, Postgres real\\) d'\\''água \\$HOME'`,
    );
  });

  it('setup global que falha sem rodar caso nenhum vira achado, não noite limpa', () => {
    const titulo = (r: Parameters<typeof achadosVitest>[0]) =>
      achadosVitest(r, '/repo', 'c.mts').map((a) => a.titulo);
    expect(
      titulo({ success: false, numTotalTests: 0, testResults: [] }),
    ).toEqual(['Patrulha: a integração não rodou os testes']);
    expect(
      titulo({
        success: false,
        numTotalTests: 1,
        testResults: [
          {
            name: '/repo/t.ts',
            status: 'passed',
            assertionResults: [{ fullName: 'x', status: 'passed' }],
          },
        ],
      }),
    ).toEqual(['Patrulha: a integração não rodou os testes']);
    expect(
      titulo({
        success: true,
        numTotalTests: 1,
        testResults: [
          {
            name: '/repo/t.ts',
            status: 'passed',
            assertionResults: [{ fullName: 'x', status: 'passed' }],
          },
        ],
      }),
    ).toEqual([]);
  });

  it('relatório só com casos ignorados não conta como integração que rodou', () => {
    const [a] = achadosVitest(
      {
        success: true,
        numTotalTests: 2,
        testResults: [
          {
            name: '/repo/t.ts',
            status: 'passed',
            assertionResults: [
              { fullName: 'x', status: 'skipped' },
              { fullName: 'y', status: 'todo' },
            ],
          },
        ],
      },
      '/repo',
      'c.mts',
    );
    expect(a?.titulo).toBe('Patrulha: a integração não rodou os testes');
    expect(a?.oQue).toContain('sem rodar nenhum caso');
  });
});

describe('achadosAudit', () => {
  it('só high e critical, em ordem de nome', () => {
    const achados = achadosAudit({
      vulnerabilities: {
        zeta: { severity: 'critical', fixAvailable: true },
        alfa: { severity: 'high', range: '<2.0.0', fixAvailable: false },
        meio: { severity: 'moderate' },
      },
    });
    expect(achados.map((a) => a.titulo)).toEqual([
      'Patrulha: vulnerabilidade high em alfa (produção)',
      'Patrulha: vulnerabilidade critical em zeta (produção)',
    ]);
  });

  it('audit que não rodou (registro fora do ar) vira achado, não noite limpa', () => {
    // Formato real do npm 11 com o registro inacessível: `message` e `error`, sem `vulnerabilities`.
    const achados = achadosAudit({
      message:
        'request to http://127.0.0.1:9/-/npm/v1/security/advisories/bulk failed',
      error: { summary: '', detail: '' },
    });
    expect(achados.map((a) => a.titulo)).toEqual([
      'Patrulha: o npm audit não rodou',
    ]);
    expect(achados[0].erro).toContain('advisories/bulk failed');
  });
});

describe('achadoWorkflow', () => {
  const run = (conclusion: string | null, dia: string) => ({
    conclusion,
    created_at: `2026-12-${dia}T10:00:00Z`,
    html_url: `https://github.com/dono/repo/actions/runs/${dia}`,
  });

  it('conta as falhas seguidas desde a primeira, pulando o que ainda roda', () => {
    const a = achadoWorkflow('Staging', [
      run(null, '17'),
      run('failure', '16'),
      run('failure', '15'),
      run('success', '14'),
    ]);
    expect(a?.oQue).toBe(
      'As últimas 2 execuções na main falharam, desde 2026-12-15. A última: https://github.com/dono/repo/actions/runs/16',
    );
    expect(a?.reproducao[1]).toBe('gh run view 16 -R dono/repo --log-failed');
  });

  it('último verde não é achado', () => {
    expect(
      achadoWorkflow('CI', [run('success', '17'), run('failure', '16')]),
    ).toBeNull();
    expect(achadoWorkflow('CI', [])).toBeNull();
  });
});

describe('achadosJobs', () => {
  const exigidos = {
    'e2e-prod': ['e2e-prod-1.json', 'e2e-prod-2.json', 'e2e-prod-3.json'],
    'e2e-dev': ['e2e-dev.json', 'e2e-console.json'],
  };
  const runUrl = 'https://github.com/dono/repo/actions/runs/99';

  it('job que falhou sem relatório vira achado; com relatório, o relatório já fala por ele', () => {
    const achados = achadosJobs(
      {
        build: { result: 'failure' },
        'e2e-dev': { result: 'failure' },
        estado: { result: 'success' },
      },
      ['e2e-dev.json', 'e2e-console.json'],
      exigidos,
      runUrl,
    );
    expect(achados.map((a) => a.titulo)).toEqual([
      'Patrulha: o job build terminou em failure sem relatório',
    ]);
  });

  it('shard que caiu sem relatório vira achado mesmo com os outros shards limpos', () => {
    const achados = achadosJobs(
      { 'e2e-prod': { result: 'failure' } },
      ['e2e-prod-1.json', 'e2e-prod-3.json'],
      exigidos,
      runUrl,
    );
    expect(achados.map((a) => a.titulo)).toEqual([
      'Patrulha: o job e2e-prod não deixou e2e-prod-2.json',
    ]);
    expect(achados[0].reproducao).toEqual([
      'gh run view 99 -R dono/repo --log-failed',
    ]);
  });

  it('relatório que falta num job verde também aparece; job pulado não', () => {
    expect(
      achadosJobs(
        { 'e2e-dev': { result: 'success' } },
        ['e2e-dev.json'],
        exigidos,
        runUrl,
      ).map((a) => a.titulo),
    ).toEqual(['Patrulha: o job e2e-dev não deixou e2e-console.json']);
    expect(
      achadosJobs({ 'e2e-prod': { result: 'skipped' } }, [], exigidos, runUrl),
    ).toEqual([]);
  });
});

describe('limparErro', () => {
  it('corta erro longo', () => {
    const e = limparErro('x'.repeat(2000));
    expect(e.length).toBeLessThan(1600);
    expect(e.endsWith('[…cortado]')).toBe(true);
  });
});

describe('planejar', () => {
  const achado: Achado = {
    chave: 'abcdef012345',
    titulo: 'Patrulha: E2E instável em e2e/a.spec.ts:3',
    oQue: 'x',
    reproducao: ['npx playwright test e2e/a.spec.ts:3'],
    rotulos: ['patrulha', 'flaky'],
  };

  it('achado novo cria uma issue com a chave no corpo', () => {
    const [acao] = planejar([achado], [], rodada);
    expect(acao.acao).toBe('criar');
    expect(chaveDaIssue(acao.corpo)).toBe('abcdef012345');
    expect(acao.corpo).toContain(
      '- Vista em 1 rodada; primeira em 2026-12-18, última em 2026-12-18.',
    );
  });

  it('achado repetido na mesma rodada vira uma ação só', () => {
    expect(planejar([achado, { ...achado }], [], rodada)).toHaveLength(1);
  });

  it('achado já aberto atualiza a issue, troca o título e conta a rodada uma vez por dia', () => {
    const corpo = formatarCorpo(
      achado,
      { data: '2026-12-15', runUrl: 'u' },
      2,
      '2026-12-14',
    );
    const aberta: IssueAberta = { number: 42, title: 'antigo', body: corpo };
    const quebrado = {
      ...achado,
      titulo: 'Patrulha: E2E quebrado em e2e/a.spec.ts:3',
    };
    const [acao] = planejar([quebrado], [aberta], rodada);
    expect(acao).toMatchObject({
      acao: 'atualizar',
      numero: 42,
      titulo: quebrado.titulo,
    });
    expect(acao.corpo).toContain(
      '- Vista em 3 rodadas; primeira em 2026-12-14, última em 2026-12-18.',
    );

    const mesmoDia: IssueAberta = { number: 42, title: 'x', body: acao.corpo };
    const [deNovo] = planejar([quebrado], [mesmoDia], rodada);
    expect(deNovo.corpo).toContain('- Vista em 3 rodadas;');
  });

  it('rodar o plano duas vezes sobre o resultado não cria issue nova (idempotente)', () => {
    const primeira = planejar([achado], [], rodada);
    const abertas = primeira.map((a, i) => ({
      number: i + 1,
      title: 't',
      body: a.corpo,
    }));
    expect(
      planejar([achado], abertas, rodada).every((a) => a.acao === 'atualizar'),
    ).toBe(true);
  });

  it('classe que muda troca só os rótulos de classe; rótulos iguais não geram troca', () => {
    const quebrou: Achado = { ...achado, rotulos: ['patrulha', 'bug'] };
    const aberta: IssueAberta = {
      number: 5,
      title: 't',
      body: `<!-- patrulha:chave=${achado.chave} -->`,
      labels: [{ name: 'patrulha' }, { name: 'flaky' }, { name: 'p1' }],
    };
    const [acao] = planejar([quebrou], [aberta], rodada);
    expect(acao.acao === 'atualizar' && acao.rotulos).toEqual([
      'patrulha',
      'p1',
      'bug',
    ]);
    const igual = {
      ...aberta,
      labels: [{ name: 'patrulha' }, { name: 'bug' }],
    };
    const [semTroca] = planejar([quebrou], [igual], rodada);
    expect(semTroca.acao === 'atualizar' && semTroca.rotulos).toBeUndefined();
  });

  it('issue aberta cujo achado sumiu não recebe ação (fechar é de quem corrige)', () => {
    const aberta: IssueAberta = {
      number: 7,
      title: 't',
      body: '<!-- patrulha:chave=111111111111 -->',
    };
    expect(planejar([], [aberta], rodada)).toEqual([]);
  });

  it('crase tripla no erro não quebra o bloco de código do corpo', () => {
    const corpo = formatarCorpo(
      { ...achado, erro: 'a ``` b' },
      rodada,
      1,
      rodada.data,
    );
    expect(corpo).toContain("a ''' b");
  });
});

describe('formatarResumo', () => {
  it('noite limpa diz que não há achado', () => {
    expect(formatarResumo([], [], true)).toContain('Noite limpa');
  });

  it('ensaio avisa que não tocou em issue', () => {
    const a: Achado = {
      chave: 'c',
      titulo: 'Patrulha: x | y',
      oQue: '',
      reproducao: [],
      rotulos: [],
    };
    const resumo = formatarResumo(
      [a],
      [{ acao: 'atualizar', chave: 'c', numero: 9, titulo: 't', corpo: '' }],
      false,
    );
    expect(resumo).toContain('ensaio');
    expect(resumo).toContain('| x \\| y | — | atualiza #9 |');
  });
});
