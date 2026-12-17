---
title: "ADR 122 — Classe 3 de produto é revisada no disparo da release, não em cada PR"
status: living
audience: [dev, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-17
related:
  - docs/adr/097-fluxo-enxuto-ate-a-producao-com-portoes-deterministicos.md
  - docs/adr/117-aprovacao-de-classe-3-pelo-conteudo.md
  - docs/adr/121-classe-3-pelo-conteudo-da-mudanca.md
  - docs/engineering/classe-de-risco.md
---

# ADR 122 — Classe 3 de produto é revisada no disparo da release, não em cada PR

- **Data:** 2026-12-17
- **Status:** proposto (entra em vigor com o merge do PR, que é decisão do dono). Segunda parte do pedido do dono
  (Kalléo, 2026-12-16) de sair do gargalo das aprovações de classe 3; ele escolheu "revisão de classe 3 no
  disparo da release" na página de opções. A primeira parte é o ADR-121.
- **Domínios afetados:** nenhum domínio do produto; esteira de entrega (Portão de risco e Release deploy).

## Contexto

O clique de classe 3 no PR (Environment `aprovacao-classe-3`, ADR-098) para a fila inteira até o dono aparecer.
De 15 nov a 16 dez, 43 de 154 PRs esperaram esse clique (mediana de 39 min, p75 perto de 2 h). Para a maior parte
delas, o que o clique protege é a **produção**: uma mudança em cifra, auth ou escopo de empresa só afeta dado real
quando o Release deploy publica. O Release deploy já para no Environment `producao`, que só o dono aprova. O
mesmo par de olhos aprova duas vezes a mesma mudança, e a primeira aprovação trava o fluxo.

Outro grupo de caminhos é diferente: workflow, CODEOWNERS, o próprio classificador, scripts do portão, hooks,
`.claude/settings.json`, Dockerfile e deploy, backup e restauração. Esses mudam o **controle**: uma PR que os edita
pode desligar o próprio portão ou o processo de publicação antes de chegar à release. Para esses, o clique no PR
continua sendo a defesa.

## Decisão

1. **Classe 3 de produto não pede clique no PR.** Quando todos os motivos da classe 3 são das regras
   `escopo-de-empresa`, `cifra`, `auditoria`, `auth` ou `migracao-nao-aditiva` (`REGRAS_REVISADAS_NA_RELEASE`)
   **e** todo arquivo do diff, de qualquer classe, está em `src/`, `drizzle/`, `tests/`, `e2e/`, `docs/`, é um
   `.md` na raiz, um changeset (`.changeset/*.md`, que o `check:changeset` exige em toda PR de produto) ou uma spec
   (`.specs/**/*.md`) (`ARQUIVO_DE_PRODUTO`), o classificador marca `revisaoNaRelease: true`. O Portão de risco lê o JSON
   e não sobe o job do Environment `aprovacao-classe-3`; o check fica verde com o CI. A classe continua 3 e
   `aprovacaoHumana` continua `true`: a aprovação do dono só muda de lugar.
2. **Qualquer outra regra de classe 3 continua com clique no PR**, inclusive misturada com produto: workflow,
   portão, imagem e deploy, dados de produção, dependência sensível, migração sem relatório ou com erro, diff vazio
   com head, e toda regra nova (lista fechada: regra nova entra como clique por PR até alguém a mover). O mesmo vale
   quando a PR de produto traz qualquer arquivo fora do produto, mesmo de classe 1 ou 2: `package.json` (um
   `postinstall`, por exemplo), `package-lock.json`, `.npmrc`, `scripts/`, `.changeset/config.json`, configuração
   na raiz. Dependência sensível ficou fora da lista porque muda o lockfile, que o CI e a release instalam. O teste
   `tests/lib/tenant-scope.test.ts` também pede o clique (`PORTAO_DENTRO_DO_PRODUTO`): ele guarda a lista de quem
   pode usar `systemScope`, então é um portão que mora dentro de `tests/`.
3. **O Release deploy mostra o resumo antes do `producao`.** Um job à parte, `resumo-classe-3`, sem segredo,
   roda `scripts/release/resumo-release.ts` da **última publicação aprovada** até o SHA publicado. A última
   publicação aprovada é o SHA do run mais recente deste workflow, na main, cujo job `producao` terminou verde
   (o Environment que só o dono aprova), e que está na linha de primeiro pai do SHA publicado; um passo só com o
   token de leitura de Actions a acha pela API. Não vem de tag: sem ruleset de tag, qualquer um que empurre branch
   empurra uma tag `v*`, e a tag escolheria o intervalo e o juiz. O juiz roda num worktree desse SHA, instalado com
   `npm ci --ignore-scripts`; o SHA publicado entra só como objeto git, e nada dele é instalado nem executado
   naquele runner. Para cada commit da main (primeiro pai), classifica o diff contra o pai e lista **toda classe
   3** e todo commit que não deu para classificar. Depois de um commit que muda o juiz (`scripts/release/`,
   `scripts/gate/` ou regra `portao`), todo commit seguinte entra como não classificado: o portão do PR já usava a
   regra nova, que o juiz antigo não conhece. Um commit cuja lista de arquivos não deu para ler conta como mudança
   do juiz. Cada linha conta os arquivos do commit que os motivos não nomeiam.
   O resumo não sabe se houve clique no PR; separar "já aprovado no PR" pelas regras da publicação anterior
   falharia aberto se essas regras afrouxassem. A classe 3 de controle vem só anotada ("regra de controle: o portão
   pede clique no PR"). Cada linha aponta para o commit; o `#N` do título do squash aparece só como "título cita".
   O `producao` espera o `validar`, que espera o `resumo-classe-3`.
   O resumo vai para a página do run e, havendo itens para revisar, uma anotação de aviso diz quantos. Acima de
   5 itens o resumo sugere publicar em partes (resumo grande cansa). Um resumo acima de 1 MiB, que a página do run
   recusaria sem falhar o job, faz o job falhar.
4. **Falha fechada nos dois lados.** No PR: base sem o campo, JSON ilegível, campo com outro valor ou classe
   diferente de 3 no JSON mantêm o clique. Na release: commit que não classifica entra como "para revisar", e se o
   resumo não puder ser montado, ou a última publicação aprovada não for achada, o job `resumo-classe-3` falha; o
   `validar` depende dele, e a release não chega ao `producao`. A busca lê os runs página por página, porque ensaios
   e releases que falharam empurram a publicação aprovada para páginas antigas. No `dry_run`, que não publica, sem a
   publicação aprovada o job só avisa e o ensaio da migração e do rollback segue sem o resumo.
5. **O caminho manual de reserva também revisa.** Publicar pelo roteiro manual (`producao.md` § 3.1) exige que o
   dono leia antes o mesmo resumo, gerado à mão com o juiz da última publicação aprovada. Um deploy manual não vira
   publicação aprovada: o próximo Release deploy volta a listar esses commits.

## Por que é seguro

- Produção só muda pelo Release deploy, e ele só publica com a aprovação do dono no Environment `producao`.
  Nada de classe 3 de produto chega a dado real sem os olhos dele.
- O que poderia apagar essa aprovação (workflow, classificador, deploy, instalação) continua com clique no PR. O
  classificador roda da base no PR e da última publicação aprovada na release, sempre sem executar o código novo; uma PR sem
  clique não consegue mudar quem a julga (revisão do PR 1133: um `postinstall` junto de uma mudança de auth pulava
  o clique e, no `npm ci` do `validar`, podia reescrever o resumo).
- A staging continua recebendo a mudança sem o clique. A staging usa contas fictícias por cenário (ADR-054).

## Riscos aceitos

- **Revisão em lote.** O dono lê várias mudanças sensíveis de uma vez, mais tarde. Mitigado pelo limite de 5 itens
  e pelo link do commit em cada linha do resumo.
- **Correção urgente leva o que está pendente.** Uma release de conserto publica também a classe 3 de produto que
  entrou antes dela. O resumo mostra esses itens; o dono pode reverter antes de aprovar.
- **Primeira release depois do merge.** A última publicação aprovada ainda não tem o resumo: o job lista todo
  commit desde ela como "não classificado, leia o diff". Da release seguinte em diante, o juiz já tem o resumo.
- **Regras da publicação anterior.** Uma mudança de regra só passa a julgar o resumo depois de publicada. Como o
  resumo lista toda classe 3, uma regra que afrouxe o clique no PR não tira itens; e uma que aperte faz os commits
  seguintes entrarem como não classificados.
- **Tag `v*` sem ruleset.** O resumo já não depende de tag, mas a tag ainda dá nome às versões. Um ruleset que
  reserve `refs/tags/v*` para a publicação é configuração do repositório e decisão do dono, fora deste ADR.
- **Sem publicação aprovada achável, a release para.** Se os runs da última publicação aprovada sumirem (por
  exemplo, apagados à mão ou fora da retenção do GitHub), o `resumo-classe-3` falha em toda release de verdade. Sair
  disso pede uma decisão do dono (por exemplo, uma publicação pelo caminho manual com a revisão do item 5 e uma
  mudança pontual do ponto de partida). O `dry_run` continua rodando.
- **Um commit de classe 1 sozinho continua sem clique,** inclusive um `postinstall`. Ele não muda o resumo (o
  juiz não instala o SHA publicado), mas roda no CI e no `validar`, como antes deste ADR.
- **Migração não aditiva entra na staging sem clique.** O ensaio de migração do `validar` (ADR-113) continua
  rodando, num banco descartável, do esquema da versão anterior ao novo antes do `producao`.

## Alternativas descartadas

- **Manter o clique por PR e só acelerar o aviso:** não tira o dono do caminho crítico.
- **Aprovação por um segundo revisor humano:** não há outro dono hoje.
- **Liberar toda classe 3 sem clique no PR:** uma PR que edita o workflow poderia desligar o portão antes da
  release; por isso o controle continua por PR.
