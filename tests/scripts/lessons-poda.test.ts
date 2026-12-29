import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SKILLS = resolve(__dirname, '..', '..', '.claude', 'skills');
const script = (skill: string) => join(SKILLS, skill, 'scripts', 'lessons.py');
const SCRIPT = script('tlc-spec-driven');

const DIA_MS = 24 * 60 * 60 * 1000;
const haDias = (dias: number) =>
  new Date(Date.now() - dias * DIA_MS).toISOString().replace(/\.\d{3}Z$/, 'Z');

const licao = (id: string, status: string, dias: number) => ({
  id,
  key: `gate_fail::licao ${id.toLowerCase()}`,
  text: `Texto da lição ${id}`,
  signal: 'gate_fail',
  scope: '',
  status,
  features: ['feature-antiga'],
  recurrence: status === 'confirmed' ? 2 : 1,
  harmful: 0,
  evidence: ['src/x.ts:1'],
  created: haDias(dias),
  last_seen: haDias(dias),
});

let root: string;
let base: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'lessons-poda-'));
  base = join(root, '.specs', 'lessons.json');
  mkdirSync(join(root, '.specs'));
  writeFileSync(
    base,
    JSON.stringify({
      schema: 1,
      promote_threshold: 2,
      window_days: 45,
      quarantine_threshold: 2,
      next_id: 5,
      lessons: [
        licao('L-001', 'candidate', 90),
        licao('L-002', 'candidate', 10),
        licao('L-003', 'confirmed', 90),
        licao('L-004', 'quarantined', 90),
      ],
    }),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function roda(...args: string[]) {
  const r = spawnSync('python3', [SCRIPT, '--root', root, ...args], {
    encoding: 'utf8',
  });
  return { status: r.status, saida: r.stdout, erro: r.stderr };
}
const conteudo = () => readFileSync(base, 'utf8');
const ids = () =>
  (JSON.parse(conteudo()) as { lessons: { id: string }[] }).lessons.map(
    (l) => l.id,
  );

describe('lessons.py: a poda só acontece por comando explícito', () => {
  it('add mantém a candidata vencida', () => {
    const r = roda(
      'add',
      '--feature=feature-nova',
      '--signal=gate_fail',
      '--source=src/y.ts:2',
      '--text=Uma lição nova qualquer',
    );
    expect(r.status, r.erro).toBe(0);
    expect(ids()).toEqual(['L-001', 'L-002', 'L-003', 'L-004', 'L-005']);
  });

  it('list mostra a candidata vencida e não grava', () => {
    const antes = conteudo();
    const r = roda('list', '--status', 'candidate');
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain('L-001');
    expect(conteudo()).toBe(antes);
  });

  it.each([
    ['prune --dry-run', ['prune', '--dry-run']],
    ['prune sem flag', ['prune']],
  ])('%s lista só o que sairia, ensina a confirmar e não grava', (_, args) => {
    const antes = conteudo();
    const r = roda(...args);
    expect(r.status, r.erro).toBe(0);
    expect(r.saida.match(/L-\d{3} \(/g)).toEqual(['L-001 (']);
    expect(r.saida).toContain('prune --yes');
    expect(conteudo()).toBe(antes);
    expect(existsSync(join(root, '.specs', 'LESSONS.md'))).toBe(false);
  });

  it('prune --yes apaga só a candidata vencida e diz qual foi', () => {
    const r = roda('prune', '--yes');
    expect(r.status, r.erro).toBe(0);
    expect(r.saida).toContain('L-001');
    expect(ids()).toEqual(['L-002', 'L-003', 'L-004']);
  });

  it('prune recusa --dry-run junto com --yes', () => {
    const antes = conteudo();
    expect(roda('prune', '--dry-run', '--yes').status).toBe(2);
    expect(conteudo()).toBe(antes);
  });

  it.each(['tlc-implement', 'tlc-plan', 'tlc-spec-lean'])(
    'a cópia em %s é igual à da tlc-spec-driven',
    (skill) => {
      expect(readFileSync(script(skill), 'utf8')).toBe(
        readFileSync(SCRIPT, 'utf8'),
      );
    },
  );
});
