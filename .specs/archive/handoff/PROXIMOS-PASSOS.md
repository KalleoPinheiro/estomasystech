# Próximos passos (fila única de passagem de bastão, ADR-109)

Atualizada em 2026-12-02, depois da v0.16.0, com o backlog da v0.17.0. É o **único** arquivo de passagem de bastão: quem chega lê, quem sai atualiza no mesmo
PR (tira o que entregou, move o que mudou, acrescenta o que surgiu). Curto, em lista, sem nome de fornecedor.
O remoto e as issues valem se divergirem; quem notar corrige aqui.
Dois agentes dividindo o trabalho: regras, armadilhas e divisão por domínio em
[`docs/agents/handoff-outra-llm.md`](../../../docs/agents/handoff-outra-llm.md).

## Estado

- **Produção:** v0.16.0, publicada em 2026-12-02: 2FA opcional para toda a equipe e desativação pela própria pessoa (#1090,
  ADR-118, sem migração) e título do diálogo no celular (#1092). Antes: v0.15.0 (2026-12-01), v0.14.1 (2026-11-30),
  v0.13.0 (2026-11-29) e v0.12.0 (2026-11-23).
- **Na `main`, fora da produção:** #933 (correção da corrida no teste do canal de e-mail), #974 (filtros da agenda compactos, neutros e sem legenda duplicada — Opção 1), #967 partes 1 a 4 entregues (comorbidades/medicamentos `0107` PRO-RN-58, estado nutricional/IMC PRO-RN-59, exame vascular/sensitivo/ITB PRO-RN-60 e exames laboratoriais seriados `patient_lab_exams` `0108` PRO-RN-61), #958 discovery e ADR-119 entregues na `main` (PoC aguarda decisão de provedor e orçamento do dono), correção do portão para overrides de relaxamento do `biome.json` (`Refs #815`), correção do symlink de `.agents/skills/the-judge` no Stryker (#1104), e #815 domínios `financeiro` (3 arquivos), `equipe-parceiros` (4 arquivos) e `portal` (5 arquivos) pagos e removidos do `biome.json` (restam 44 arquivos). Última migração `0108`; a próxima livre é `0109` (reservar na issue).
- **Release deploy** verifica a integridade (cifra, RLS e papéis) antes do backup: o dono não roda mais o script antes do clique.
- **O que entrou na v0.15.0:** timbre da clínica nos documentos e nos PDFs (#965, #1077, `0103`), resumo da estomia na parte
  visível da tabela (#1071), cuidados para a família e metas do plano (#966, #1082, `0104` e `0105`), botão + Novo plano no
  celular (#1084) e trava de versão do catálogo de diagnósticos (#1080, `0106`). Issues fechadas à mão.
- **O que entrou na v0.14.x:** 2ª etapa da contração do nascimento (#1036, migração `0096`), perfil e avaliação de ferida
  (#959, `0097` e `0098`), perfil e avaliação de estomia (#960, `0099` e `0100`, com #1056, #1057 e #1058), Braden e RESVECH 2.0
  (#962, `0101`, com #1060), trava de versão do insumo (#1016, `0102`), atendente sem documento clínico e sem emissão de
  repasse (#1045, #1049, #1063), datas sem hora (#1041, #1044), túnel sem profundidade (#1047), alerta sistêmico no celular
  (#1046), ações da condição no celular (#1042) e E2E das sextas (#952). Issues fechadas à mão.
- **O que entrou na v0.12.0:** cadastro rápido (#972), aviso de paciente repetido (#992), Plano de acompanhamento (#957),
  receituário em PDF congelado e no portal (#956, #998) e a contração do e-mail de login (PR #990, migração `0091`).
- **O que entrou na v0.13.0:** curativo em etapas completo (#963, migrações `0093` a `0095`, com #1025, #1026, #1027, #1030 e
  #1031), proposta do plano em PDF (#964), autônoma troca CPF por CNPJ (#986), critérios na avaliação de ferida (#955), botão
  Novo agendamento na tela Hoje (#973), ações da lista de pacientes (#971, #1009), categoria do insumo (#1015) e a 1ª etapa da
  contração do nascimento (#1005, PR #1006). Issues fechadas à mão: o `Closes #N` do squash não fecha; conferir a cada release.
- **CodeRabbit:** no plano grátis bateu no limite na maioria dos PRs de #1006 a #1033 e não os revisou. Avaliar os comentários
  quando ele revisar; se avisar limite, decidir antes do merge se espera.
- **Fluxo ADR-109:** branch curta da `main`, um PR para a `main` por sessão, CI como revisor, squash automático em PR comum com
  CI verde. Classe 3 espera o clique no Environment `aprovacao-classe-3`, com o link do job e só com o CI verde. Staging publica
  sozinha a cada merge na `main`. Produção sai pelo workflow *Release deploy*, com o clique no Environment `producao`.

## Fila da v0.17.0 (ordem)

Triagem de 2026-12-02. Não há P1 de segurança aberto; se surgir, passa na frente de tudo. A release só sai com mudança
visível para a clínica: aqui, a anamnese estruturada (#967), fatiada em quatro entregas pequenas, cada uma visível sozinha.
Quem pega segue a divisão de [`handoff-outra-llm.md`](../../../docs/agents/handoff-outra-llm.md) § 5 (A = release, infra,
segurança e prontuário; B = agenda, CI instável e lint). A label `v0.17.0` no Linear marca o que entra.

| # | Item | Quem | Por quê |
| --- | --- | --- | --- |
| 1 | **#967 parte 1 (entregue na `main`, migração `0107`, PRO-RN-58):** comorbidades e medicamentos que atrasam a cicatrização em lista fechada, texto livre preservado | A | Base das partes 2, 3 e 4. |
| 2 | **#967 parte 2 (entregue na `main`, PRO-RN-59, sem migração):** peso, altura, IMC e alerta de perda ponderal (5% ou mais em 3 meses) | A | Traz o primeiro alerta automático da anamnese sobre a base da parte 1. |
| 3 | **#967 parte 3 (entregue na `main`, PRO-RN-60, sem migração):** pulsos por artéria, TEC, ITB com faixa, edema em cruzes e sensibilidade (monofilamento, diapasão, térmica) | A | Orienta indicação/restrição de terapia compressiva pelo ITB sobre a base da parte 1. |
| 4 | **#967 parte 4 (entregue na `main`, migração `0108`, PRO-RN-61):** tabela de exames laboratoriais por data (hemograma, PCR, HbA1c, albumina e outros), com valor de referência | A | Cifrada em `patient_lab_exams` (RLS + `CIPHERED_TABLES` = classe 3); completa a #967. |
| 5 | **#815** passivo de complexidade, um PR por domínio fora do prontuário (`financeiro`, `equipe-parceiros` e `portal` pagos; 3º domínio autorizado pelo dono, restam 44 arquivos) | B | P3, mas é o que B faz sem colidir com A. Até dois domínios nesta release (3º autorizado em 2026-12-02). |
| 6 | **#958** discovery ICP-Brasil (levantamento + ADR-119 entregues na `main`; PoC no receituário aguarda decisão do dono) | A | P2, sem código na release. Decisão de provedor/custo, política PAdES e sandbox pendentes com o dono. |
| 7 | **Release v0.17.0:** validação em thread limpa (Playwright, 4 larguras) e `release:prepare` | A | Sai com pelo menos a parte 1 da #967 na `main` e validada; o ideal é com as quatro. |

**Entram se o dono mandar o print:** #975 (edição da anotação, A, prontuário; P2 visível). (#974 entregue na `main` em 2026-12-02.)

Release seguinte: antes de mandar o passo a passo ao dono, confirmar que a `main` não andou e que a staging está verde no HEAD.

## Fora da v0.17.0

- **#968** (Google Agenda na produção) e **EST-16** (credenciais): fora a pedido do dono; faltam o print e as credenciais.
- **#376** (parecer jurídico) e **#961** (termos por procedimento, bloqueada pela #376): fora a pedido do dono.
- **#976** discovery Cutimed Wound Navigator: P3, depois da #958.
- **#862**, **#651** e **#650**: P3 de teste e desempenho sem falha nova; voltam se repetirem.
- **RM-14** WhatsApp com template da Meta, **RM-05** pagamento online e **RM-17** TISS: esperam decisão do dono (regra 5).

## Espera o dono

- **#958** (PoC de assinatura ICP-Brasil no receituário, ADR-119): escolha entre integração direta ou agregador multi-PSC (com orçamento), política AD-RB vs AD-RT, credenciais de sandbox e escopo de CPF da profissional.
- **#376** (parecer jurídico, condição para paciente real), **#654** (rotina mensal de 2026-11, ainda aberta)
  e EST-16 (credenciais do Google Agenda em produção).
- Prints da #975 e #968.
- Atualizar o Traefik (3.7.15 para 3.7.16) em horário calmo e endurecer o SSH do VPS, conforme combinado (a #867 foi fechada em
  2026-11-15; reabrir se o endurecimento ainda não foi feito).
- P1 de segurança vem antes de tela, desempenho ou dívida. Mobile first. Cobertura: piso 90% global e 100% no
  núcleo. `Closes #N` fecha a issue no merge. Homologação no board EST quer dizer na `main` e ainda não em
  produção.
