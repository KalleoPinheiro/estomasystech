---
title: "ADR 126 — Pedido de acesso em tabela só da plataforma"
status: living
audience: [dev, ops, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2027-01-02
related:
  - docs/adr/001-multi-tenancy.md
  - docs/adr/115-cliente-autonoma-com-cpf-cifrado.md
---

# ADR 126 — Pedido de acesso em tabela só da plataforma

- **Data:** 2027-01-02
- **Status:** aceito (o dono escolheu "pedido com a minha aprovação" em 2027-01-01, Linear DEV-274)
- **Domínios afetados:** acesso, LGPD

## Contexto

A profissional autônoma pede acesso e o dono aprova cada uma. O pedido existe antes de qualquer empresa e guarda dado pessoal de quem ainda não é cliente.

## Opções consideradas

| Opção | A favor | Contra |
| --- | --- | --- |
| A — empresa "pendente" em `clinics` | sem tabela nova | pedido recusado vira empresa; toda consulta precisa excluir a pendente |
| B — tabela própria, `clinic_id` nulo até a aprovação, com o RLS padrão | o pedido em aberto não casa com empresa nenhuma; mesma conferência das demais tabelas | depois de aprovado, a política deixaria a empresa criada ver o próprio pedido |
| C — tabela sem empresa e sem permissão para o papel da aplicação | o banco nega tudo | exceção ao padrão de permissões, que o teste de integração confere em toda tabela |

## Decisão

**B.**

1. `access_requests` segue o RLS padrão (`clinic_isolation` com FORCE), como a conta sem empresa em `user_accounts`: linha
   com `clinic_id` nulo só aparece para o papel do sistema, usado pela plataforma. Na aprovação o `clinic_id` recebe a
   empresa criada; a linha já não tem CPF, telefone nem observação, e nenhuma rota da empresa a lê.
2. E-mail, CPF, telefone e observação da recusa ficam cifrados. O e-mail tem índice cego, para um só pedido aberto por
   endereço. CPF e telefone saem do pedido na decisão (aprovado, já estão no cadastro da empresa), por regra do banco.
3. Aprovar usa a mesma criação de empresa do cadastro manual (ACE-RN-74), na mesma transação que decide o pedido. Duas
   decisões simultâneas: vale a primeira, e a outra não deixa empresa sobrando.
4. O job de retenção apaga: 7 dias sem confirmar o e-mail; 30 dias depois da confirmação, sem decisão; 30 dias depois da
   decisão. A trilha guarda só a contagem. Prazos aprovados pelo dono em 2027-01-02, com o aviso de
   privacidade da página.
5. A posse do e-mail é provada por um link de uso único cujo hash mora no próprio pedido, não em `auth_tokens`: aquela
   tabela exige uma conta, e aqui ainda não há nenhuma.

## Consequências

- **Positivas:** o pedido não vira empresa por engano; o dado de quem foi recusado tem fim.
- **Negativas:** `clinic_id` aqui quer dizer "empresa criada", não "empresa dona"; por isso o domínio o chama de `createdClinicId`.
- **Reversão:** sem `ACCESS_REQUEST_CONTACT_EMAIL` a página fecha e nenhum pedido nasce; a tabela pode sair numa migração.
