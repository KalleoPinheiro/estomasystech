---
title: "Patrulha noturna: o que roda, o que abre e como reproduzir"
status: living
audience: [dev, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-19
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
| `estado` | últimas 10 execuções de CI, Validação logada e Docker na `main` | `workflows.json` |
| `relatorio` | junta tudo e cria ou edita as issues | resumo do run, `resumo.json` e `resumo.md` |
| `publicar` | grava o resumo na branch `patrulha/relatorios` (fora de PR) | branch de relatórios |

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

## O resumo pelo git

Quem só tem git (a rotina *Correções da patrulha noturna* roda sem a API do GitHub) lê a rodada na branch
`patrulha/relatorios` (DEV-232). O job `publicar` grava ali, ao fim de cada rodada na `main`, mesmo quando achou
algo; um disparo manual em outra branch grava em `patrulha/ensaio`, e o PR não grava nada. A branch tem:

| Arquivo | O que é |
| --- | --- |
| `ultimo.json`, `ultimo.md` | a rodada mais recente |
| `historico/<data>-<run>.json` e `.md` | uma por rodada, só as dos últimos 14 dias |

```bash
git clone --quiet --depth=1 --single-branch --branch patrulha/relatorios \
  https://github.com/KalleoPinheiro/estomasystech.git /tmp/patrulha-relatorios
jq -r '.data, .sha, .aplicado' /tmp/patrulha-relatorios/ultimo.json   # rodada de hoje? já com as issues?
jq -c '.achados[] | select(.classe == "quebrado") | {titulo, issue, reproducao}' /tmp/patrulha-relatorios/ultimo.json
```

O JSON (`versao: 1`) traz `data`, `geradoEm`, `sha`, `ref`, `evento`, `runUrl`, `aplicado` (`false` quando é
ensaio ou quando o GitHub falhou antes de mexer nas issues), `jobs` (resultado de cada job) e `achados`, cada um
com `chave`, `titulo`, `classe` (`quebrado`, `instavel`, `sem-repeticao` ou `null`), `oQue`, `reproducao`,
`erro` (até 500 caracteres), `rotulos` e `issue` (`acao` e `numero`; `numero` nulo em issue nova de ensaio).
Se `data` não for a de hoje, a rodada da noite ainda não terminou ou não gravou: olhe de novo mais tarde em vez de
agir sobre a de ontem. O conteúdo é o mesmo das issues públicas, sem segredo.

O `publicar` é o único job com `contents: write`. Ele só roda `scripts/patrulha/publicar.sh` (git e jq), que
recusa qualquer ramo além dos dois acima; a `main` fica protegida pelo ruleset dela.

## Rodar à mão

```bash
# Ensaio local com relatórios já baixados (sem token, não toca em issue):
npx tsx scripts/patrulha/run.ts relatorio --dir relatorios --repo KalleoPinheiro/estomasystech --run-url local --saida resumo

# Quais testes de um relatório do Playwright falharam:
npx tsx scripts/patrulha/run.ts falhas --relatorio relatorios/e2e-dev.json
```

No Actions, **Run workflow** na `main` faz uma rodada de verdade (abre e edita issues). Em outra branch, e no PR
que muda `scripts/patrulha/` ou o workflow, ela é ensaio: o plano sai no resumo do run.

## Limites

- Não corrige, não abre PR, não faz merge, não usa segredo e não fala com produção. Só escreve em issue e na
  branch de relatórios.
- O repositório é público: as issues também. Só entra texto de teste com dado sintético.
- Regras puras em `scripts/patrulha/lib.ts`, testadas em `tests/scripts/patrulha-lib.test.ts`; o resumo e a
  gravação na branch, em `tests/scripts/patrulha-resumo.test.ts`.
