import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Os hooks de `.claude/hooks/` dependem de `ROOT_DIR` e não rodam nas sessões de nuvem do Claude Code.
// As regras `permissions.deny` de `.claude/settings.json` valem em toda sessão, local ou na nuvem.
// Este teste garante o mínimo: sem push forçado, sem push na `main`, sem `rm -rf`, sem tocar produção.

const REPO = resolve(__dirname, '..', '..');

type Settings = { permissions?: { deny?: string[]; ask?: string[] } };

const settings: Settings = JSON.parse(
  readFileSync(resolve(REPO, '.claude/settings.json'), 'utf8'),
);
const deny = settings.permissions?.deny ?? [];
const ask = settings.permissions?.ask ?? [];

// Casamento documentado das regras Bash: `*` casa qualquer texto, inclusive espaços;
// uma atribuição de variável no início do comando não escapa de uma regra deny.
function casa(regra: string, comando: string): boolean {
  const padrao = regra.slice('Bash('.length, -1);
  const corpo = padrao
    .split('*')
    .map((parte) => parte.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  const semAtribuicao = comando.replace(/^(\w+=\S*\s+)+/, '');
  return new RegExp(`^${corpo}$`).test(semAtribuicao);
}

const negado = (comando: string) => deny.some((r) => casa(r, comando));

describe('.claude/settings.json: regras deny das sessões do Claude Code', () => {
  it('nenhuma regra termina em ":*", que o Claude Code lê como curinga de prefixo', () => {
    expect([...deny, ...ask].filter((r) => r.endsWith(':*)'))).toEqual([]);
  });

  it.each([
    'git push --force origin feat/x',
    'git push -f origin feat/x',
    'git push origin feat/x --force-with-lease',
    'git push origin +feat/x',
    'git push origin main',
    'git push -u origin main',
    'git push origin HEAD:main',
    'git push origin HEAD:refs/heads/main',
    'git push origin --delete feat/x',
    'git push --delete origin feat/x',
    'git push -d origin feat/x',
    'git push origin :feat/x',
    'git push origin :staging',
    'git commit --no-verify -m x',
    'git reset --hard origin/main',
    'git clean -fd',
    'git branch -D feat/x',
    'rm -rf node_modules',
    'FOO=1 rm -rf /',
    'bash scripts/release/migrar-producao.sh migrar',
    'VPS_HOST=x bash scripts/release/migrar-producao.sh simular',
    'bash scripts/release/deploy-coolify.sh',
    'bash scripts/release/rollback-coolify.sh rollback',
    'bash scripts/release/backup-vps.sh',
    'npm run release:publish -- --rollback=backup',
    'DATABASE_URL=postgres://x npm run data:reencrypt',
    'npm run admin:recover -- --confirmar',
    'npm run calendar:minimize -- --confirmar',
  ])('nega: %s', (comando) => {
    expect(negado(comando)).toBe(true);
  });

  it.each([
    'git push -u origin feat/deny-rules',
    'git push origin fix/main-menu',
    'git push origin HEAD:feat/x',
    'git push -u origin HEAD:claude/deny-rules',
    'git push',
    "git commit -m 'feat: x'",
    'git checkout -b feat/x origin/main',
    'git fetch --depth=50 origin main',
    'git rebase origin/main',
    'npm run db:migrate',
    'npm run gate:local',
    'npm run pr:push -- 123',
    'npx vitest run tests/scripts/release-classificar-risco.test.ts',
    'cat scripts/release/migrar-producao.sh',
    'bash scripts/release/ensaio-migracao.sh',
    'rm -f coverage/tmp.json',
    'npm run test:e2e',
  ])('não atrapalha o fluxo normal: %s', (comando) => {
    expect(negado(comando)).toBe(false);
  });

  it('ssh e scp pedem confirmação em vez de rodar direto', () => {
    expect(ask).toEqual(expect.arrayContaining(['Bash(ssh *)', 'Bash(scp *)']));
  });
});
