---
title: "Atualizar a memória do agente: a fila saiu do Linear para o GitHub Projects"
status: living
audience: [agent]
owner: "@KalleoPinheiro"
last_reviewed: 2027-01-02
related:
  - AGENTS.md
  - docs/agents/processo.md
---

# Atualizar a memória do agente: a fila saiu do Linear para o GitHub Projects

> **TL;DR.** Desde 2027-01-02 as tasks moram no GitHub Projects; o Linear é só histórico. Se a sua memória, regra ou
> automação ainda manda usar o Linear, siga os passos abaixo uma vez. Vale para qualquer LLM. A regra completa está em
> [`processo.md`](processo.md) § 2, que vence este arquivo se divergirem.

## O que fazer, uma vez

1. Procure na sua memória, nas suas regras e nas rotinas agendadas por `Linear`, `EST-`, `DEV-`, `Fixes DEV` e `linear.app`.
2. Apague ou corrija o que manda **agir** no Linear: criar task, mover estado, comentar, ler a fila, usar o conector.
   Guarde fatos históricos e as chaves `DEV-N` e `EST-N`: elas continuam valendo como identificador.
3. Cole o bloco abaixo na memória permanente (arquivo de memória, regras do projeto ou instruções personalizadas).
4. Se você escreve no vault do Obsidian, corrija também o hub do projeto ([`processo.md`](processo.md), seção da memória compartilhada).
5. Confira: responda, só com a memória, "onde crio uma task e o que escrevo no PR?". A resposta certa é "issue no
   GitHub" e "`Fixes #N` na descrição".

## Bloco para colar

```text
TASKS DO KALLÉO (EstomaSysTech, still-void e blog): vale desde 2027-01-02 e substitui qualquer regra anterior sobre o Linear.

- A fila fica no GitHub Projects, quadro privado: https://github.com/users/KalleoPinheiro/projects/2
- O Linear é só histórico. Não crie, mova, comente, feche nem apague nada lá. Não use o conector do Linear para saber o que fazer.
- Cada task é uma issue do GitHub, no repositório dela. As chaves DEV-N e EST-N são identificadores antigos; no quadro, DEV-N está no campo Task.
- Criar: procure se já existe e abra a issue. Issue do estomasystech entra sozinha no quadro, em Triage. Issue do still-void ou do blog precisa ser adicionada ao quadro pelo link.
- Pegar: confira se está livre e comente na issue "Assumida: <agente>, branch <nome>".
- PR: "Fixes #N" só na descrição, e só se o PR entrega a task inteira. Entrega parcial, commits e mensagem do squash usam "Refs #N". Não use mais "Fixes DEV-N".
- Estados: Triage, Backlog, Planejada/Brief, Em andamento, Homologação, Em produção, Canceled, Duplicate.
- PR ligado à issue leva a task a Em andamento. Issue fechada leva a Homologação, que quer dizer "na main, ainda fora da produção". Não reabra a issue por isso.
- Na publicação: primeiro feche as issues do lote que ainda estiverem abertas, depois mova as tasks para Em produção.
- Os repositórios são PÚBLICOS e o quadro é PRIVADO. Segurança, abuso, jurídico ou pessoa real: só rascunho no quadro, nunca issue. Não converta rascunho em issue nem copie conteúdo do quadro para issue, PR, commit ou documento sem o sim do Kalléo.
- Sem acesso ao quadro: trabalhe pela issue (labels, comentário de reserva, Fixes #N) e siga. Peça em comentário na issue a mudança que só o quadro faz: prioridade, Planejada/Brief, Em produção. Se o assunto não puder ser público, peça ao Kalléo na conversa. Não volte ao Linear e não invente o estado da task.
- Regra completa: docs/agents/processo.md, seção 2, no repositório estomasystech. Se ela divergir desta memória, vale o repositório.
```

## Sem acesso ao quadro

| Situação | O que fazer |
| --- | --- |
| `gh` recusado, conector ausente ou página 404 | O quadro é privado e a API dele é bloqueada nas sessões de nuvem. Não é erro seu: trabalhe pela issue. |
| Precisa saber a prioridade | Leia as labels `P1`, `P2` e `P3` da issue. Sem label, pergunte ao dono. |
| Precisa mudar prioridade ou estado à mão | Peça em comentário na issue; quem tem navegador com a conta do dono aplica. |
| A task é rascunho, sem issue | Peça o texto ao dono na conversa. Não abra issue para ela. |
| Não alcança nem o GitHub | Entregue ao dono, na conversa, o texto da issue ou do comentário para ele colar. |
