import { convertAuditActorIds } from "@/infrastructure/persistence/drizzle/audit-actor-ids";
import { getSystemDb } from "@/infrastructure/persistence/drizzle/db";
import { dataCipherFromEnv } from "@/lib/data-cipher";

/**
 * Troca o e-mail pelo id da conta nos eventos antigos da trilha de auditoria
 * (DEV-262, ADR-112). Execução manual do dono, uma vez; nunca roda no deploy.
 *
 * Uso (de um checkout, apontando para o banco):
 *   DATABASE_URL=... DATABASE_SYSTEM_URL=... DATA_ENCRYPTION_KEY=... npm run audit:actor-ids -- [--confirmar]
 *
 * Sem --confirmar só conta. Nunca imprime e-mail. Roteiro: docs/engineering/producao.md § 10.1.
 */
process.env.ESTOMASYSTECH_MIGRATE_ON_BOOT ??= "false";

async function main(): Promise<number> {
  if (!process.env.DATABASE_SYSTEM_URL && process.env.ESTOMASYSTECH_DB_DRIVER !== "pglite") {
    // Com RLS, outro papel enxergaria zero linhas e o resultado seria "nada a converter".
    console.error("Defina DATABASE_SYSTEM_URL: sem ela a trilha de todas as clínicas não aparece.");
    return 2;
  }
  const apply = process.argv.includes("--confirmar");
  const { convertible, unmatched } = await convertAuditActorIds(await getSystemDb(), dataCipherFromEnv(), { apply });
  console.log(`${apply ? "convertidos" : "a converter"}=${convertible}\tsem conta correspondente=${unmatched}`);
  if (!apply && convertible > 0) console.log("Simulação: nada foi gravado. Rode com --confirmar para converter.");
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
