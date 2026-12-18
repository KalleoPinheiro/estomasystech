# LESSONS - auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Plan/Checks)

Corroborated across multiple features. Safe to apply as guidance.

### L-011 - Relatório de scanner externo pode citar versão que não existe na árvore atual: confronte sempre com 'npm ls <pkg>' e 'npm audit' antes de agir — o scan de 2026-08-23 apontou postcss 8.4.31 (era cópia aninhada do next) e omitiu 3 HIGH reais (undici, nanoid, js-yaml).
- signal: `ac_gap` · recurrence: 2 feature(s) · scope: `deps` · harmful: 0
- features: auditoria-seguranca-dependencias, ruido-scanners-seguranca
- evidence: relatorio-gitguard-cmt5621 (deps) (+1 more)
- last seen: 2026-08-24T18:43:26Z

## Candidates (under observation - do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-039 - Teste uma regra de processo num caso real antes de gravá-la no AGENTS.md e no processo.md: a regra Fixes EST-N + Refs #N foi gravada sem teste e a EST-216 pulou Homologação no primeiro merge
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `processo,linear` · harmful: 0
- features: processo-linear-github
- evidence: PR #1144 merge a085330; EST-216 Em andamento->Em produção 2026-12-18T01:40:32Z (processo,linear)
- last seen: 2026-12-18T01:53:52Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
