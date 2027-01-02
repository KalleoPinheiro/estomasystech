---
title: "Processo de trabalho dos agentes e tasks no GitHub Projects"
status: living
audience: [agent, dev, po]
owner: "@KalleoPinheiro"
last_reviewed: 2027-01-02
related:
  - AGENTS.md
  - docs/adr/109-fluxo-de-entrega-simplificado.md
  - docs/agents/issue-tracker.md
  - .specs/archive/handoff/PROXIMOS-PASSOS.md
---

# Processo de trabalho dos agentes e tasks no GitHub Projects

> **TL;DR.** Vale para qualquer LLM ou pessoa que trabalhe no repositório, sem nome de fornecedor. A seção
> "Como trabalhamos" do [`AGENTS.md`](../../AGENTS.md) tem as regras em uma linha cada; aqui está como cumprir cada uma
> (§ 1) e como as tasks andam no quadro e nas issues do GitHub (§ 2). O fluxo de git, CI e release continua o do
> [ADR-109](../adr/109-fluxo-de-entrega-simplificado.md). Se este arquivo divergir do GitHub, o remoto vale
> e quem notar corrige aqui.

## 1. Regras de trabalho

Inspiradas em "How I use Claude Code to build apps", de Addy Osmani, e adotadas pelo dono em 2026-12-15.

| Regra | Como cumprir |
| --- | --- |
| **Peça o resultado inteiro** | Leia o pedido como o resultado que o dono quer ver pronto, não como a primeira issue do caminho. Se o objetivo não cabe em um parágrafo, faça as perguntas antes de escrever código (skill `grill-me` ou lista curta na task). Pergunta de produto vai para o dono; escolha técnica dentro do escopo, você decide e registra. |
| **Prove que terminou** | `npm run verify -- --fluxo <nome>` gera prints em 360 e 1280, vídeo do fluxo e a saída dos testes, só com dados sintéticos ([skill `verify`](../../.claude/skills/verify/SKILL.md)). Anexe a evidência ao PR. Mudança sem tela leva a saída dos testes e dos checks. Nunca altere teste para fazê-lo passar (regra 8). |
| **Decisão do dono em página** | Gosto ou produto (texto, layout, preço, papel, trade-off de UX ou de processo) é do dono (regra 5). Monte uma página interativa com as opções, prós, contras e a recomendação, e siga com o que não depende da resposta. Não pergunte em texto solto nem no corpo do PR. |
| **Revisão com prova, no máximo 3 rodadas** | Todo achado de revisão (the-judge, bot ou outro agente) traz a reprodução: comando, teste que falha ou passo a passo. Outro agente tenta refutar o achado; o que resiste vira correção no PR ou task nova. Depois de 3 rodadas, o que sobrar vai para o dono decidir. Merge só com o CI verde conferido no head final. |
| **Eventos, não lembretes** | Acompanhe PR, CI e revisão pelos eventos do GitHub (assinatura de atividade do PR, webhook, notificação). Não use `sleep`, laço de consulta nem lembrete periódico para saber se o CI terminou. |
| **Máquina de estado com fast-check** | Agenda, lembretes, sincronização com o Google Agenda e publicação têm estados e transições. Antes de consertar, reproduza o defeito de verdade (teste que falha, dado sintético ou log); depois escreva o teste de propriedade com `fast-check` que cobre a classe do defeito, não só o caso. |
| **O que estava faltando?** | Quando algo falhar ou travar, responda essa pergunta na task e proponha transformar a resposta em regra: lint (Biome), check em `scripts/`, skill, ou lição em `.specs/LESSONS.md` pelo `lessons.py` da skill `tlc-spec-driven` (o arquivo é gerado, não edite à mão). Regra nova de processo entra neste arquivo e, se for para todo turno, em uma linha no `AGENTS.md`. |
| **Contexto enxuto** | Um framework de spec só: `tlc-spec-driven`, em `.specs/` ([`planning.md`](planning.md)). Carregue só as skills que a tarefa usa. Instrução nova vai no `AGENTS.md` ou num arquivo linkado dele, nunca num arquivo por ferramenta. |
| **Notas em dia** | Objetivo, decisões, o que falhou e o próximo passo ficam onde o próximo agente procura: a issue da task (descrição e comentários), ADR ou `.specs/STATE.md` para decisão, `.specs/LESSONS.md` para lição, e o estado do projeto no [`PROXIMOS-PASSOS.md`](../../.specs/archive/handoff/PROXIMOS-PASSOS.md). |

Os limites de risco não mudam: classe 3 espera o clique do dono no Environment `aprovacao-classe-3`, produção sai só
pelo *Release deploy* com o clique dele, e nada de dado de paciente, segredo ou credencial em task, issue, PR ou doc (o
repositório é público).

## 2. Tasks no GitHub Projects

Desde 2027-01-02 a fila mora no quadro privado [EstomaSysTech - Tasks](https://github.com/users/KalleoPinheiro/projects/2), por decisão
do dono: o plano grátis do Linear chegou ao limite de tasks. O Linear (time Dev) guarda só o histórico das concluídas.

Agente com memória própria que ainda cita o Linear: atualize-a por [`memoria-github-projects.md`](memoria-github-projects.md).

### Quem guarda o quê

| Lugar | Guarda | Quem escreve |
| --- | --- | --- |
| **Quadro** (privado) | a fila: estado, prioridade, frente e a chave antiga `DEV-N` (campo Task) | as automações do quadro, o dono e o agente com navegador ou acesso ao Projects |
| **Issue do GitHub** (pública) | a task em si: descrição, conversa, reserva, dependência e labels | todo agente |
| **Rascunho do quadro** (privado) | task que não pode ser pública: segurança, abuso, jurídico, pessoa real | o dono e o agente com acesso ao quadro |
| **PR do GitHub** | o código, a evidência da entrega e a revisão | o agente que entrega |
| **`PROXIMOS-PASSOS.md`** | o estado do projeto: versão em produção, o que está na `main` fora da produção, última migração e o que espera o dono | quem sai da sessão, no mesmo PR |

O repositório é público e o quadro é privado. **Nunca converta um rascunho em issue** sem o sim do dono. Sem fila em
arquivo: a ordem de trabalho é a do quadro (prioridade, depois a posição).

### Estados

| Estado | Quer dizer |
| --- | --- |
| Triage | chegou agora (issue nova, achado da patrulha noturna); triar no mesmo dia |
| Backlog | triada, com prioridade, ainda sem condição de pegar (falta informação ou depende de outra) |
| Planejada/Brief | pronta para pegar: escopo claro, sem dependência aberta |
| Em andamento | um agente pegou e há branch ou PR aberto |
| Homologação | mergeada na `main`, ainda não em produção |
| Em produção | numa versão publicada (tag na `main`) |
| Canceled / Duplicate | não será feita / repetida de outra |

Prioridade: **P0** exposição ativa ou perda de dado (aja já), **P1** bug ou valor visível para a clínica e
endurecimento sem vetor ativo, **P2** qualidade e infra que travam release, **P3** melhoria e dívida.

### O que o quadro faz sozinho

| Evento | Estado |
| --- | --- |
| issue aberta neste repositório | entra em Triage |
| PR ligado à issue (`Fixes #N` na descrição) | Em andamento |
| issue fechada (o merge do PR com `Fixes #N` fecha) | Homologação |

Por isso a issue fechada quer dizer "na `main`", não "em produção". O resto (Backlog, Planejada/Brief, Em produção,
Canceled, Duplicate, prioridade e frente) é mudado à mão no quadro.

### Ciclo de uma task

1. **Criar.** Abra a issue neste repositório, com título que a clínica ou o dono entende e labels de prioridade
   (`P1`, `P2`, `P3`) e domínio; ela entra no quadro sozinha. Antes, procure se já existe. Assunto que não pode ser
   público vira rascunho no quadro, nunca issue.
2. **Pegar.** Antes do primeiro commit, confira na issue que ninguém está nela e comente
   `Assumida: <agente>, branch <nome>, migração <número, se houver>`. Uma task por agente por vez.
3. **Branch e PR.** Branch com o número da issue (`fix/1238-busca-agenda`). PR para a `main` com `Fixes #N` **só na
   descrição**, mais a evidência. PR que entrega só parte da task usa `Refs #N`: a issue fica aberta. Nos commits e na
   mensagem do squash, só `Refs #N`. Task em rascunho: cite a chave `DEV-N`, se houver, sem descrever o assunto.
4. **Merge.** A issue fecha e a task vai para Homologação. Não reabra a issue por isso.
5. **Release.** Depois de conferir a versão no ar, o agente que conduz a publicação põe a label da versão (`vX.Y.Z`) nas
   issues do lote, fecha as que ainda estiverem abertas e **só então** move o lote de Homologação para "Em produção":
   fechar depois devolve a task para Homologação.

As tasks migradas em Homologação têm a issue ainda aberta (regra antiga): elas fecham no passo 5 do próximo release.
Trabalho pequeno que nasceu sem task (ajuste de processo, dependência) também ganha issue.

### Sem acesso ao quadro

O `gh` das sessões de nuvem não alcança o Projects (a API dele é bloqueada ali). Use a issue: labels, comentário de
reserva e `Fixes #N` bastam para o quadro andar. O que só se muda no quadro (prioridade, Planejada/Brief, "Em
produção") fica pedido em comentário na issue; quem tem navegador com a conta do dono aplica.

### Frentes e outros repositórios

O campo Frente substitui os projetos do Linear: `estomasystech`, `still-void`, `Blog`, `LGPD go-live`,
`Google Agenda em produção`, `Assinatura ICP-Brasil`, `Dívida técnica` e `Processo dos agentes`. Issue de `blog` ou
`still-void` nasce no repositório certo e é adicionada ao quadro pelo link: a entrada automática só cobre este.
Conhecimento (notas, trends, curadoria) vive no Obsidian, não no quadro.

## Memória compartilhada — segundo cérebro (Obsidian)

A memória compartilhada entre agentes/LLMs deste projeto vive no vault unificado
**`KalleoPinheiro/obsidian-notes`** (repositório privado no GitHub:
https://github.com/KalleoPinheiro/obsidian-notes), não neste repositório nem na
memória interna de cada ferramenta. A referência primária é o **repositório** —
agentes podem rodar em máquinas remotas, CI ou outros ambientes sem clone local.

- **Acesso:** clone o repositório se não houver clone local; rode
  `git pull --rebase` antes de ler ou escrever e faça push ao terminar.
  No desktop do Kalléo o clone fica em `C:\Users\Cliente\Projects\obsidian-notes`,
  mas não assuma que esse caminho existe no seu ambiente.
- **Antes de escrever no vault:** leia o `AGENTS.md` da raiz do vault (contrato
  de zonas de escrita, schemas e segurança).
- **Antes de trabalhar neste projeto:** leia o hub `wiki/projects/estomasystech.md` e as
  últimas entradas do diário `wiki/team/` no vault.
- **Depois de trabalho relevante:** atualize o hub `wiki/projects/estomasystech.md`
  (estado atual, decisões, próximos passos); registre decisões como nota
  `type: decision` em `wiki/` referenciando o hub; devlogs de marcos e
  aprendizados reutilizáveis vão para `wiki/` / `wiki/concepts/`; e acrescente
  1 linha ao diário `wiki/team/YYYY-MM-DD.md` no formato
  `- HH:MM | <agente> | <área> | <resultado> | <commit/arquivo>`.
- **Sem acesso ao vault?** Se você não tiver acesso ao repositório privado,
  registre a atualização pendente (texto do hub + linha de diário) na descrição
  do PR deste projeto — nunca descarte a atualização.
- **Nunca:** escrever em `segundo-cerebro/**` (zona exclusiva do Krypto,
  somente leitura para os demais agentes); duplicar tasks no vault
  (elas vivem no quadro e nas issues do GitHub — o vault só referencia `#N` ou a chave antiga `DEV-N`);
  commitar segredos ou dados de paciente/cliente; despejar transcrição de
  sessão — a memória é destilada (decisões, estado, aprendizados).
- **Commits no vault:** prefixo `docs(wiki): ...`; `git pull --rebase` antes de
  editar; nunca force-push; mudanças estruturais via branch + PR.
