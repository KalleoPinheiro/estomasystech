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

/** O `run: |` do último passo do relatório: decide entre ensaio e `--aplicar`. */
function passoDoRelatorio(): string {
  const lines = bloco('relatorio').split('\n');
  const runAt = lines.findLastIndex((l) => l.trim() === '- run: |');
  const body = lines.slice(runAt + 1);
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
