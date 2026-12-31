---
title: "Domínio: Equipe e parceiros"
status: living
audience: [dev, po, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-11-19
domain: equipe-parceiros
---

# Equipe e parceiros

## Resumo

Cadastro clínico dos profissionais (registro, comissão, horário semanal, ausências) e dos
parceiros que indicam pacientes. O cadastro clínico é separado da conta de login: um
profissional ou parceiro pode ter, opcionalmente, uma conta com o papel correspondente. A exceção é
a profissional autônoma: o cadastro dela nasce com a clínica, já ligado à conta de admin (ACE-RN-74).

**Termos ([`CONTEXT.md`](../../../CONTEXT.md)):** `Professional`, `Partner`.

## Regras de negócio

| ID | Regra | Onde é garantida |
| --- | --- | --- |
| EQP-RN-01 | Profissional tem registro (conselho) e regra de comissão; só o Admin edita a regra | `src/domain/professional/professional.ts` |
| EQP-RN-02 | Horário semanal do profissional: janelas por dia sem sobreposição; com janelas, a consulta dele precisa caber numa delas | `professional_availability` |
| EQP-RN-03 | Ausência do profissional bloqueia só as consultas dele | `schedule_closures` |
| EQP-RN-04 | Parceiro: nome, e-mail, CRM, especialidade; o paciente guarda "Indicado por" | `src/domain/partner/partner.ts`, `src/application/patients/assert-valid-referrer.ts` |
| EQP-RN-05 | E-mail do parceiro é único **dentro da empresa**, não no banco inteiro: o mesmo médico pode ser parceiro de duas clínicas. Gravado em minúsculas, sem espaços. Duplicado na mesma empresa (cadastro ou edição, inclusive em corrida) responde 409 `Já existe parceiro com este e-mail`, sem citar outra empresa (#211) | índice `uq_partners_clinic_email` (migração `0046`), `src/application/partners/partner-email.ts` |
| EQP-RN-06 | Indicar um paciente não dá ao parceiro acesso ao dado clínico: ele só vê condições e avaliações com o consentimento do paciente para ele, nos últimos 24 meses ([POR-RN-11](../portal/README.md), [#292](https://github.com/KalleoPinheiro/estomasystech/issues/292)). O consentimento é do par paciente × parceiro: trocar o "Indicado por" não leva a autorização junto | `src/domain/consent/partner-share-consent.ts`, tabela `partner_share_consents` (migração `0048`) |
| EQP-RN-07 | Retenção da conta de parceiro (#311): conta de portal do parceiro desativada há mais de 2 anos é anonimizada como as da equipe (ACE-RN-45) e solta o vínculo com o cadastro, para o convite novo do mesmo parceiro criar uma conta nova. O cadastro do parceiro (nome, e-mail, CRM) é **guardado**, como o do profissional (decisão de 2026-10-17, [ADR-017](../../adr/017-retencao-decisoes-complementares.md)): ele sustenta a indicação, o consentimento do paciente e as comissões, que têm prazo próprio; só a eliminação por pedido do titular o anonimiza | [spec](../../../.specs/features/retencao-restante/spec.md), `src/infrastructure/persistence/drizzle/drizzle-retention-repository.ts` |
| EQP-RN-09 | Comissão é dado financeiro (#550): só o Admin de Empresa lê e grava o repasse. A tela `/profissionais` e as ações dela usam a matriz de `/api/professionals` (família administrativa), então Atendente e Profissional recebem 403 sem tocar o cadastro; `/parceiros` segue operacional (Admin, Atendente e Profissional). Toda gravação de profissional, horário e parceiro registra o evento de auditoria na **mesma transação** (ADR-075): se a trilha falha, nada é gravado. Vale também para as rotas (#640): `POST` e `PATCH /api/professionals` e `POST` e `PUT /api/partners` gravam com o mesmo `action`/`resourceType`/`detail` das ações (`cadastrado`, `editado`, `desativado`, `reativado`), montados em `team-audit.ts` | `src/app/(staff)/profissionais/professional-actions.ts`, `src/app/(staff)/parceiros/partner-actions.ts`, `src/app/api/{professionals,partners}/**/route.ts`, `src/lib/server/team-audit.ts`, `src/lib/staff-pages.ts` |
| EQP-RN-08 | Cadastro do profissional é guardado (decisão de 2026-10-12, #311): nome e conselho aparecem na autoria do prontuário, que tem guarda de 20 anos. A retenção anonimiza só a conta de login | [ADR-013](../../adr/013-retencao-por-anonimizacao.md), [ADR-017](../../adr/017-retencao-decisoes-complementares.md) |
| EQP-RN-10 | Relatório mensal ao parceiro que indica (RM-15, [ADR-114](../../adr/114-decisoes-de-produto-oferta-de-vaga-relatorio-parceiro-e-email-hash-anonimizado.md); dono em 2026-11-19). Na primeira execução do job de lembretes dentro do mês, no fuso `APP_TIMEZONE`, o e-mail vai ao parceiro **ativo** com ao menos um paciente indicado. A mesma empresa não reenvia naquele mês (`AAAA-MM` em `partners.monthly_report_month`, migração aditiva `0087`); outra empresa é outro envio, mesmo com o mesmo endereço. Clínica suspensa não envia. Sem canal, o mês não fica gravado. Falha de envio solta o mês para a próxima execução. Parceiro inativo não recebe: inativar encerra a relação. Sem indicação, também não recebe. **Rótulo:** o mês anterior já fechado (envio em novembro diz referente a outubro; envio em janeiro diz dezembro do ano anterior), não o mês do envio. **Consulta realizada:** `completed` com fim nos últimos 24 meses, a janela do [POR-RN-11](../portal/README.md), não o mês civil — contar o mês revelaria frequência de atendimento. **Campos do e-mail:** nome da clínica, primeiro nome do parceiro, esse rótulo, e de cada paciente indicado o nome completo e se houve consulta realizada. **Não entra:** procedimento, data ou horário da consulta, condição, avaliação, escore, foto, anamnese, financeiro, telefone, e-mail, CPF, nascimento, notas, CRM e especialidade do parceiro | `closedMonthLabelOf` e `partnerMonthlyReportContent` em `src/domain/partner/monthly-report.ts`, `SendPartnerMonthlyReports` em `src/application/partners/send-monthly-reports.ts` |

## Funcionalidades

| Funcionalidade | Estado | Onde |
| --- | --- | --- |
| Cadastro de profissionais e horário semanal (#550): página no servidor, sem `/api` na carga; cadastro, edição, ativar/desativar e horário são Server Actions com auditoria na mesma transação. A leitura do horário de um profissional é sob demanda, ao abrir «Horários». Ausências ficam em Configurações | entregue | `/profissionais` (`page.tsx`, `professionals-board.tsx`, `professional-form.tsx`, `availability-form.tsx`, `professional-actions.ts`), `src/lib/server/{data/professionals,professional-writes}.ts` |
| Cadastro de parceiros e indicação (#550): página no servidor, sem `/api` na carga; cadastro, edição e ativar/desativar são Server Actions com auditoria na mesma transação. Os links de e-mail e telefone do contato (`mailto:`, `tel:`) seguem `<a>` por serem navegação para fora do app (exceção ADR-069) | entregue | `/parceiros` (`page.tsx`, `partners-board.tsx`, `partner-form.tsx`, `partner-actions.ts`), `src/lib/server/data/partners.ts` |
| Relatório mensal por e-mail a quem indica (RM-15), sem dado clínico | entregue | job `POST /api/reminders/run`, EQP-RN-10 |

Specs de execução: `.specs/features/diretorios-p0-p3-pontuais/`.

## Código

| Camada | Caminho |
| --- | --- |
| domínio | `src/domain/{professional,partner}/` (`monthly-report.ts` é o texto do RM-15) |
| casos de uso | `src/application/partners/` (inclui o consentimento para o parceiro, também em papel — POR-RN-16 — e o envio mensal) |
| API | `src/app/api/{professionals,partners}/` (as rotas e as ações dividem `src/lib/server/data/` e `src/lib/server/professional-writes.ts`) |
| UI | `src/app/(staff)/{profissionais,parceiros}/` |
| testes | `tests/domain/`, `tests/app/equipe-actions.test.ts`, `tests/pages/staff-{profissionais,parceiros}.test.tsx`, `e2e/equipe.spec.ts` |
| exceções | [`excecoes.md`](excecoes.md) — matriz de casos de exceção e o teste de cada um |

## Decisões

- [ADR-003](../../adr/003-modelo-de-papeis-multi-empresa.md) — vínculo dinâmico do Profissional com pacientes
- [ADR-114](../../adr/114-decisoes-de-produto-oferta-de-vaga-relatorio-parceiro-e-email-hash-anonimizado.md) — relatório mensal por e-mail, sem dado clínico (RM-15)

## Decisões fechadas

O dono (Kalléo, 2026-11-19, [comentário no #945](https://github.com/KalleoPinheiro/estomasystech/pull/945#issuecomment-7007034790)) fechou os três recortes. São a EQP-RN-10:

1. A janela de consulta realizada permanece a de 24 meses do portal (POR-RN-11). O mês civil não filtra.
2. O envio continua na primeira execução do job no mês. O e-mail cita o mês anterior já fechado, inclusive na virada de janeiro para dezembro do ano anterior.
3. Parceiro inativo não recebe.
