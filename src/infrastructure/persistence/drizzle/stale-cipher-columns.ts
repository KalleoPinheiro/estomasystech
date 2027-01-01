import { type SQL, sql } from 'drizzle-orm';
import { LEGACY_PAYLOAD, V1_PAYLOAD } from '@/lib/data-cipher';
import type { AppDb } from './db';

/** Coluna que ainda guarda valor cifrado fora da chave atual. Nunca leva o valor. */
export interface StaleCipherColumn {
  table: string;
  column: string;
  count: number;
}

async function query<T>(db: AppDb, statement: SQL): Promise<T[]> {
  const result = await db.execute(statement);
  return (result as unknown as { rows: T[] }).rows;
}

/**
 * Com RLS, um papel sem `BYPASSRLS` enxerga zero linhas e a conferência diria
 * "nada sobrou" sem ter olhado: recusa em vez de responder errado (#874).
 */
async function requireFullView(db: AppDb): Promise<void> {
  const [role] = await query<{ full_view: boolean }>(
    db,
    sql`select rolsuper or rolbypassrls as full_view from pg_roles where rolname = current_user`,
  );
  if (!role?.full_view) {
    throw new Error(
      'Conferência impossível: o papel do banco não enxerga todas as clínicas. Defina DATABASE_SYSTEM_URL e rode de novo. Não remova a chave anterior.',
    );
  }
}

/** Colunas de texto das tabelas do app, direto do catálogo: a lista da recifra não entra aqui de propósito. */
async function textColumnsByTable(db: AppDb): Promise<Map<string, string[]>> {
  const rows = await query<{ table: string; column: string }>(
    db,
    sql`select c.relname as "table", a.attname as "column"
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_type t on t.oid = a.atttypid
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and a.attnum > 0 and not a.attisdropped
        and t.typname in ('text', 'varchar', 'bpchar')
      order by c.relname, a.attname`,
  );
  const tables = new Map<string, string[]>();
  for (const { table, column } of rows) {
    tables.set(table, [...(tables.get(table) ?? []), column]);
  }
  return tables;
}

/**
 * Conferência final da rotação (DEV-261, ADR-006): conta, em todas as colunas
 * de texto do banco, os valores cifrados com chave que não é a atual ou no
 * formato legado (`AUTH_SECRET`). Vazio é a única resposta que autoriza tirar
 * a chave anterior. Só leitura, e devolve só nomes e contagens.
 */
export async function findStaleCipherColumns(
  db: AppDb,
  currentKeyId: string,
): Promise<StaleCipherColumn[]> {
  await requireFullView(db);
  const stale: StaleCipherColumn[] = [];
  for (const [table, columns] of await textColumnsByTable(db)) {
    const counts = columns.map((column, index) => {
      const value = sql.identifier(column);
      return sql`count(*) filter (where ${value} ~ ${LEGACY_PAYLOAD.source}
        or (${value} ~ ${V1_PAYLOAD.source} and split_part(${value}, '.', 2) <> ${currentKeyId}))::int
        as ${sql.identifier(`c${index}`)}`;
    });
    const [row] = await query<Record<string, number>>(
      db,
      sql`select ${sql.join(counts, sql`, `)} from ${sql.identifier(table)}`,
    );
    columns.forEach((column, index) => {
      const count = row[`c${index}`];
      if (count > 0) stale.push({ table, column, count });
    });
  }
  return stale;
}
