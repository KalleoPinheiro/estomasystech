---
title: "Processo de trabalho dos agentes e tasks no Linear"
status: living
audience: [agent, dev, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-18
related:
  - AGENTS.md
  - docs/adr/109-fluxo-de-entrega-simplificado.md
  - docs/agents/issue-tracker.md
  - .specs/archive/handoff/PROXIMOS-PASSOS.md
---

# Processo de trabalho dos agentes e tasks no Linear

> **TL;DR.** Vale para qualquer LLM ou pessoa que trabalhe no repositório, sem nome de fornecedor. A seção
> "Como trabalhamos" do [`AGENTS.md`](../../AGENTS.md) tem as regras em uma linha cada; aqui está como cumprir cada uma
> (§ 1) e como as tasks andam no Linear e no GitHub (§ 2). O fluxo de git, CI e release continua o do
> [ADR-109](../adr/109-fluxo-de-entrega-simplificado.md). Se este arquivo divergir do Linear ou do GitHub, o remoto vale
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
| **Notas em dia** | Objetivo, decisões, o que falhou e o próximo passo ficam onde o próximo agente procura: a task no Linear (descrição e comentários), ADR ou `.specs/STATE.md` para decisão, `.specs/LESSONS.md` para lição, e o estado do projeto no [`PROXIMOS-PASSOS.md`](../../.specs/archive/handoff/PROXIMOS-PASSOS.md). |

Os limites de risco não mudam: classe 3 espera o clique do dono no Environment `aprovacao-classe-3`, produção sai só
pelo *Release deploy* com o clique dele, e nada de dado de paciente, segredo ou credencial em task, issue, PR ou doc (o
repositório é público).

## 2. Tasks no Linear

### Quem guarda o quê

| Lugar | Guarda | Quem escreve |
| --- | --- | --- |
| **Linear, time Dev** | a fila: prioridade, estado, projeto, dependência ("bloqueada por") e a conversa da task | todo agente com o conector do Linear, e o dono |
| **Issue do GitHub** | o espelho 1:1 da DEV, criado pela integração GitHub↔Linear; o PR cita com `Refs #N` e ela fecha sozinha quando a DEV chega a "Em produção" | a integração; agente sem o conector do Linear lê e comenta por aqui |
| **PR do GitHub** | o código, a evidência da entrega e a revisão | o agente que entrega |
| **`PROXIMOS-PASSOS.md`** | o estado do projeto: versão em produção, o que está na `main` fora da produção, staging, última migração e o que espera o dono | quem sai da sessão, no mesmo PR |

Sem fila em arquivo: a ordem de trabalho é a do Linear (prioridade, depois a posição no quadro).

### Estados da DEV

| Estado | Quer dizer |
| --- | --- |
| Triage | chegou agora (issue nova no GitHub, achado da patrulha noturna); triar no mesmo dia |
| Backlog | triada, com prioridade, ainda sem pronta para pegar (falta informação ou depende de outra) |
| Planejada/Brief | pronta para pegar: escopo claro, sem dependência aberta |
| Em andamento | um agente pegou e há branch ou PR aberto |
| Homologação | mergeada na `main`, ainda não em produção |
| Em produção | numa versão publicada (tag na `main`) |
| Canceled / Duplicate | não será feita / repetida de outra |

"Na release" e "Em revisão (the-judge)" eram do fluxo antigo ([ADR-108](../adr/108-sincronia-obrigatoria-issue-linear-fila.md)) e foram removidos do time em 18 dez 2026.

Prioridade como no ADR-108 § 6: **P0** exposição ativa ou perda de dado (aja já), **P1** bug ou valor visível para a
clínica e endurecimento sem vetor ativo, **P2** qualidade e infra que travam release, **P3** melhoria e dívida.

### Ciclo de uma task

1. **Criar.** Pelo Linear, no time Dev, com título que a clínica ou o dono entende, prioridade e domínio (label). A
   integração cria a issue espelho no GitHub. Antes, procure no Linear se já existe (evita DEV e issue duplicadas).
   Achado da patrulha noturna chega pelo GitHub e vira DEV em Triage sozinho.
2. **Pegar.** Antes do primeiro commit: confira no Linear e nos comentários da issue espelho no GitHub (lá ficam as reservas feitas sem o conector) que
   ninguém está nela, mova para "Em andamento" e comente
   `Assumida: <agente>, branch <nome>, migração <número, se houver>`. Uma task por agente por vez.
3. **Branch e PR.** Branch com o id da DEV (`fix/dev-213-sessao-soap`); o Linear mostra o nome sugerido em cada task.
   PR para a `main` com, **só na descrição**, `Fixes DEV-N` (liga o PR à DEV e aciona a automação) e `Refs #N` (cita
   a issue espelho sem fechá-la), mais a evidência da entrega. Na descrição, a issue espelho vai só com `Refs #N`,
   nunca com `Closes #N`, `Fixes #N` ou afins. Nos commits e na mensagem do squash, nada de palavra
   que fecha (`Fixes`, `Closes`, `Resolves` e afins) antes de `DEV-N` ou `#N`: use `Refs`. No merge do PR 1144 o
   `Fixes DEV-216` no commit do squash levou a DEV direto para "Em produção"; o mesmo vale para `Closes #N` (fecha a
   issue espelho). Ao fazer o squash pela API, não reescreva a mensagem: o padrão do repo usa a dos commits.
4. **Merge.** A automação de PR do time move a DEV para **Homologação** no merge (PR aberto ou em rascunho leva a
   "Em andamento"); a issue espelho continua aberta. Se a DEV cair em "Em produção" (issue fechada por `Closes #N`
   ou à mão, ou palavra que fecha num commit), devolva para Homologação, reabra a issue e anote na DEV-216: a regra
   do passo 3 está em teste desde 18 dez 2026.
5. **Release.** O agente que conduz a publicação move as DEV do lote de Homologação para "Em produção" e põe a label
   da versão (`vX.Y.Z`), depois de conferir a versão no ar. A integração fecha as issues espelho.

Trabalho pequeno que nasceu sem task (ajuste de processo, dependência) também ganha DEV, para o quadro mostrar tudo o
que está na `main` fora da produção.

### Sem o conector do Linear

Use o GitHub: leia a issue espelho, comente nela a reserva e o andamento (o comentário não vai para o Linear) e
mencione no PR que a DEV não foi atualizada. O próximo agente com o conector acerta a DEV, e o agente da
release confere essas DEV antes de montar o lote de Homologação.

### Projetos por frente

Decidido pelo dono em 2026-12-18: um projeto do Linear por frente de trabalho, sem projeto por release; a versão
entra como label no fechamento. Frentes abertas: Processo dos agentes, Google Agenda em produção, LGPD go-live,
Assinatura ICP-Brasil e Dívida técnica. Frente nova ganha projeto quando a primeira DEV dela nasce.

### Configuração do Linear (passo do dono)

A automação do Linear pelo PR e os estados do time são configurações que só o dono muda. Ligada por ele em 18 dez
2026: PR aberto ou em rascunho leva a "Em andamento", merge para Homologação, PR fechado sem merge não muda nada.
O Linear não tem opção para impedir que uma issue fechada no GitHub mova a DEV para "Em produção"; por isso o
`Refs #N` do passo 3.

### Orquestração multi-projeto (atualizado em 2026-12-18)

O workspace do Linear ("Task board", slug `estomasystech`) tem **um único time: Dev (key `DEV`)** — o antigo
EstomaSysTech/EST renomeado pelo dono; o antigo time Blog não existe mais. IDs de task são `DEV-N` (não `EST-N`).

- **Um projeto do Linear por produto/frente**, nunca um time por projeto: `estomasystech`, `Blog` e
  `still-void` (o design system), além das frentes já existentes (Processo dos agentes, LGPD go-live etc.).
- **Initiatives**: `Produtos próprios` (estomasystech + still-void) e `Presença e conteúdo` (Blog).
- **Labels de orquestração** (workspace): `repo:estomasystech`, `repo:blog`, `repo:still-void` e
  `tipo:bug`, `tipo:feature`, `tipo:chore`, `tipo:conteudo`, `tipo:pesquisa`. Toda task nova leva projeto +
  `repo:*` + `tipo:*`, além das labels de domínio já usadas neste repositório.
- **Sync GitHub ↔ Linear**: `estomasystech` é bidirecional e o repositório padrão do time Dev;
  `blog.kalleopinheiro.dev` e `still-void` (design system) são one-way na criação (GitHub → Linear), com
  atualizações sincronizando nos dois sentidos. Task nova criada no Linear cai no repo padrão (este); para
  blog/design system, abra a issue no GitHub do repo certo.
- **Cycles de 1 semana** no time Dev, misturando os projetos conforme a capacidade; a view `Minha semana`
  mostra o foco atual. Views salvas por projeto: `estomasystech`, `Blog` e `Design System` (esta mostra o projeto `still-void`).
- **Conhecimento** (notas, trends, curadoria) vive no Obsidian, repo `obsidian-notes`, pasta
  `segundo-cerebro/` — não é tracker de tarefas. Curadoria semanal de conteúdo alimenta blog e LinkedIn,
  sempre com aprovação do dono antes de publicar.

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
  somente leitura para os demais agentes); duplicar tarefas do Linear no vault
  (tarefas vivem no Linear, team Dev — o vault só referencia IDs `DEV-N`);
  commitar segredos ou dados de paciente/cliente; despejar transcrição de
  sessão — a memória é destilada (decisões, estado, aprendizados).
- **Commits no vault:** prefixo `docs(wiki): ...`; `git pull --rebase` antes de
  editar; nunca force-push; mudanças estruturais via branch + PR.
