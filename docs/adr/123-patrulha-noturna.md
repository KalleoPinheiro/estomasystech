---
title: "ADR 123 — Patrulha noturna: a suíte inteira roda toda noite na main e cada achado vira issue"
status: living
audience: [dev, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-17
related:
  - docs/adr/098-e2e-e-mutacao-de-volta-ao-actions-sem-recibo.md
  - docs/adr/109-fluxo-de-entrega-simplificado.md
  - docs/engineering/patrulha-noturna.md
---

# ADR 123 — Patrulha noturna: a suíte inteira roda toda noite na main e cada achado vira issue

- **Data:** 2026-12-17
- **Status:** proposto (entra em vigor com o merge do PR, que é decisão do dono). Item 4 da ordem de retomada
  que o dono aprovou em 2026-12-16 ("Seguir essa ordem"), pedido em 2026-12-17 ("Começar a patrulha").
- **Domínios afetados:** nenhum domínio do produto; esteira de entrega (novo workflow, sem segredo de produção).

## Contexto

O PR roda integração e E2E só no que o diff alcança, e o push na `main` não roda nenhum dos dois. Um teste que
quebra por algo fora do diff (data, dependência, relógio) ou que fica instável só aparece quando um PR qualquer
cai em cima dele, e aí parece culpa desse PR. Em dezembro de 2026, por exemplo, o workflow Staging falhou em todo
push na `main` desde o dia 6 sem ninguém olhar, e as instabilidades da issue #1130 apareceram em PRs que não
tinham nada a ver com elas. Não existe branch de release aberta (ADR-109): o alvo é a `main`.

## Decisão

1. **Toda noite, às 02:17 de Brasília (05:17 UTC), o workflow `patrulha-noturna.yml` roda na `main`:** integração
   inteira (Postgres 18), build de produção, E2E de produção inteiro em 3 shards, E2E dev (papéis e login) e console
   limpo, `npm audit --omit=dev` e o estado dos workflows CI, Staging e Docker na `main`.
2. **O E2E que falhou é repetido 5 vezes sem retry** (5 execuções com `--retries=0`, cada uma com servidor e
   banco novos, no máximo 10 testes por relatório). Nenhuma repetição verde: **quebrado**. Alguma verde:
   **instável**. A configuração `retries: 1` do E2E dev esconde instável; o relatório JSON marca esses testes como
   `flaky` e eles entram na repetição também. Não vale `--repeat-each`: as tentativas dividiriam o banco e o teste
   que agenda consulta colidiria com o agendamento da tentativa anterior, o que pareceria quebrado sem ser. A
   integração não é repetida: a falha dela vira achado uma vez, sem classe.
3. **Cada achado vira uma issue com o rótulo `patrulha`**, com o que aconteceu, o comando que reproduz, o erro e as
   rodadas em que apareceu. A issue carrega uma chave estável num comentário HTML (arquivo e título do teste, não a
   linha). Achado que volta **edita** a mesma issue (editar não notifica); só achado novo cria issue. A patrulha
   nunca fecha issue: fechar é de quem corrige.
4. **A patrulha não corrige, não abre PR, não faz merge, não fala com produção nem com o Coolify e não usa
   segredo.** As permissões são `contents: read`, `actions: read` no job que lê os runs, `issues: write` só no job
   do relatório e `contents: write` só no job `publicar` (decisão 8). Corrigir é trabalho de uma sessão do Claude,
   com PR e sem merge, nas regras de sempre.
5. **No PR que muda a própria patrulha ela roda como ensaio**: o mesmo workflow, sem `--aplicar`, escreve o plano no
   resumo do run e não toca em issue. Disparo manual fora da `main` também é ensaio.
6. Só high e critical do `npm audit` de produção viram achado. Workflow da `main` vira achado quando a última
   execução terminada falhou; a issue diz há quantas seguidas e desde quando.
7. **A patrulha não se declara limpa sem ter rodado.** Cada job tem de deixar seus relatórios (um por shard); o que
   faltar vira achado, e `npm audit` sem lista de vulnerabilidades também.
8. **O resumo da rodada também vai para a branch `patrulha/relatorios`** (DEV-232, 2026-12-18, decisão do dono:
   "Relatório pelo git"). A rotina que corrige roda sem a API do GitHub e só alcança o repositório pelo git. O job
   `publicar`, o único com `contents: write`, roda só `scripts/patrulha/publicar.sh` (git e jq, sem npm), que grava
   `ultimo.json`/`ultimo.md` e o histórico dos últimos 14 dias e recusa qualquer outro ramo; a `main` segue
   protegida pelo ruleset. Disparo fora da `main` grava em `patrulha/ensaio`; o PR não grava. Formato e leitura em
   [`patrulha-noturna.md`](../engineering/patrulha-noturna.md#o-resumo-pelo-git).

## Consequências

- O repositório é público, então as issues também são: o texto vem de testes com dados sintéticos, e o erro é
  cortado em 1500 caracteres. Nenhum dado de clínica passa por aqui.
- Custo: cerca de 60 minutos de runner por noite; repositório público não paga Actions.
- Uma noite com muita coisa quebrada abre muitas issues. O limite de 10 repetições por relatório segura o tempo, não
  a contagem de issues; se isso virar ruído, o relatório pode agrupar por arquivo.
- A parte de corrigir (uma sessão do Claude lendo as issues `patrulha` de manhã e abrindo PR sem merge) não está
  neste ADR: ela depende da escolha do dono sobre o que a patrulha pode fazer sozinha.

## Alternativas descartadas

- **Rodar no push da `main`.** Dobra o custo de cada merge e não pega o que quebra com o tempo (relógio, dependência
  externa), que é justamente o que a noite pega.
- **Uma issue fixa com a lista da noite.** Mais quieta, mas mistura achados diferentes numa só conversa e não deixa
  `Closes #N` fechar um achado específico.
