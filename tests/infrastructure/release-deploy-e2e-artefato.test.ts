import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/** DEV-266: o E2E que falha no Release deploy deixa o relatório e o trace de cada shard no run. */
const workflow = readFileSync(
  path.resolve(
    import.meta.dirname,
    '../../.github/workflows/release-deploy.yml',
  ),
  'utf8',
);
const passos = workflow.split(/^ {6}- /m);
const passo = (nome: string): string => {
  const achado = passos.find((p) => p.startsWith(`name: ${nome}`));
  expect(achado, nome).toBeDefined();
  return achado ?? '';
};
const script = (nome: string): string =>
  (passo(nome).split('run: |\n')[1] ?? '')
    .split('\n')
    .filter((linha) => linha.startsWith(' '.repeat(10)))
    .map((linha) => linha.slice(10))
    .join('\n');

const E2E = 'E2E completo contra o build de produção';
const pastas: string[] = [];

/** Roda o texto do passo com um `npx` falso que limpa e regrava a saída, como o Playwright faz. */
function rodar(shardQueFalha: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-release-'));
  pastas.push(dir);
  const npx = path.join(dir, 'npx');
  writeFileSync(
    npx,
    `#!/usr/bin/env bash
shard="\${!#}"; shard="\${shard#--shard=}"; shard="\${shard%%/*}"
rm -rf playwright-report test-results; mkdir playwright-report test-results
echo "$shard" > playwright-report/index.html
[ "$shard" != "${shardQueFalha}" ] || { echo trace > test-results/trace.zip; exit 1; }
`,
  );
  chmodSync(npx, 0o755);
  const r = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script(E2E)], {
    cwd: dir,
    env: { ...process.env, PATH: `${dir}:/usr/bin:/bin` },
  });
  return { dir, status: r.status };
}

afterEach(() => {
  for (const dir of pastas.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Feature: artefato do E2E no Release deploy (DEV-266)', () => {
  it('Dado um shard do meio que falha, Quando os três rodam, Então o passo reprova e o trace dele não é apagado pelo seguinte', () => {
    const { dir, status } = rodar('2');
    expect(status).toBe(1);
    expect(
      existsSync(path.join(dir, 'e2e-release/shard-2/test-results/trace.zip')),
    ).toBe(true);
    for (const shard of ['1', '2', '3']) {
      const relatorio = path.join(
        dir,
        `e2e-release/shard-${shard}/playwright-report/index.html`,
      );
      expect(readFileSync(relatorio, 'utf8').trim()).toBe(shard);
    }
  });

  it('Dado os três shards verdes, Quando rodam, Então o passo passa', () => {
    expect(rodar('nenhum').status).toBe(0);
  });

  it('Dado o passo do artefato, Quando lido, Então só sobe quando o E2E falha, por 7 dias', () => {
    const guardar = passo('Guardar o relatório e o trace do E2E que falhou');
    expect(passo(E2E)).toContain('id: e2e');
    expect(guardar).toContain("failure() && steps.e2e.outcome == 'failure'");
    expect(guardar).toMatch(/uses: actions\/upload-artifact@[0-9a-f]{40}/);
    expect(guardar).toContain('path: e2e-release/');
    expect(guardar).toContain('retention-days: 7');
  });
});
