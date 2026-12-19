import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ADR-123: a patrulha noturna só relata. Este teste guarda o contrato do workflow: horário, permissões mínimas,
 * nenhum segredo, issue só na `main` fora de PR, ações fixadas por SHA e o relatório rodando mesmo quando um job cai.
 */
const root = path.resolve(import.meta.dirname, '../..');
const source = readFileSync(
  path.join(root, '.github/workflows/patrulha-noturna.yml'),
  'utf8',
);

function bloco(name: string): string {
  const lines = source.split('\n');
  const start = lines.indexOf(`  ${name}:`);
  expect(start, `job ${name}`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^ {2}\S/.test(l));
  return rest.slice(0, end === -1 ? undefined : end).join('\n');
}

/** O `run: |` do último passo do relatório que roda script: decide entre ensaio e `--aplicar`. */
function passoDoRelatorio(): string {
  const lines = bloco('relatorio').split('\n');
  const runAt = lines.findLastIndex((l) => l.trim() === '- run: |');
  // O passo acaba no próximo item da lista de passos (o upload do resumo vem depois dele).
  const recuo = lines[runAt]?.match(/^ */)?.[0].length ?? 0;
  const resto = lines.slice(runAt + 1);
  const fim = resto.findIndex(
    (l) => l.trim() && (l.match(/^ */)?.[0].length ?? 0) <= recuo,
  );
  const body = resto.slice(0, fim === -1 ? undefined : fim);
  const indent = body[0]?.match(/^ */)?.[0].length ?? 0;
  return body
    .filter((l) => l.trim())
    .map((l) => l.slice(indent))
    .join('\n');
}

function argumentosDoRelatorio(env: Record<string, string>): string {
  // Troca o `npx tsx ...` por um eco dos argumentos: o que interessa é se `--aplicar` entra.
  const script = passoDoRelatorio().replace(
    /npx tsx scripts\/patrulha\/run\.ts/,
    'echo',
  );
  return execFileSync('bash', ['-e', '-c', script], {
    env: { ...process.env, REPO: 'o/r', RUN_URL: 'u', ...env },
    encoding: 'utf8',
  }).trim();
}

describe('patrulha-noturna.yml', () => {
  it('roda às 05:17 UTC (02:17 em Brasília), por disparo manual e no PR que muda a patrulha', () => {
    expect(source).toContain('- cron: "17 5 * * *"');
    expect(source).toContain('workflow_dispatch:');
    expect(source).toMatch(
      /pull_request:\n {4}paths:\n {6}- "\.github\/workflows\/patrulha-noturna\.yml"\n {6}- "scripts\/patrulha\/\*\*"/,
    );
  });

  it('não usa segredo e só o relatório escreve em issue', () => {
    expect(source).not.toMatch(/secrets\./);
    expect(source).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(source.match(/issues: write/g)).toHaveLength(1);
    expect(bloco('relatorio')).toContain('issues: write');
    expect(bloco('estado')).toMatch(/permissions:\n {6}actions: read/);
  });

  it('não faz checkout com credencial e fixa toda ação por SHA', () => {
    const usos = [...source.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    expect(usos.length).toBeGreaterThan(0);
    for (const u of usos) expect(u).toMatch(/@[0-9a-f]{40}$/);
    const checkouts = source.match(/uses: actions\/checkout@/g) ?? [];
    const semCredencial = source.match(/persist-credentials: false/g) ?? [];
    expect(semCredencial.length).toBe(checkouts.length);
  });

  it('o relatório espera todos os jobs e roda mesmo quando algum cai', () => {
    const r = bloco('relatorio');
    expect(r).toContain(
      'needs: [integracao, build-prod, e2e-prod, e2e-dev, auditoria, estado]',
    );
    expect(r).toContain('if: always()');
    expect(r).toMatch(/PATRULHA_JOBS: \$\{\{ toJSON\(needs\) \}\}/);
  });

  it('a repetição roda depois da suíte e nunca derruba o job sozinha', () => {
    expect(bloco('e2e-prod')).toContain(
      'bash scripts/patrulha/repetir.sh "relatorios/e2e-prod-$SHARD.json" -c playwright.prod.config.ts',
    );
    expect(bloco('e2e-dev')).toContain(
      'bash scripts/patrulha/repetir.sh relatorios/e2e-dev.json',
    );
    const repetir = readFileSync(
      path.join(root, 'scripts/patrulha/repetir.sh'),
      'utf8',
    );
    // Uma execução por rodada (servidor e banco novos), nunca `--repeat-each`: as tentativas colidiriam no banco.
    expect(repetir).toContain('for rodada in 1 2 3 4 5; do');
    expect(repetir).toContain('--retries=0');
    expect(repetir).toContain('.repeticao-$rodada.json');
    expect(repetir).not.toMatch(/^[^#]*--repeat-each/m);
    expect(repetir.trimEnd().endsWith('exit 0')).toBe(true);
  });

  it('só a noite e o disparo manual na main aplicam; PR e outra branch são ensaio', () => {
    const noite = { EVENTO: 'schedule', REF: 'refs/heads/main' };
    expect(argumentosDoRelatorio(noite)).toMatch(/--aplicar$/);
    expect(
      argumentosDoRelatorio({
        EVENTO: 'workflow_dispatch',
        REF: 'refs/heads/main',
      }),
    ).toMatch(/--aplicar$/);
    expect(
      argumentosDoRelatorio({
        EVENTO: 'pull_request',
        REF: 'refs/pull/1/merge',
      }),
    ).not.toContain('--aplicar');
    expect(
      argumentosDoRelatorio({
        EVENTO: 'workflow_dispatch',
        REF: 'refs/heads/x',
      }),
    ).not.toContain('--aplicar');
  });
});

describe('reprodução local do E2E', () => {
  it('dev e console sobem servidor novo a cada rodada, sem reaproveitar um que já esteja de pé', () => {
    // playwright.config.ts reaproveita servidor fora do CI; reaproveitar divide o banco entre as rodadas.
    const run = readFileSync(
      path.join(root, 'scripts/patrulha/run.ts'),
      'utf8',
    );
    expect(run).toContain("'e2e-dev': ['CI=1 npx playwright test']");
    expect(run).toContain(
      "'e2e-console': ['CI=1 npx playwright test -c playwright.console.config.ts']",
    );
  });
});

describe('resumo pelo git (DEV-232)', () => {
  /** O `run: |` do job publicar, com o script trocado por um eco dos argumentos. */
  function argumentosDoPublicar(env: Record<string, string>): string {
    const lines = bloco('publicar').split('\n');
    const runAt = lines.findLastIndex((l) => l.trim() === '- run: |');
    const body = lines.slice(runAt + 1).filter((l) => l.trim());
    const indent = body[0]?.match(/^ */)?.[0].length ?? 0;
    const script = body
      .map((l) => l.slice(indent))
      .join('\n')
      .replace(/^git config --global .*$/m, ':')
      .replace('bash scripts/patrulha/publicar.sh', 'echo');
    return (
      execFileSync('bash', ['-e', '-c', script], {
        env: { ...process.env, REPO: 'o/r', GH_TOKEN: 't', ...env },
        encoding: 'utf8',
      })
        .trim()
        .split('\n')
        .at(-1) ?? ''
    );
  }

  it('o relatório grava o resumo e o sobe como artefato mesmo quando acha algo', () => {
    expect(passoDoRelatorio()).toContain('--saida resumo $aplicar');
    expect(bloco('relatorio')).toMatch(
      /if: always\(\)\n {8}with:\n {10}name: patrulha-resumo\n {10}path: resumo\//,
    );
  });

  it('só o publicar escreve no repositório, depois do relatório, e nunca no PR', () => {
    expect(source.match(/contents: write/g)).toHaveLength(1);
    const p = bloco('publicar');
    expect(p).toMatch(/permissions:\n {6}contents: write/);
    expect(p).toContain('needs: relatorio');
    expect(p).toContain("github.event_name != 'pull_request'");
    expect(p).toContain('if: always()');
    const comandos = p
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    expect(comandos).not.toMatch(/npm|npx/);
  });

  it('a main grava em patrulha/relatorios; outra branch grava em patrulha/ensaio', () => {
    expect(argumentosDoPublicar({ REF: 'refs/heads/main' })).toBe(
      'resumo patrulha/relatorios https://github.com/o/r.git',
    );
    expect(argumentosDoPublicar({ REF: 'refs/heads/feat/x' })).toBe(
      'resumo patrulha/ensaio https://github.com/o/r.git',
    );
  });
});
