---
title: "Issue tracker: Linear com espelho no GitHub"
status: living
audience: [agent, dev]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-18
---

# Issue tracker: Linear com espelho no GitHub

As tasks vivem no **Linear, time EST** (fila, prioridade, estado). Cada EST tem uma issue espelho no GitHub, criada e
mantida pela integração GitHub↔Linear; a descrição do PR leva `Fixes EST-N` e `Refs #N`, os commits só `Refs`, e a issue fecha quando a
EST chega a "Em produção". O ciclo de uma task, os estados e o que fazer
sem o conector do Linear estão em [`processo.md`](processo.md) § 2.

## Linear (conector MCP)

- **Listar a fila**: `list_issues` com `team: "EST"` e o estado (`Triage`, `Backlog`, `Planejada/Brief`, `Em andamento`, `Homologação`).
- **Ler uma task**: `get_issue` com o id (`EST-213`) e `list_comments` para a conversa.
- **Criar**: procure antes com `list_issues` e `query`; depois `save_issue` com `team: "EST"`, título, prioridade e labels. A issue espelho no GitHub nasce sozinha.
- **Mudar estado ou comentar**: `save_issue` com `id` e `state`; `save_comment` para reserva e andamento.

## GitHub (`gh`), para o espelho e para quem não tem o conector

Use o `gh` para ler e comentar a issue espelho. Issue nova criada direto no GitHub vira EST em Triage; prefira criar
pelo Linear.

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments --jq '{number, title, body, labels: [.labels[].name], comments}'` to fetch structured fields and filter via `--jq`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh pr list --state open --json number,title,body,labels,author,authorAssociation,comments` then keep only `authorAssociation` of `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE` (drop `OWNER`/`MEMBER`/`COLLABORATOR`).
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Crie a task no Linear (time EST); a issue espelho no GitHub vem pela integração. Sem o conector do Linear, crie a issue no GitHub.

## When a skill says "fetch the relevant ticket"

Leia a EST no Linear (`get_issue` e `list_comments`); sem o conector, `gh issue view <number> --comments`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (`gh api` on the sub-issues endpoint). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
