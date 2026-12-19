import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type Achado,
  formatarResumoMaquinaMd,
  type MetaRodada,
  montarResumoMaquina,
  resultadosDoPlano,
} from '../../scripts/patrulha/lib';

// DEV-232: a rotina das correções roda sem a API do GitHub. A patrulha grava o resumo da rodada numa branch só de
// relatórios, e a rotina lê com git. Aqui ficam o formato do resumo e o script que grava na branch.

const root = path.resolve(import.meta.dirname, '../..');
const publicar = path.join(root, 'scripts/patrulha/publicar.sh');

const meta: MetaRodada = {
  data: '2026-12-18',
  geradoEm: '2026-12-18T05:40:00.000Z',
  sha: 'a'.repeat(40),
  ref: 'refs/heads/main',
  evento: 'schedule',
  runUrl: 'https://github.com/o/r/actions/runs/1',
  aplicado: true,
  jobs: { integracao: { result: 'success' }, 'e2e-dev': { result: 'failure' } },
};

const quebrado: Achado = {
  chave: 'aaaaaaaaaaaa',
  titulo: 'Patrulha: E2E quebrado em e2e/login.spec.ts:10',
  oQue: 'Falhou nas 5 repetições.',
  reproducao: ['CI=1 npx playwright test e2e/login.spec.ts:10 --retries=0'],
  erro: 'x'.repeat(800),
  classe: 'quebrado',
  rotulos: ['patrulha', 'bug'],
};

const audit: Achado = {
  chave: 'bbbbbbbbbbbb',
  titulo: 'Patrulha: npm audit acusa high em pacote-x',
  oQue: 'Vulnerabilidade high.',
  reproducao: ['npm audit --omit=dev'],
  rotulos: ['patrulha'],
};

describe('montarResumoMaquina', () => {
  it('leva cada achado com a issue que recebeu, o resultado de cada job e o erro curto', () => {
    const r = montarResumoMaquina(
      [quebrado, audit, quebrado],
      [
        {
          chave: quebrado.chave,
          acao: 'criar',
          numero: 1201,
          titulo: quebrado.titulo,
        },
        {
          chave: audit.chave,
          acao: 'atualizar',
          numero: 1180,
          titulo: audit.titulo,
        },
      ],
      meta,
    );
    expect(r.versao).toBe(1);
    expect(r.sha).toBe(meta.sha);
    expect(r.aplicado).toBe(true);
    expect(r.jobs).toEqual({ integracao: 'success', 'e2e-dev': 'failure' });
    expect(r.achados).toHaveLength(2);
    expect(r.achados[0]).toMatchObject({
      classe: 'quebrado',
      issue: { acao: 'criar', numero: 1201 },
    });
    expect(r.achados[0].erro?.length).toBeLessThan(quebrado.erro?.length ?? 0);
    expect(r.achados[0].erro).toMatch(/\[…cortado\]$/);
    expect(r.achados[1]).toMatchObject({
      classe: null,
      erro: null,
      issue: { acao: 'atualizar', numero: 1180 },
    });
  });

  it('no ensaio a issue nova fica sem número e a existente mantém o dela', () => {
    const plano = resultadosDoPlano([
      {
        acao: 'criar',
        chave: quebrado.chave,
        titulo: quebrado.titulo,
        corpo: '',
        rotulos: [],
      },
      {
        acao: 'atualizar',
        chave: audit.chave,
        numero: 1180,
        titulo: audit.titulo,
        corpo: '',
      },
    ]);
    const r = montarResumoMaquina([quebrado, audit], plano, {
      ...meta,
      aplicado: false,
    });
    expect(r.achados.map((a) => a.issue)).toEqual([
      { acao: 'criar', numero: null },
      { acao: 'atualizar', numero: 1180 },
    ]);
  });
});

describe('formatarResumoMaquinaMd', () => {
  it('noite limpa diz que não há achado', () => {
    const md = formatarResumoMaquinaMd(montarResumoMaquina([], [], meta));
    expect(md).toContain('# Patrulha noturna, 2026-12-18');
    expect(md).toContain('Noite limpa: nenhum achado.');
  });

  it('ensaio avisa que nenhuma issue foi tocada e lista a reprodução', () => {
    const r = montarResumoMaquina([quebrado], resultadosDoPlano([]), {
      ...meta,
      aplicado: false,
    });
    const md = formatarResumoMaquinaMd(r);
    expect(md).toContain('ensaio, nenhuma issue foi tocada');
    expect(md).toContain('- Classe: quebrado');
    expect(md).toContain(
      'CI=1 npx playwright test e2e/login.spec.ts:10 --retries=0',
    );
  });
});

describe('run.ts relatorio --saida', () => {
  it('grava resumo.json e resumo.md mesmo no ensaio, sem token', () => {
    const tmp = mkdtempSync(path.join(tmpdir(), 'patrulha-saida-'));
    const dir = path.join(tmp, 'relatorios');
    mkdirSync(dir);
    execFileSync(
      'npx',
      [
        'tsx',
        'scripts/patrulha/run.ts',
        'relatorio',
        '--dir',
        dir,
        '--repo',
        'o/r',
        '--run-url',
        'https://x/1',
        '--saida',
        path.join(tmp, 'resumo'),
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          GITHUB_TOKEN: '',
          GITHUB_STEP_SUMMARY: '',
          GITHUB_SHA: 'b'.repeat(40),
          PATRULHA_JOBS: '{}',
        },
        encoding: 'utf8',
      },
    );
    const r = JSON.parse(
      readFileSync(path.join(tmp, 'resumo', 'resumo.json'), 'utf8'),
    );
    expect(r).toMatchObject({
      versao: 1,
      aplicado: false,
      sha: 'b'.repeat(40),
      runUrl: 'https://x/1',
    });
    expect(
      readFileSync(path.join(tmp, 'resumo', 'resumo.md'), 'utf8'),
    ).toContain('# Patrulha noturna,');
  });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function preparar(): { remoto: string; resumo: string } {
  const tmp = mkdtempSync(path.join(tmpdir(), 'patrulha-pub-'));
  const remoto = path.join(tmp, 'remoto.git');
  git(tmp, 'init', '-q', '--bare', remoto);
  const resumo = path.join(tmp, 'resumo');
  mkdirSync(resumo);
  return { remoto, resumo };
}

function escreverResumo(pasta: string, data: string): void {
  writeFileSync(
    path.join(pasta, 'resumo.json'),
    JSON.stringify({ versao: 1, data }),
  );
  writeFileSync(path.join(pasta, 'resumo.md'), `# Patrulha noturna, ${data}\n`);
}

function rodar(resumo: string, ramo: string, remoto: string, runId: string) {
  return spawnSync('bash', [publicar, resumo, ramo, remoto], {
    env: { ...process.env, RUN_ID: runId },
    encoding: 'utf8',
  });
}

function arquivos(remoto: string, ramo: string): string[] {
  return git(remoto, 'ls-tree', '-r', '--name-only', ramo)
    .split('\n')
    .filter(Boolean)
    .sort();
}

describe('publicar.sh', () => {
  it('cria a branch na primeira rodada e acrescenta as seguintes, com o último sempre em ultimo.json', () => {
    const { remoto, resumo } = preparar();
    const hoje = new Date().toISOString().slice(0, 10);
    escreverResumo(resumo, hoje);
    expect(rodar(resumo, 'patrulha/relatorios', remoto, '11').status).toBe(0);
    expect(rodar(resumo, 'patrulha/relatorios', remoto, '12').status).toBe(0);
    expect(arquivos(remoto, 'patrulha/relatorios')).toEqual([
      `historico/${hoje}-11.json`,
      `historico/${hoje}-11.md`,
      `historico/${hoje}-12.json`,
      `historico/${hoje}-12.md`,
      'ultimo.json',
      'ultimo.md',
    ]);
    expect(
      JSON.parse(git(remoto, 'show', 'patrulha/relatorios:ultimo.json')),
    ).toEqual({ versao: 1, data: hoje });
    // Nunca cria nem mexe em outra branch.
    expect(
      git(remoto, 'for-each-ref', '--format=%(refname)', 'refs/heads'),
    ).toBe('refs/heads/patrulha/relatorios');
  });

  it('apaga do histórico o que passou de 14 dias', () => {
    const { remoto, resumo } = preparar();
    escreverResumo(resumo, '2000-01-01');
    expect(rodar(resumo, 'patrulha/relatorios', remoto, '1').status).toBe(0);
    const hoje = new Date().toISOString().slice(0, 10);
    escreverResumo(resumo, hoje);
    expect(rodar(resumo, 'patrulha/relatorios', remoto, '2').status).toBe(0);
    expect(arquivos(remoto, 'patrulha/relatorios')).toEqual([
      `historico/${hoje}-2.json`,
      `historico/${hoje}-2.md`,
      'ultimo.json',
      'ultimo.md',
    ]);
  });

  it('recusa qualquer ramo que não seja patrulha/relatorios ou patrulha/ensaio', () => {
    const { remoto, resumo } = preparar();
    escreverResumo(resumo, '2026-12-18');
    for (const ramo of ['main', 'patrulha/relatorios-x', 'feat/patrulha']) {
      const r = rodar(resumo, ramo, remoto, '1');
      expect(r.status, ramo).toBe(2);
    }
    expect(git(remoto, 'for-each-ref', 'refs/heads')).toBe('');
  });

  it('sem resumo falha alto em vez de gravar uma rodada vazia', () => {
    const { remoto, resumo } = preparar();
    const r = rodar(resumo, 'patrulha/ensaio', remoto, '1');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('sem resumo.json');
  });
});
