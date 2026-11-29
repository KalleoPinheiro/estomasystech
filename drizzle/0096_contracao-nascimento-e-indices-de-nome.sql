-- Contração da cifra do cadastro, 2ª etapa (ADR-096, #1005). Não aditiva: classe 3.
-- 1. Remove os quatro índices de texto do paciente (btree do nome e GIN pg_trgm de nome, e-mail e telefone). Os três
--    campos só existem cifrados (cifra não determinística) e a busca e a ordem por nome rodam em memória: os índices
--    não serviam a nenhuma consulta e só pesavam na escrita.
-- 2. Remove a coluna legada `birth_date` (em claro). Desde a v0.13.0 o código não a lê nem grava (saiu do schema do
--    Drizzle na 1ª etapa, PR #1006); o nascimento mora só em `birth_date_enc`.
-- Precondição em produção (o dono confere antes do deploy, prod-verifica-integridade): `nascimento=0` na linha
-- cifra_paciente. Depois do DROP, o nascimento que só existisse em claro se perde.
-- Reversão: redeploy da v0.13.0 funciona sem a coluna e sem os índices. Tag anterior à v0.13.0 não volta mais (ela
-- ainda lia `birth_date`). Para recriar os índices, se algum dia fizer falta: os CREATE INDEX da 0005.
DROP INDEX "idx_patients_full_name";--> statement-breakpoint
DROP INDEX "idx_patients_full_name_trgm";--> statement-breakpoint
DROP INDEX "idx_patients_email_trgm";--> statement-breakpoint
DROP INDEX "idx_patients_phone_trgm";--> statement-breakpoint
ALTER TABLE "patients" DROP COLUMN "birth_date";
