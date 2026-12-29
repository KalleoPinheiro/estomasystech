# Skills de agente

Skills que o Claude Code carregava em `~/.claude/skills`, agora versionadas aqui.
O Claude Code lê `.claude/skills/<nome>/SKILL.md`. O Cursor lê o mesmo diretório pelo symlink `.cursor/skills` → `../.claude/skills`.

Só ficam aqui as skills em uso (DEV-219): citadas no `AGENTS.md`, em `docs/`, em `.agents/` ou em script, hook ou workflow, mais as dependências delas. Skill sem uso sai; o histórico do git é o arquivo. O framework de spec é um só, `tlc-spec-driven`. Skill nova entra com a citação de quem a usa e uma linha nesta tabela.

O binário `impeccable` de `linux-x64` não é versionado; a nota está em [`impeccable/SKILL.md`](impeccable/SKILL.md).

A descrição é a primeira frase do campo `description` no frontmatter de cada `SKILL.md`.

## Fluxo do projeto

`the-judge`, `verify` e as skills `tlc-*`. O `the-judge` sai de [`.claude/skills/the-judge/SKILL.md`](the-judge/SKILL.md).

| Skill | Descrição |
| --- | --- |
| `the-judge` | Evidence-first pull request judge that reviews a PR and posts one consolidated GitHub review with inline comments via the gh CLI. |
| `tlc-discover` | Interviews an unshaped idea into a verdict and a design document - decisions, flows, schema, contracts - that anyone can plan from without having been in the room. |
| `tlc-implement` | Implements work already planned - a plan.md from tlc-plan, or a small ticket - by freezing it into checks with proofs, building, and proving every check with a script and an independent Verifier before declaring done. |
| `tlc-plan` | Turns a request, ticket, PRD, design or thread into one plan a human approves and a builder can act on without the conversation: asks every gray area until no product decision is left to the builder, then writes the problem, EARS criteria with concrete values, the path and the data it touches (drawn in mermaid), the interface, and only the decisions that are hard to reverse. |
| `tlc-prd` | Interviews an idea into a PRD file covering situation, problem, success, boundary, and journey states, and stops before any technical design. |
| `tlc-spec-driven` | Feature planning and implementation with 4 adaptive phases (Specify, Design, Tasks, Execute). |
| `tlc-spec-lean` | Spec-driven feature work that freezes obligations instead of the plan: one human-reviewed plan with EARS criteria, path, entities, interface and one-way doors, then proof-backed checks, then build, then an independent Verifier. |
| `verify` | Proves a delivery is done before Claude says so, by running the affected flow in the real app with synthetic data and returning evidence the owner can check without running anything - full-page prints at 360 and 1280 px, a video (mp4 + gif) of the flow per width, and the output of typecheck, lint, the tests of what changed and the test-integrity gate (rule 8). |

## Uso geral

| Skill | Descrição |
| --- | --- |
| `codebase-design` | Shared vocabulary for designing deep modules. |
| `domain-modeling` | Build and sharpen a project's domain model. |
| `grill-me` | A relentless interview to sharpen a plan or design. |
| `grill-with-docs` | A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go. |
| `grilling` | Grill the user relentlessly about a plan, decision, or idea. |
| `harness-eval` | Evaluate a repo agent harness (AGENTS.md, rules, skills, skill refs) for broken paths/commands, redundant instructions, and usefulness using a stack-agnostic dual-judge protocol with planted traps. |
| `impeccable` | Use when the user wants to design, redesign, shape, critique, audit, polish, clarify, distill, harden, optimize, adapt, animate, colorize, extract, or otherwise improve a frontend interface. |
| `improve-codebase-architecture` | Scan a codebase for deepening opportunities, present them as a visual HTML report, then grill through whichever one you pick. |
| `prototype` | Build a throwaway prototype to answer a design question. |
| `research` | Investigate a question against high-trust primary sources and capture the findings as a Markdown file in the repo. |
| `setup-matt-pocock-skills` | Configure this repo for the engineering skills: set up its issue tracker, triage label vocabulary, and domain doc layout. |
| `to-tickets` | Break a plan, spec, or the current conversation into a set of tracer-bullet tickets, each declaring its blocking edges, published to the configured tracker (edges as text in one file per ticket locally, or native blocking links on a real tracker). |
| `triage` | Move issues and external PRs through a state machine of triage roles, categorise, verify, grill if needed, and write agent-ready briefs. |
| `wayfinder` | Plan a huge chunk of work (more than one agent session can hold) as a shared map of decision tickets on your issue tracker, and resolve them one at a time until the way to the destination is clear. |
