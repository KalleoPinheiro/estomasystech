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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * `integridade-producao.sh` substitui a verificação manual do dono antes do Release deploy: manda as consultas
 * versionadas ao `ci-migrate.sh integridade` e reprova o passo em qualquer FALHA. Roda o script de verdade com um
 * `ssh` falso que responde como o VPS.
 */
const root = path.resolve(import.meta.dirname, '../..');
const script = path.join(root, 'scripts/release/integridade-producao.sh');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'integridade-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const OK = [
  'CHECK|sessao|OK|usuario=estomasystech super=t bypassrls=t',
  'CHECK|cifra_email_login|OK|e-mails de login nao cifrados=0 sem indice cego=0',
  'CHECK|cifra_paciente|OK|em claro: nome=0 telefone=0 email=0 cpf=0 nascimento=0',
  'CHECK|indice_cego_paciente|AVISO|sem indice: cpf=1 telefone=0',
];

function rodar(resposta: string[], extra: Record<string, string> = {}) {
  const ssh = path.join(dir, 'ssh');
  writeFileSync(
    ssh,
    `#!/bin/bash
for ultimo; do :; done
echo "$ultimo" > "${dir}/comando"
cat > "${dir}/stdin"
cat "${dir}/resposta"
echo 'Permission denied (publickey).' >&2
`,
  );
  chmodSync(ssh, 0o755);
  writeFileSync(path.join(dir, 'resposta'), `${resposta.join('\r\n')}\n`);
  const resumo = path.join(dir, 'resumo.md');
  const r = spawnSync('bash', [script], {
    encoding: 'utf8',
    env: {
      PATH: '/usr/bin:/bin',
      VPS_MIGRATE_SSH_KEY: 'CHAVE-FALSA-SECRETA',
      VPS_KNOWN_HOSTS: 'host ssh-ed25519 AAAA',
      VPS_HOST: 'vps.example.test',
      INTEGRIDADE_SSH: ssh,
      GITHUB_STEP_SUMMARY: resumo,
      ...extra,
    } as unknown as NodeJS.ProcessEnv,
  });
  const ler = (n: string) =>
    existsSync(path.join(dir, n))
      ? readFileSync(path.join(dir, n), 'utf8')
      : '';
  return {
    codigo: r.status,
    saida: `${r.stdout}${r.stderr}`,
    comando: ler('comando').trim(),
    stdin: ler('stdin'),
    resumo: ler('resumo.md'),
  };
}

describe('Feature: integridade-producao.sh (antes do backup do Release deploy)', () => {
  it('Dado todas as conferências OK ou AVISO, Então passa, manda as consultas versionadas com a marca de fim e escreve o resumo', () => {
    const r = rodar([...OK, 'INTEGRIDADE_OK']);
    expect(r.codigo).toBe(0);
    expect(r.comando).toBe('integridade');
    expect(r.stdin).toContain('CHECK|cifra_email_login|');
    expect(r.stdin.trimEnd().endsWith('-- ESTOMASYSTECH-FIM')).toBe(true);
    expect(r.resumo).toContain(
      '| OK | `cifra_email_login` | e-mails de login nao cifrados=0 sem indice cego=0 |',
    );
    expect(r.resumo).toContain('Falhas: 0. Avisos: 1.');
    expect(r.saida).not.toContain('CHAVE-FALSA-SECRETA');
  });

  it('Dado sem indice cego diferente de 0, Então reprova e diz qual conferência falhou', () => {
    const r = rodar([
      OK[0],
      'CHECK|cifra_email_login|FALHA|e-mails de login nao cifrados=0 sem indice cego=2',
      OK[2],
      'INTEGRIDADE_OK',
    ]);
    expect(r.codigo).toBe(1);
    expect(r.saida).toContain(
      '::error title=Integridade: cifra_email_login::e-mails de login nao cifrados=0 sem indice cego=2',
    );
    expect(r.resumo).toContain('Falhas: 1.');
  });

  it('Dado o ci-migrate.sh antigo no VPS, Então reprova pedindo a reinstalação', () => {
    const r = rodar(['MIGRACAO_FALHOU comando não aceito']);
    expect(r.codigo).toBe(1);
    expect(r.saida).toContain('Reinstale-o (producao.md § 4.9, passo 2)');
  });

  it('Dado falha do psql no VPS, Então reprova com o motivo', () => {
    const r = rodar([
      'MIGRACAO_FALHOU psql saiu 3: ERROR: column x does not exist',
    ]);
    expect(r.codigo).toBe(1);
    expect(r.saida).toContain(
      '::error title=Integridade::MIGRACAO_FALHOU psql saiu 3',
    );
  });

  it('Dado resposta sem marca final (ssh caiu) ou sem conferência, Então reprova', () => {
    const caiu = rodar(OK);
    expect(caiu.codigo).toBe(1);
    expect(caiu.saida).toContain('Permission denied');
    expect(rodar(['INTEGRIDADE_OK']).codigo).toBe(1);
  });

  it('Dado host ou usuário inválido, Então recusa sem chamar o ssh', () => {
    expect(rodar([...OK, 'INTEGRIDADE_OK'], { VPS_HOST: 'a;b' }).codigo).toBe(
      2,
    );
    expect(rodar([...OK, 'INTEGRIDADE_OK'], { VPS_USER: 'Root!' }).codigo).toBe(
      2,
    );
    expect(existsSync(path.join(dir, 'comando'))).toBe(false);
  });

  it('Dado as consultas versionadas, Então toda consulta devolve só uma linha CHECK (nunca valor de coluna)', () => {
    const sql = readFileSync(
      path.join(root, 'scripts/release/integridade-producao.sql'),
      'utf8',
    );
    const selects = sql.match(/^SELECT .*/gm) ?? [];
    expect(selects.length).toBeGreaterThanOrEqual(11);
    for (const s of selects)
      expect(s).toMatch(/^SELECT 'CHECK\|[a-z_]+\|' \|\| CASE /);
    expect(sql).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|GRANT|TRUNCATE)\b/,
    );
  });
});
