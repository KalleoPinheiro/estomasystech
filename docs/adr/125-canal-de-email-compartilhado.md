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
4. Teto por dia em `rate_limit_windows`: 50 por clínica e 90 no total, ajustáveis. 20% de cada um é só de convite e
   redefinição, para um lote de lembretes não impedir o acesso.
5. Clínica suspensa não envia.

## Consequências

**Positivas**

- A autônoma recebe convite e manda lembrete sem criar conta em provedor.
- O total de 90 fica abaixo dos 100 por dia do plano grátis do Resend; a folga é dos alertas ao operador.

**Negativas / custos aceitos**

- No teto, a confirmação daquele dia não é reenviada; o operador recebe o alerta de falhas de envio.
- O mesmo endereço recebe até 3 e-mails de acesso por dia pelo compartilhado. Envio recusado por um teto devolve a
  vaga dos outros, e pedido de redefinição que não sai mantém o link anterior valendo.
- A janela do teto são 24 h a partir do primeiro envio, não o dia do calendário.
- Ligar vale para todas as clínicas sem canal de uma vez, com os pacientes que elas já têm.

## Relacionado

- [ADR-018](./018-transferencia-internacional-ue.md) — transferência internacional de dados.
