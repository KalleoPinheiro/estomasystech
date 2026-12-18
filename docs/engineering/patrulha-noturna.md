---
title: "Patrulha noturna: o que roda, o que abre e como reproduzir"
status: living
audience: [dev, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-17
---

# Patrulha noturna

Toda noite às 02:17 de Brasília o workflow **Patrulha noturna** (`.github/workflows/patrulha-noturna.yml`) roda na
`main` a suíte que o PR roda só pela metade e abre uma issue com o rótulo `patrulha` por achado. Decisão e motivo:
[ADR-123](../adr/123-patrulha-noturna.md).

## O que roda

| Job | O que faz | Relatório |
| --- | --- | --- |
| `integracao` | `vitest.integracao.config.mts` inteiro contra Postgres 18 | `integracao.json` |
| `build-prod` + `e2e-prod` | build e E2E de produção inteiro, 3 shards, `retries: 0` | `e2e-prod-N.json` |
| `e2e-dev` | E2E dev (papéis e login, `retries: 1`) e console limpo | `e2e-dev.json`, `e2e-console.json` |
| `auditoria` | `npm audit --omit=dev --json` | `audit.json` |
| `estado` | últimas 10 execuções de CI, Staging e Docker na `main` | `workflows.json` |
| `relatorio` | junta tudo e cria ou edita as issues | resumo do run |

Depois de cada rodada de E2E, `scripts/patrulha/repetir.sh` repete 5 vezes sem retry cada teste que falhou ou só
passou no retry (até 10 por relatório), uma execução do Playwright por vez, com servidor e banco novos, e grava
`<relatorio>.repeticao-<n>.json`. Nenhuma repetição verde é **quebrado** (rótulo `bug`); alguma verde é
**instável** (rótulo `flaky`); sem repetição, `needs-triage`. Quando a classe muda numa noite seguinte, a issue
troca esses rótulos e mantém os outros. A integração não é repetida: cada falha vira achado uma vez.

Falha da própria patrulha também vira achado, para a noite nunca se dizer limpa sem ter rodado: job que não
deixa cada relatório esperado (um por shard do E2E de produção) e `npm audit` que não devolve a lista de
vulnerabilidades (registro fora do ar).

## A issue

Uma por achado, com título `Patrulha: ...`, as seções *O que aconteceu*, *Como reproduzir* (comando pronto para
colar; o do E2E dev e console leva `CI=1` para cada rodada subir servidor e banco novos), *Erro* e *Rodadas* (quantas noites e desde quando). A primeira linha do corpo é um comentário
`<!-- patrulha:chave=... -->`: não apague, é por ela que a noite seguinte acha a issue e edita em vez de abrir
outra. Cite a issue no PR que corrige: com DEV, `Fixes DEV-N` e `Refs #N` ([`processo.md`](../agents/processo.md) § 2); sem DEV, `Closes #N`; se o problema voltar, a patrulha abre uma nova.

## Rodar à mão

```bash
# Ensaio local com relatórios já baixados (sem token, não toca em issue):
npx tsx scripts/patrulha/run.ts relatorio --dir relatorios --repo KalleoPinheiro/estomasystech --run-url local

# Quais testes de um relatório do Playwright falharam:
npx tsx scripts/patrulha/run.ts falhas --relatorio relatorios/e2e-dev.json
```

No Actions, **Run workflow** na `main` faz uma rodada de verdade (abre e edita issues). Em outra branch, e no PR
que muda `scripts/patrulha/` ou o workflow, ela é ensaio: o plano sai no resumo do run.

## Limites

- Não corrige, não abre PR, não faz merge, não usa segredo e não fala com produção.
- O repositório é público: as issues também. Só entra texto de teste com dado sintético.
- Regras puras em `scripts/patrulha/lib.ts`, testadas em `tests/scripts/patrulha-lib.test.ts`.
