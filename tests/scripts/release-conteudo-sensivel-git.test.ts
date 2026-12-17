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
import { afterAll, describe, expect, it } from 'vitest';
import {
  ARQUIVO_BIOME,
  ARQUIVO_RECIFRA,
  ARQUIVO_SCHEMA,
} from '../../scripts/release/conteudo-sensivel-lib';

// Fora da mutação (sobe tsx em subprocesso), como release-reaproveitar-aprovacao-git (ADR-117).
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
const BIOME_BASE = fixture('biome-pr1116-base.json.txt');
const BIOME_HEAD = fixture('biome-pr1116-head.json.txt');

describe('exceção por conteúdo · linha de comando', () => {
  const raiz = path.resolve(import.meta.dirname, '../..');
  const dir = mkdtempSync(path.join(tmpdir(), 'check-risco-conteudo-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]): string => {
    const r = spawnSync(
      'git',
      [
        '-C',
        dir,
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@t',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { encoding: 'utf8' },
    );
    if (r.status !== 0) throw new Error(r.stderr || r.stdout);
    return r.stdout.trim();
  };
  const escrever = (arquivo: string, texto: string) => {
    mkdirSync(path.dirname(path.join(dir, arquivo)), { recursive: true });
    writeFileSync(path.join(dir, arquivo), texto);
  };
  const classe = (head: string) => {
    const r = spawnSync(
      path.join(raiz, 'node_modules/.bin/tsx'),
      [
        path.join(raiz, 'scripts/release/classificar-risco.ts'),
        '--base',
        'main',
        '--head',
        head,
        '--json',
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    return (JSON.parse(r.stdout) as { classe: number }).classe;
  };

  it('Dado branches com a lista acrescida, com a lógica mudada e com o lint endurecido, Quando classifica pelo git, Então só a lógica pede aprovação', () => {
    git('init', '-q', '-b', 'main');
    escrever('package.json', '{"name":"x","version":"1.0.0"}\n');
    escrever(ARQUIVO_RECIFRA, RECIFRA_BASE);
    escrever(ARQUIVO_BIOME, BIOME_BASE);
    escrever(ARQUIVO_SCHEMA, SCHEMA);
    escrever(CAMINHO_REPOSITORIO, REPOSITORIO);
    git('add', '-A');
    git('commit', '-q', '-m', 'base');

    git('checkout', '-q', '-b', 'acrescida');
    escrever(ARQUIVO_RECIFRA, RECIFRA_HEAD);
    git('commit', '-q', '-am', 'lista');

    git('checkout', '-q', '-b', 'logica', 'main');
    escrever(
      ARQUIVO_RECIFRA,
      RECIFRA_BASE.replace('const BATCH_SIZE = 200;', 'const BATCH_SIZE = 1;'),
    );
    git('commit', '-q', '-am', 'logica');

    // O hash do PDF da receita é texto puro: nenhum arquivo de persistência o lê com decrypt.
    git('checkout', '-q', '-b', 'texto-puro', 'main');
    escrever(
      ARQUIVO_RECIFRA,
      RECIFRA_HEAD.replace(
        '      signerCertSubject: prescriptionSignatures.signerCertSubject,\n',
        '      signerCertSubject: prescriptionSignatures.signerCertSubject,\n      signedPdfSha256: prescriptionSignatures.signedPdfSha256,\n',
      ),
    );
    git('commit', '-q', '-am', 'texto puro');

    git('checkout', '-q', '-b', 'lint', 'main');
    escrever(ARQUIVO_BIOME, BIOME_HEAD);
    git('commit', '-q', '-am', 'lint');

    // main andou depois do fork: a base do par é o merge-base, não a ponta da main.
    git('checkout', '-q', 'main');
    escrever('docs/x.md', 'x\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'docs');

    expect(classe('acrescida')).toBe(1);
    expect(classe('logica')).toBe(3);
    expect(classe('texto-puro')).toBe(3);
    expect(classe('lint')).toBe(1);
  });
});
