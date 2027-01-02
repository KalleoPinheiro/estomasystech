---
title: "ADR 125 — Canal de e-mail compartilhado para a clínica sem canal próprio"
status: living
audience: [dev, ops, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2027-01-02
related:
  - docs/adr/011-canal-de-comunicacao-por-clinica.md
  - docs/engineering/integrations/resend.md
---

# ADR 125 — Canal de e-mail compartilhado para a clínica sem canal próprio

- **Data:** 2027-01-02
- **Status:** aceito (decisão do dono em 2027-01-01, Linear DEV-274)
- **Domínios afetados:** comunicação, acesso
- **Emenda:** [ADR-011](./011-canal-de-comunicacao-por-clinica.md) — a clínica sem canal deixa de ficar sempre sem e-mail

## Contexto

O [ADR-011](./011-canal-de-comunicacao-por-clinica.md) exige que cada clínica crie conta no Resend e verifique um
domínio. Para a profissional autônoma isso é barreira: sem canal, não saem convite, redefinição de senha nem lembrete.

## Opções consideradas

| Opção | A favor | Contra |
| --- | --- | --- |
| A — manter o ADR-011 | custo zero para a plataforma | a autônoma fica sem e-mail |
| B — compartilhado para quem não tem canal, com teto | funciona sem configuração; custo limitado | o operador paga e divide a reputação do domínio |
| C — todos pela conta da plataforma | um caminho só | tira da clínica o remetente e a conta dela |

Provedor: Resend, já integrado (escolha do dono). Ele guarda os dados nos Estados Unidos; a base legal é tratada na
DEV-17.

## Decisão

**B.**

1. Ordem: canal da clínica; sem canal, o compartilhado; desligado, o nulo. Canal próprio que falha ou não decifra
   **não** cai no compartilhado: trocar de conta em silêncio esconderia o defeito.
2. Variáveis próprias (`SHARED_EMAIL_API_KEY`, `SHARED_EMAIL_ADDRESS`), nunca `RESEND_API_KEY`/`EMAIL_FROM`. Sem elas
   nada muda. Publicar a versão não liga o canal.
3. Remetente `"Nome da clínica via EstomaSysTech" <endereço>`, com o nome limpo; resposta para o e-mail de contato.
4. Teto por **dia UTC** em `rate_limit_windows`: 50 por clínica e 90 no total, ajustáveis. 20% de cada um é só de convite e
   redefinição, para um lote de lembretes não impedir o acesso. Dessa fatia, a redefinição pedida na tela de login usa
   até metade, arredondada para cima; o resto é de convite e link enviados pela equipe. Com uma vaga só, usa quem chega
   primeiro.
5. Clínica suspensa não envia.

## Consequências

**Positivas**

- A autônoma recebe convite e manda lembrete sem criar conta em provedor.
- O total de 90 fica abaixo dos 100 por dia do plano grátis do Resend; a folga é dos alertas ao operador.

**Negativas / custos aceitos**

- No teto, a confirmação daquele dia não é reenviada; o operador recebe o alerta de falhas de envio.
- Gasta a parte da tela de login, a resposta não muda, e a pessoa pede o link ao administrador, como a tela já orienta.
- O mesmo endereço recebe até 3 e-mails de acesso por dia pelo compartilhado. Envio recusado por um teto devolve a
  vaga dos outros, e pedido de redefinição que não sai mantém o link anterior valendo.
- O dia do teto vira à meia-noite UTC (21 h em Brasília), e não à meia-noite da clínica: é como o
  [Resend conta a cota](https://resend.com/docs/knowledge-base/account-quotas-and-limits). Pelo dia de Brasília, um dia
  do provedor somaria dois tetos nossos e passaria de 100; por 24 h a partir do primeiro envio (a primeira versão), o
  lote das 8 h podia cair no teto do lote da véspera. Dois lotes em volta da virada somam até 180 em minutos, mas em
  dois dias do provedor.
- O Resend também desconta da cota o e-mail **recebido** na conta: não ligar recebimento nela.
- Ligar vale para todas as clínicas sem canal de uma vez, com os pacientes que elas já têm.

## Adendo (2027-01-02): ligar antes do parecer jurídico

**Decisão do dono, 2027-01-02:** o canal pode ser ligado em produção antes do parecer da DEV-17
([#376](https://github.com/KalleoPinheiro/estomasystech/issues/376)). Vale só para este canal: as demais condições do
[ADR-030](./030-textos-lgpd-ligados-sem-revisao-juridica.md) para dado real não mudam.

**O que já se sabia ao decidir** (conferido em 2027-01-02):

- O Resend [guarda os dados nos Estados Unidos](https://resend.com/docs/knowledge-base/downloading-documents); a
  [região de envio](https://resend.com/docs/dashboard/domains/regions) não muda isso.
- Ele [não assina as cláusulas-padrão da ANPD](https://resend.com/docs/knowledge-base/downloading-documents). O contrato
  padrão dele traz as cláusulas da União Europeia; se isso serve ao art. 33 da LGPD é pergunta para o parecer.
- O canal leva nome e e-mail de paciente e a data e a hora da consulta nos lembretes, sem procedimento nem motivo (COM-RN-01 e COM-RN-02).

**Condição para ligar:** o aviso de privacidade `v4`, que diz onde o Resend guarda os dados e que a base legal está
em revisão, já publicado em produção. Texto aprovado pelo dono em 2027-01-02.

**O que rever quando o parecer sair:**

1. O mecanismo do art. 33 para o Resend. Sem mecanismo aceito: desligar o canal ou trocar de provedor.
2. As seções 4 e 5 do aviso de privacidade, com o mecanismo que o parecer indicar.
3. O registro de operadores do [ADR-018](./018-transferencia-internacional-ue.md).

**Como desligar:** no Coolify, apagar `SHARED_EMAIL_API_KEY` e dar *Restart* no app. A clínica sem canal próprio volta a
não enviar, e o convite volta a mostrar o link. O que já foi enviado continua guardado no Resend.

## Relacionado

- [ADR-018](./018-transferencia-internacional-ue.md) — transferência internacional de dados.
