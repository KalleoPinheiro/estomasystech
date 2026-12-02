# Próximos passos (fila única de passagem de bastão, ADR-109)

Atualizada em 2026-12-01, depois da v0.15.0. É o **único** arquivo de passagem de bastão: quem chega lê, quem sai atualiza no mesmo
PR (tira o que entregou, move o que mudou, acrescenta o que surgiu). Curto, em lista, sem nome de fornecedor.
O remoto e as issues valem se divergirem; quem notar corrige aqui.
Dois agentes dividindo o trabalho: regras, armadilhas e divisão por domínio em
[`docs/agents/handoff-outra-llm.md`](../../../docs/agents/handoff-outra-llm.md).

## Estado

- **Produção:** v0.15.0, publicada em 2026-12-01 pelo *Release deploy* (PR #1087, staging verde em `669b8f4`, rollback =
  redeploy da v0.14.1: as migrações `0103` a `0106` são só aditivas). Antes: v0.14.1 (2026-11-30, rollback = backup por causa
  da `0096`), v0.13.0 (2026-11-29) e v0.12.0 (2026-11-23).
- **Na `main`, fora da produção (Homologação):** 2FA opcional para toda a equipe e desativação pela própria pessoa em
  Minha conta (#1090, ADR-118, classe 3, sem migração). Validar em thread limpa (Playwright, 4 larguras) antes do release.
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

## Fila (ordem)

1. **Depois:** #967 (anamnese estruturada e exames em série), #958 e #976 (discovery). #966 entregue em duas partes: cuidados para a família (PRO-RN-55) e metas do plano (PRO-RN-56).
   #961 espera a #376. #968 precisa de print e depende do EST-16. #974 e #975 precisam de print.
2. **Release seguinte:** quando houver mudança visível na `main`, `release:prepare` e *Release deploy*.
   Antes de mandar o passo a passo ao dono, confirmar que a `main` não andou e que a staging está verde no HEAD.
   Desde o PR da integridade automática, o *Release deploy* verifica a integridade (cifra, RLS e papéis) antes do backup e
   reprova sozinho: o dono não roda mais o script de integridade antes do clique. Depois do merge, o dono reinstala o
   `ci-migrate.sh` no VPS **uma vez** (producao.md § 4.9, passo 2, só a linha do `install`); sem isso o passo reprova.
3. **Espera decisão do dono** (regra 5): RM-14 WhatsApp com template da Meta, RM-05 pagamento online (PSP) e RM-17 TISS.
4. **Abertas sem urgência:** #933 (shard intermitente), #815, #651, #650, #862.

## Espera o dono

- **#376** (parecer jurídico, condição para paciente real), **#654** (rotina mensal de 2026-11)
  e EST-16 (credenciais do Google Agenda em produção).
- Atualizar o Traefik (3.7.15 para 3.7.16) em horário calmo e endurecer o SSH do VPS, conforme combinado (a #867 foi fechada em
  2026-11-15; reabrir se o endurecimento ainda não foi feito).
- P1 de segurança vem antes de tela, desempenho ou dívida. Mobile first. Cobertura: piso 90% global e 100% no
  núcleo. `Closes #N` fecha a issue no merge. Homologação no board EST quer dizer na `main` e ainda não em
  produção.
