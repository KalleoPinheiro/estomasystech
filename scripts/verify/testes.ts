/**
 * Roda as verificações que o CI também roda, na ordem do mais barato para o mais caro, e guarda a
 * saída inteira de cada uma em `testes/<nome>.log`. Não altera teste nenhum (regra 8): só executa.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cauda, type ResultadoTeste, slug } from './lib';

export interface Verificacao {
  nome: string;
  comando: string[];
}

/** O loop local do AGENTS.md: tipos, lint, testes do que mudou e a integridade dos testes. */
export function verificacoes(base: string): Verificacao[] {
  return [
    { nome: 'Tipos', comando: ['npm', 'run', 'typecheck'] },
    { nome: 'Lint', comando: ['npm', 'run', 'lint'] },
    { nome: 'Testes do que mudou', comando: ['npx', 'vitest', 'run', '--changed', base] },
    { nome: 'Integridade dos testes (regra 8)', comando: ['npm', 'run', 'check:testes'] },
  ];
}

/** Specs E2E pedidos com `--e2e`, contra o build de produção (`playwright.prod.config.ts`). */
export function verificacaoE2e(specs: readonly string[]): Verificacao | null {
  if (specs.length === 0) return null;
  return { nome: 'E2E', comando: ['npx', 'playwright', 'test', '-c', 'playwright.prod.config.ts', ...specs] };
}

export function rodar(verificacao: Verificacao, saida: string): ResultadoTeste {
  mkdirSync(path.join(saida, 'testes'), { recursive: true });
  const log = path.join('testes', `${slug(verificacao.nome)}.log`);
  const inicio = Date.now();
  const [programa, ...args] = verificacao.comando;
  const processo = spawnSync(programa, args, {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  const texto = `${processo.stdout ?? ''}${processo.stderr ?? ''}`;
  writeFileSync(path.join(saida, log), `$ ${verificacao.comando.join(' ')}\n\n${texto}\nexit ${processo.status}\n`);
  return {
    nome: verificacao.nome,
    comando: verificacao.comando.join(' '),
    ok: processo.status === 0,
    segundos: (Date.now() - inicio) / 1000,
    log,
    cauda: cauda(texto),
  };
}
