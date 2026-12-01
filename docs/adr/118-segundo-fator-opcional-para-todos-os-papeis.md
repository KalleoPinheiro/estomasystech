---
title: "ADR 118 — Segundo fator opcional para todos os papéis da equipe (#1090)"
status: living
audience: [dev, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-01
related:
  - docs/adr/008-segundo-fator-do-super-admin.md
  - docs/adr/012-segundo-fator-e-senha-da-equipe.md
  - docs/adr/016-sessoes-do-admin-sem-2fa-e-senha-unica.md
  - docs/adr/019-gestao-de-contas-senha-propria-e-reset-de-2fa.md
  - docs/domains/acesso/README.md
---

# ADR 118 — Segundo fator opcional para todos os papéis da equipe (#1090)

- **Data:** 2026-12-01
- **Status:** aceito. Pedido do dono (Kalléo, 2026-12-01): o 2FA "deve existir, mas deve ser opcional", inclusive
  para o admin, e cada usuário pode remover o próprio 2FA "por mais que recomendado".
- **Domínios afetados:** acesso.
- **Substitui:** a obrigatoriedade do segundo fator do [ADR-008](./008-segundo-fator-do-super-admin.md) (Super Admin),
  do [ADR-012](./012-segundo-fator-e-senha-da-equipe.md) (Admin de Empresa) e o efeito do
  [ADR-016](./016-sessoes-do-admin-sem-2fa-e-senha-unica.md) no próximo login. Amplia o
  [ADR-019](./019-gestao-de-contas-senha-propria-e-reset-de-2fa.md) com a desativação pela própria pessoa. O mecanismo
  (TOTP, token pendente, códigos de recuperação, cifra da chave) não muda.

## Contexto

Desde o ADR-008/012 o `super_admin` e o `company_admin` só recebiam sessão depois de cadastrar um autenticador. Para a
primeira cliente (profissional autônoma, que é ao mesmo tempo admin e única usuária) o cadastro forçado no primeiro
acesso virou atrito, e não havia como a pessoa desligar o próprio fator: só o reset feito por outro admin.

## Decisão

1. `MFA_POLICY` (`src/domain/auth/mfa.ts`) passa a `optional` para `super_admin` e `company_admin`; o valor
   `required` sai do tipo. Portais (`patient`, `partner`, `guardian`) continuam `none`. Sem configuração por empresa
   por ora (evolução possível: a clínica exigir 2FA da própria equipe).
2. Quem já cadastrou continua sendo cobrado no login (`mfaRequired`). Sem fator, a senha basta. O cadastro forçado
   (`mfaEnrollmentRequired`) só acontece depois de usar um código de recuperação, como antes.
3. Desativar o próprio fator: `POST /api/me/mfa/disable` em Minha conta, com a senha atual **e** um código do
   autenticador ou de recuperação (step-up; a sessão aberta sozinha não basta). Senha ou código errado → `400` com uma
   única mensagem, sem dizer qual falhou. Sem fator → `409`. 6ª tentativa da conta no minuto → `429`
   (`own-account-mfa-disable`).
4. Ao desativar: auditoria write-ahead `update/account` com `detail: mfa_disabled_self`; `session_version + 1`
   (derruba as outras sessões, e o cookie desta é renovado); fator e códigos de recuperação apagados.
5. Incentivo sem bloqueio: admin sem 2FA vê em Minha conta o aviso "Recomendado"; o diálogo de desativar explica o
   risco e recomenda manter.
6. Não mudam: reset pelo Admin (ACE-RN-54), `npm run admin:recover` (ACE-RN-21), `STAGING_DISABLE_MFA` (ADR-054) e a
   migração histórica `0052`.

## Consequências

- Menos atrito no primeiro acesso; a segurança da conta do admin passa a depender da escolha dele. Mitigação: aviso
  em Minha conta, senha forte (ACE-RN-41) e limite de tentativas no login.
- O E2E e os testes de API que usavam o cadastro forçado do admin passam a obter o token de cadastro direto (o mesmo
  que o código de recuperação rende).
- O cache de revogação do proxy (ADR-005) passa a reconsultar a conta quando o token traz `session_version` maior que
  a guardada: o cache está velho. Sem isso, o cookie renovado ao ligar ou desligar o 2FA em Minha conta recebia `401`
  por até 60 s quando a rota e o proxy rodam em instâncias de módulo diferentes. Token com versão menor segue revogado.
- Mudança de `src/domain/auth/` é classe de risco 3: entra com o clique do dono.
