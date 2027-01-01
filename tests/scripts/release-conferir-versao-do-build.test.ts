import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/** DEV-264: o Release deploy recusa, antes do build, a versão que o build não vai anunciar. */
const root = path.resolve(import.meta.dirname, '../..');
const pastas: string[] = [];

function conferir(changesets: Record<string, string>, ...args: string[]) {
  const dir = mkdtempSync(path.join(tmpdir(), 'versao-do-build-'));
  pastas.push(dir);
  writeFileSync(path.join(dir, 'package.json'), '{"version":"1.2.3"}');
  mkdirSync(path.join(dir, '.changeset'));
  writeFileSync(path.join(dir, '.changeset/README.md'), '# Changesets');
  for (const [nome, texto] of Object.entries(changesets)) {
    writeFileSync(path.join(dir, '.changeset', nome), texto);
  }
  return spawnSync(
    path.join(root, 'node_modules/.bin/tsx'),
    [
      '--tsconfig',
      path.join(root, 'tsconfig.json'),
      path.join(root, 'scripts/release/conferir-versao-do-build.ts'),
      ...args,
    ],
    { cwd: dir, encoding: 'utf8' },
  );
}

afterEach(() => {
  for (const dir of pastas.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Feature: conferência da versão do build no Release deploy (DEV-264)', () => {
  it('Dado nenhum changeset pendente, Quando confere a versão do package.json, Então aceita', () => {
    const r = conferir({}, '1.2.3');
    expect(r.stdout).toContain('O build anuncia a v1.2.3');
    expect(r.status).toBe(0);
  });

  it('Dado só changeset vazio, Quando confere, Então aceita', () => {
    const r = conferir({ 'vazio.md': '---\n---\n\nSem efeito.\n' }, '1.2.3');
    expect(r.status).toBe(0);
  });

  it('Dado um changeset que sobe a versão, Quando confere, Então recusa citando a versão do build e só esse arquivo', () => {
    const r = conferir(
      {
        'vazio.md': '---\n---\n\nSem efeito.\n',
        'correcao.md': '---\n"estomasystech": patch\n---\n\nCorreção.\n',
      },
      '1.2.3',
    );
    expect(r.stdout).toContain('::error title=Changeset pendente na main::');
    expect(r.stdout).toContain('anunciaria a v1.2.4, não a v1.2.3');
    expect(r.stdout).toContain('correcao.md');
    expect(r.stdout).not.toContain('vazio.md');
    expect(r.status).toBe(1);
  });

  it('Dado o comando sem versão, Quando roda, Então sai com erro de uso', () => {
    expect(conferir({}).status).toBe(2);
  });

  it('Dado o job validar, Quando lido, Então confere a versão depois do npm ci e antes do build e do E2E', () => {
    const workflow = readFileSync(
      path.join(root, '.github/workflows/release-deploy.yml'),
      'utf8',
    );
    const ordem = [
      'name: Instalar dependências do ensaio',
      'conferir-versao-do-build.ts "$VERSION"',
      'name: Build de produção',
      'name: E2E completo contra o build de produção',
    ].map((trecho) => workflow.indexOf(trecho));
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
  });
});
