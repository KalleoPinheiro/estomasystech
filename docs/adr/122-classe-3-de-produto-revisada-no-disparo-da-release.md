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
   `escopo-de-empresa`, `cifra`, `auditoria`, `auth`, `migracao-nao-aditiva` ou `dependencia-sensivel`
   (`REGRAS_REVISADAS_NA_RELEASE`), o classificador marca `revisaoNaRelease: true`. O Portão de risco lê o JSON
   e não sobe o job do Environment `aprovacao-classe-3`; o check fica verde com o CI. A classe continua 3 e
   `aprovacaoHumana` continua `true`: a aprovação do dono só muda de lugar.
2. **Qualquer outra regra de classe 3 continua com clique no PR**, inclusive misturada com produto: workflow,
   portão, imagem e deploy, dados de produção, migração sem relatório ou com erro, diff vazio com head, e toda regra
   nova (lista fechada: regra nova entra como clique por PR até alguém a mover).
3. **O Release deploy mostra o resumo antes do `producao`.** O job `validar` roda
   `scripts/release/resumo-release.ts` da tag anterior à versão até o SHA publicado. Para cada commit da main
   (primeiro pai), classifica o diff contra o pai com o classificador do próprio SHA publicado e lista:
   - **para revisar:** classe 3 de produto (sem o clique no PR) e todo commit que não deu para classificar;
   - **já aprovados no PR:** classe 3 de controle.
   O resumo vai para a página do run e, havendo itens para revisar, uma anotação de aviso diz quantos. Acima de
   5 itens o resumo sugere publicar em partes (resumo grande cansa).
4. **Falha fechada nos dois lados.** No PR: base sem o campo, JSON ilegível, campo com outro valor ou classe
   diferente de 3 no JSON mantêm o clique. Na release: commit que não classifica entra como "para revisar", e se o
   resumo não puder ser montado o job `validar` falha e a release não chega ao `producao`.

## Por que é seguro

- Produção só muda pelo Release deploy, e ele só publica com a aprovação do dono no Environment `producao`.
  Nada de classe 3 de produto chega a dado real sem os olhos dele.
- O que poderia apagar essa aprovação (workflow, classificador, deploy) continua com clique no PR. O classificador
  roda da base no PR e do SHA publicado na release; uma PR de produto não consegue mudar quem a julga.
- A staging continua recebendo a mudança sem o clique. A staging usa contas fictícias por cenário (ADR-054).

## Riscos aceitos

- **Revisão em lote.** O dono lê várias mudanças sensíveis de uma vez, mais tarde. Mitigado pelo limite de 5 itens
  e pelo link de cada PR no resumo.
- **Correção urgente leva o que está pendente.** Uma release de conserto publica também a classe 3 de produto que
  entrou antes dela. O resumo mostra esses itens; o dono pode reverter antes de aprovar.
- **Classificador atual sobre commits antigos.** O resumo usa as regras do SHA publicado. Na primeira release
  depois deste ADR, PRs de produto que já tiveram o clique pelas regras antigas aparecem como "para revisar".
- **Migração não aditiva entra na staging sem clique.** O ensaio de migração do `validar` (ADR-113) continua
  rodando, num banco descartável, do esquema da versão anterior ao novo antes do `producao`.

## Alternativas descartadas

- **Manter o clique por PR e só acelerar o aviso:** não tira o dono do caminho crítico.
- **Aprovação por um segundo revisor humano:** não há outro dono hoje.
- **Liberar toda classe 3 sem clique no PR:** uma PR que edita o workflow poderia desligar o portão antes da
  release; por isso o controle continua por PR.
