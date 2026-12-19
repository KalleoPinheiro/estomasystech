---
title: "ADR 124 — Eliminação do ambiente de staging"
status: living
audience: [dev, ops, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-19
related:
  - docs/adr/041-homologacao-na-vercel-e-branch-staging.md
  - docs/adr/061-vercel-constroi-so-a-staging.md
  - docs/adr/095-automacao-do-fim-da-release-tag-backup-deploy-e-fumaca.md
  - docs/adr/099-homologacao-sem-operador-pelo-actions.md
  - docs/adr/109-fluxo-de-entrega-simplificado.md
  - docs/engineering/homologacao.md
  - docs/engineering/producao.md
---

# ADR 124 — Eliminação do ambiente de staging

- **Data:** 2026-12-19
- **Status:** aceito (decisão do dono registrada na Linear DEV-240 em 2026-12-19).
- **Domínios afetados:** engenharia (CI/CD, release e homologação). Nenhum domínio de produto nem produção alterados.

## Contexto

O ambiente permanente de staging (branch `staging` na Vercel Hobby + branch `staging` do Neon + seed faker + MSW)
deixou de cumprir papel de homologação real:

1. **Não valida feature antes do merge:** as prévias por PR foram desligadas ([ADR-061](061-vercel-constroi-so-a-staging.md)).
   A staging era pós-merge: subia o SHA já mergeado na `main` com dados fictícios e rodava a validação logada.
2. **Bloqueio operacional da Vercel:** a conta Hobby foi bloqueada/pausada por cota em dezembro de 2026 (bloqueio
   previsto até 2027-01-04), deixando o workflow `Staging` vermelho em todo push na `main` e obrigando o uso recorrente
   do escape `sem_staging` no `Release deploy`.
3. **Produção não usa Vercel nem Neon:** produção roda em VPS + Coolify com Postgres 18 próprio e cron via
   Scheduled Tasks ([ADR-038](038-scheduled-tasks-do-coolify-no-lugar-do-crontab.md)). Os 2 crons de `vercel.json`
   só rodavam na staging.

## Decisão

1. **Eliminar o ambiente permanente de staging** do repositório: remover `.github/workflows/staging.yml`,
   `vercel.json` (incluindo seus crons), `scripts/staging/*` e `scripts/vercel-build.ts`, além dos scripts npm
   `staging:rebuild` (substituído por `validacao-logada`) e `seed:staging` (renomeado para `seed:local`).
2. **Promover o escape `sem_staging` a exigência normal do `Release deploy`:** remover o flag `sem_staging` e a
   dependência do workflow `Staging`. Nenhum caminho publica sem validar o **SHA exato** com:
   - `validar`: build de produção + E2E completo (`playwright.prod.config.ts`) nos 3 shards + ensaio de migração
     ([ADR-113](113-release-deploy-migra-antes-e-reverte-a-imagem.md)) + ensaio de rollback automático.
   - `validacao-logada` (em paralelo ao `validar`): container Docker efêmero da imagem de produção + Postgres 18 +
     seed fictício, percorrendo o menu dos 3 papéis (`admin`, `atendente`, `profissional`) em 4 larguras
     (`360`, `390`, `768` e `1280`).
3. **Manter a validação logada contínua no CI:** novo workflow `.github/workflows/validacao-logada.yml` rodando
   `scripts/validacao-logada/container.sh` em PRs (exceto rascunho e docs-only), pushes na `main` e disparo manual,
   sem segredos permanentes nem bypass da Vercel.
4. **Não introduzir feature toggles agora:** ficam explicitamente adiados até surgir a primeira feature grande e
   isolável que peça rollout gradual. Nenhum sistema de flags é criado nesta mudança.
5. **Preservar travas de segurança e produção:** `PRODUCTION_DB_HOSTS`, recusas fail-closed em
   `scripts/seed/run.ts` e `scripts/ambiente/config.ts`, produção/Coolify, migrações e código de produto permanecem
   intocados.

## O que substitui cada função da staging

| Função da antiga staging | Substituto atual |
| --- | --- |
| Validação do SHA antes de publicar | Build de produção + E2E completo (3 shards) + ensaios no job `validar` do `Release deploy` (obrigatórios no SHA exato) |
| Validação logada (3 papéis × 4 larguras, console, CSP, `/api/*`, rolagem) | Container Docker efêmero + Postgres 18 + seed em `scripts/validacao-logada/container.sh`, rodado em `validacao-logada.yml` e no job `validacao-logada` do `Release deploy` |
| Dado fictício para exploração e QA manual | `npm run ambiente:local` e `npm run seed:local` (Postgres 18 local + imagem de produção) |
| Crons (`vercel.json`) | Scheduled Tasks do Coolify em produção ([ADR-038](038-scheduled-tasks-do-coolify-no-lugar-do-crontab.md)) |

## O que se perde (sem cobertura equivalente)

- **URL pública permanente compartilhável:** deixa de existir um link sempre no ar para cliques manuais sem subir Docker local.
- **Comportamento específico de Vercel e Neon (edge, SSO, `x-vercel-protection-bypass`, pooler Neon, SSL gerenciado):**
  não são mais exercitados no CI — mas também não existem em produção (VPS + Coolify + Postgres 18 interno).
- **Estado acumulado entre deploys na staging:** cada execução do CI sobe banco novo do zero; a compatibilidade entre
  esquema antigo e código novo continua coberta por `compat-migracao` (no PR) e `ensaio-migracao.sh` (no `Release deploy`).
- **MSW e bucket R2 reais durante a validação logada:** o container efêmero usa chaves descartáveis e armazenamento
  local (mesmo padrão de `docker-smoke.sh`).
- **Traefik, TLS e rate limit de borda na validação logada:** o container sobe sem Traefik e com
  `API_RATE_LIMIT_MAX=100000`; borda e TLS são conferidos pela fumaça pós-deploy em produção.

## Riscos aceitos

- A **primeira subida em runtime real** (com tráfego, Traefik, TLS e credenciais reais de integrações) passa a ser produção.
- O **`Release deploy` fica mais longo** (~45–60 min, pois build + E2E completo nos 3 shards rodam sempre no SHA exato,
  com `validacao-logada` em paralelo).

## Gatilho para revisitar

Reabrir esta decisão quando ocorrer qualquer um destes:
1. Necessidade recorrente de **homologação manual real** em ambiente compartilhado (por clínicas piloto ou equipe não técnica).
2. Primeira **feature grande e isolável que peça rollout gradual** — aí sim introduzir feature flags por clínica com
   registry explícito (`flags.registry.ts`), dono, validade e auditoria.

## Substitui / Emenda

- **Substitui:** [ADR-041](041-homologacao-na-vercel-e-branch-staging.md), [ADR-061](061-vercel-constroi-so-a-staging.md)
  e [ADR-099](099-homologacao-sem-operador-pelo-actions.md).
- **Emenda:** [ADR-095](095-automacao-do-fim-da-release-tag-backup-deploy-e-fumaca.md) (sem exigência de staging),
  [ADR-109](109-fluxo-de-entrega-simplificado.md) (passo 4 passa a ser validação logada efêmera no CI) e
  [ADR-123](123-patrulha-noturna.md) (job `estado` monitora `validacao-logada.yml` em vez de `staging.yml`).

## Ações manuais pós-merge (dono)

1. Apagar a branch remota `staging` após confirmar o merge.
2. Após um ciclo completo de release verde sem staging, desligar o projeto na Vercel e o branch `staging` no Neon.
3. Fechar a task DEV-240 no Linear e a issue espelho #1141 no GitHub.
