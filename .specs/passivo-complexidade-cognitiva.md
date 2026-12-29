# Passivo de complexidade cognitiva (#731)

Medido em 2026-11-14 na `release/v0.7.0` (ae82b7c) com `complexity/noExcessiveCognitiveComplexity`
(máximo 10). Eram **71 funções em 56 arquivos de `src/`** acima de 10 (maior: 35); **3 arquivos de `financeiro`**, **4 de `equipe-parceiros`**, **5 de `portal`**, **1 de `relatorios`**, **10 de `agenda`**, **9 compartilhados** e **10 de `pacientes-prontuario`** (cadastro e documentos) pagos (restam **14 arquivos**). O `biome.json` liga a regra
como `error` em todo `src/`; os arquivos abaixo ficam em `warn` numa lista de `overrides`, sem `biome-ignore`.
`tests/**` fica fora da regra, como já está a regra de linhas.

## Como pagar

Refatore o arquivo até a complexidade ≤ 10 e **remova-o da lista** em `biome.json` no mesmo PR: a partir daí
ele reprova (`error`). Subir por domínio: acesso, agenda, financeiro, pacientes-prontuário, portal, o resto.
Nunca acrescente arquivo à lista para fazer o lint passar: código novo nasce ≤ 10.

## Arquivos (maior complexidade medida na função pior)

| Complexidade máx. | Arquivo |
| ---: | --- |
| 35 | `src/app/(staff)/pacientes/[id]/conditions-section.tsx` |
| 29 | `src/app/api/accounts/route.ts` |
| 17 | `src/app/(staff)/configuracoes/accounts-section.tsx` |
| 16 | `src/app/(staff)/pacientes/[id]/care-plans-section.tsx` |
| 15 | `src/app/(staff)/pacientes/[id]/patient-record-client.tsx` |
| 15 | `src/application/auth/create-account.ts` |
| 13 | `src/app/(staff)/configuracoes/calendar-integration-section.tsx` |
| 13 | `src/app/plataforma/clinicas/[id]/clinic-admins-section.tsx` |
| 12 | `src/app/(staff)/pacientes/[id]/condition-photos.tsx` |
| 12 | `src/app/(staff)/pacientes/[id]/evolutions-section.tsx` |
| 11 | `src/app/(staff)/auditoria/page.tsx` |
| 11 | `src/infrastructure/persistence/drizzle/recover-super-admin.ts` |
| 11 | `src/lib/auth/session.ts` |
| 11 | `src/lib/redact.ts` |
