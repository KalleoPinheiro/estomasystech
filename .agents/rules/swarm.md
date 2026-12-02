# Orquestração e /swarm (.agents/)

- **Agentes locais** em `.agents/agents/`: `verifier` (revisor somente-leitura), `planner`, `implementer`, `audit-fix-gate` e `sv-migration-reviewer`. Guardrails ativos em `.agents/hooks.json`.
- **Ownership por camada (trilhas paralelas)**:
  - `src/domain/<domínio>/` → regras puras de domínio (sem I/O)
  - `src/application/<domínio>/` → casos de uso e orquestração
  - `src/infrastructure/` → repositórios Drizzle e integrações externas
  - `src/app/` e `src/components/` → páginas, rotas e UI (`@still-void/ui`)
  - `tests/` e `e2e/` → testes novos (nunca enfraquecer existentes — regra 8)
  - `docs/domains/<slug>/` → documentação do domínio alterado
  - **Não edite sem aprovação explícita do `@coordinator` / `@verifier`**: `src/lib/auth/`, `src/proxy.ts`, `drizzle/`, `package.json`, `AGENTS.md`, `biome.json`, `scripts/gate/`, `scripts/release/`.
- **Critério de pronto de worker (`Done means`)**: comandos aplicáveis passando (`typecheck`, `lint`, `check:sv`, `check:docs`, `check:testes`, testes da área); toda afirmação com `caminho:linha` (1-based); o que não foi executado marcado como `"não medido"`; entrega via `@verifier [done]` em ≤ 15 linhas.
