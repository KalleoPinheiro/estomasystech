import { getSystemDb } from "@/infrastructure/persistence/drizzle/db";
import { reencryptClinicIdentity } from "@/infrastructure/persistence/drizzle/reencrypt-clinic-identity";
import { reencryptAccountIdentity } from "@/infrastructure/persistence/drizzle/reencrypt-account-identity";
import { reencryptGuardianIdentity } from "@/infrastructure/persistence/drizzle/reencrypt-guardian-identity";
import { reencryptPatientIdentity } from "@/infrastructure/persistence/drizzle/reencrypt-patient-identity";
import { blindIndexFromEnv } from "@/lib/blind-index";
import { reencryptClinicalData } from "@/infrastructure/persistence/drizzle/reencrypt-clinical-data";
import { findStaleCipherColumns } from "@/infrastructure/persistence/drizzle/stale-cipher-columns";
import { dataCipherFromEnv } from "@/lib/data-cipher";

/**
 * Recifra do dado clínico (#195, ADR-006): regrava com `DATA_ENCRYPTION_KEY`
 * todo texto clínico em claro, no formato legado (`AUTH_SECRET`) ou cifrado
 * com uma chave de `DATA_ENCRYPTION_KEY_PREVIOUS`, mais os segredos de segundo
 * fator, e-mail da clínica e Google Agenda. Idempotente. No fim confere o banco
 * inteiro e sai com erro se sobrar valor fora da chave atual.
 *
 * Uso (de um checkout, apontando para o banco de produção):
 *   DATABASE_URL=... DATA_ENCRYPTION_KEY=... [DATA_ENCRYPTION_KEY_PREVIOUS=...] \
 *   [AUTH_SECRET=<o antigo, se ainda houver dado legado>] npm run data:reencrypt
 *
 * Roteiro completo: docs/engineering/producao.md § 6.
 */
async function main(): Promise<void> {
  process.env.ESTOMASYSTECH_MIGRATE_ON_BOOT ??= "false";
  // Fora de produção cairia na chave de desenvolvimento: aqui ela é exigida.
  if (!process.env.BLIND_INDEX_PEPPER?.trim()) {
    throw new Error("Defina BLIND_INDEX_PEPPER para preencher o índice cego do cadastro");
  }
  if (!process.env.DATA_ENCRYPTION_KEY) {
    throw new Error("Defina DATA_ENCRYPTION_KEY (a chave atual) para recifrar");
  }
  // Falha antes de qualquer escrita se o pepper for inválido.
  const blindIndex = blindIndexFromEnv();
  // Conexão de sistema (BYPASSRLS): a recifra percorre todas as clínicas e o FORCE sujeita o dono à política (#874).
  const db = await getSystemDb();
  const cipher = dataCipherFromEnv();
  const counts = await reencryptClinicalData(db, cipher);
  // Cadastro do paciente (ADR-096): cifra nome, e-mail, telefone e nascimento e preenche o índice cego.
  counts.patients_identity = await reencryptPatientIdentity(db, cipher, blindIndex);
  // Responsável (ADR-096, #739): nome, telefone e e-mail cifrados e índice cego.
  counts.guardians_identity = await reencryptGuardianIdentity(db, cipher, blindIndex);
  // E-mail de login da conta (ADR-111, #742): cifra e preenche o índice cego usado no login.
  counts.user_accounts_email = await reencryptAccountIdentity(db, cipher, blindIndex);
  // CPF da cliente autônoma (#977): cifra e índice cego de escopo fixo.
  counts.clinics_cpf = await reencryptClinicIdentity(db, cipher, blindIndex);
  let total = 0;
  for (const [table, updated] of Object.entries(counts)) {
    total += updated;
    console.log(`${table}\t${updated} linha(s) regravada(s)`);
  }
  // Conferência pelo catálogo, não pela lista acima: acusa também a coluna que a recifra não conhece (DEV-261).
  const stale = await findStaleCipherColumns(db, cipher.currentKeyId);
  for (const { table, column, count } of stale) {
    console.error(`${table}.${column}\t${count} valor(es) fora da chave atual`);
  }
  if (stale.length > 0) {
    throw new Error("Ainda há dado cifrado fora da chave atual: NÃO remova a chave anterior (producao.md § 6).");
  }
  console.log(total === 0 ? "Nada pendente: tudo na chave atual." : `Total: ${total}. Rode de novo para confirmar 0 pendências.`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
