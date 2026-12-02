import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  adminQuery,
  quoteIdent,
  withDatabase,
} from '../support/postgres-integration';

process.env.ESTOMASYSTECH_DB_DRIVER = 'pglite';

/**
 * As consultas que o Release deploy roda na produção antes do backup (`scripts/release/integridade-producao.sql`)
 * contra o esquema real, do mesmo jeito que o `ci-migrate.sh integridade`: numa transação READ ONLY com ROLLBACK.
 * Uma coluna renomeada ou dropada quebraria a publicação; aqui quebra o CI antes.
 */
const SQL = readFileSync(
  path.resolve(
    import.meta.dirname,
    '../../scripts/release/integridade-producao.sql',
  ),
  'utf8',
);
const LINHA = /^CHECK\|[a-z_]+\|(OK|AVISO|FALHA)\|[^|]*$/;

describe('Feature: verificação de integridade do Release deploy contra o esquema real', () => {
  const baseUrl = inject('integrationDatabaseUrl');
  const databaseName = `it_integ_${process.pid}_${Date.now()}`;
  let pool: Pool;

  async function rodar(): Promise<string[]> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN TRANSACTION READ ONLY');
      const resultados = await client.query(SQL);
      await client.query('ROLLBACK');
      const lista = Array.isArray(resultados) ? resultados : [resultados];
      return lista.flatMap((r) =>
        r.rows.map((row: Record<string, string>) => Object.values(row)[0]),
      );
    } finally {
      client.release();
    }
  }

  const linha = (linhas: string[], nome: string) =>
    linhas.find((l) => l.startsWith(`CHECK|${nome}|`));

  beforeAll(async () => {
    await adminQuery(
      baseUrl,
      `CREATE DATABASE ${quoteIdent(databaseName)} TEMPLATE ${quoteIdent(inject('integrationTemplate'))}`,
    );
    pool = new Pool({
      connectionString: withDatabase(baseUrl, databaseName),
      max: 1,
    });
  });

  afterAll(async () => {
    await pool.end();
    await adminQuery(
      baseUrl,
      `DROP DATABASE IF EXISTS ${quoteIdent(databaseName)}`,
    );
  });

  it('Dado o banco migrado, Quando roda em READ ONLY, Então só devolve linhas CHECK com contagens', async () => {
    const linhas = await rodar();
    expect(linhas).toHaveLength(11);
    for (const l of linhas) expect(l).toMatch(LINHA);
    expect(linha(linhas, 'sessao')).toMatch(/^CHECK\|sessao\|OK\|/);
    expect(linha(linhas, 'cifra_email_login')).toBe(
      'CHECK|cifra_email_login|OK|e-mails de login nao cifrados=0 sem indice cego=0',
    );
    expect(linha(linhas, 'cifra_paciente')).toBe(
      'CHECK|cifra_paciente|OK|em claro: nome=0 telefone=0 email=0 cpf=0 nascimento=0',
    );
  });

  it('Dado um paciente com nome em claro, Então a linha cifra_paciente reprova sem mostrar o nome', async () => {
    await pool.query(
      `INSERT INTO clinics (id, name, created_at, created_by) VALUES ('clinic-integ', 'Clinica', now(), 'teste')`,
    );
    await pool.query(
      `INSERT INTO patients (id, clinic_id, full_name, phone, created_at)
       VALUES ('patient-integ', 'clinic-integ', 'Maria Em Claro', 'v1.x', now())`,
    );
    const linhas = await rodar();
    expect(linha(linhas, 'cifra_paciente')).toMatch(
      /^CHECK\|cifra_paciente\|FALHA\|em claro: nome=1 /,
    );
    expect(linhas.join('\n')).not.toContain('Maria');
  });
});
