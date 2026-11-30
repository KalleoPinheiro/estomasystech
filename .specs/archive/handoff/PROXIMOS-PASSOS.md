# Próximos passos (fila única de passagem de bastão, ADR-109)

Atualizada em 2026-11-29, depois da v0.13.0. É o **único** arquivo de passagem de bastão: quem chega lê, quem sai atualiza no mesmo
PR (tira o que entregou, move o que mudou, acrescenta o que surgiu). Curto, em lista, sem nome de fornecedor.
O remoto e as issues valem se divergirem; quem notar corrige aqui.

## Estado

- **Produção:** v0.13.0, publicada em 2026-11-29 pelo *Release deploy* (PR #1034, staging verde em `fe20fee`, rollback = redeploy
  da v0.12.0). Antes: v0.12.0 (2026-11-23) e v0.11.0 (2026-11-21).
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

1. **2ª etapa da contração do nascimento** (ADR-096, classe 3, P1 de segurança, #1036): em PR (#1037), migração `0096` com o
   `DROP COLUMN birth_date` e o drop dos quatro índices de texto do paciente (`pg_trgm` x3 e `idx_patients_full_name`). Antes
   do deploy que a leva: `nascimento=0` na linha `cifra_paciente` da verificação de integridade (`producao.md` § 3). Rollback
   por redeploy vale até a v0.13.0 (ela já não lê a coluna); tag anterior exige o backup.
2. **Telas e avaliação:** #959 entregue em 2 PRs (perfil da ferida, PRO-RN-49, migração `0097`; campos da
   avaliação, PRO-RN-50, migração `0098`; ambas só aditivas), #960 entregue em 2 PRs (perfil da estomia, PRO-RN-52,
   migração `0099`; avaliação da estomia, PRO-RN-53, migração `0100`; ambas só aditivas), #962 entregue (Braden e
   RESVECH 2.0 na avaliação, PRO-RN-54, migração `0101`, só aditiva).
3. **Depois:** #967 (anamnese estruturada e exames em série), #958 e #976 (discovery). #966 entregue em duas partes: cuidados para a família (PRO-RN-55) e metas do plano (PRO-RN-56).
   #961 espera a #376. #968 precisa de print e depende do EST-16. #974 e #975 precisam de print.
4. **Espera decisão do dono** (regra 5): RM-14 WhatsApp com template da Meta, RM-05 pagamento online (PSP) e RM-17 TISS.
5. **Abertas sem urgência:** #933 (shard intermitente), #815, #651, #650, #862.

## Espera o dono

- **#376** (parecer jurídico, condição para paciente real), **#654** (rotina mensal de 2026-11)
  e EST-16 (credenciais do Google Agenda em produção).
- Atualizar o Traefik (3.7.15 para 3.7.16) em horário calmo e endurecer o SSH do VPS, conforme combinado (a #867 foi fechada em
  2026-11-15; reabrir se o endurecimento ainda não foi feito).
- P1 de segurança vem antes de tela, desempenho ou dívida. Mobile first. Cobertura: piso 90% global e 100% no
  núcleo. `Closes #N` fecha a issue no merge. Homologação no board EST quer dizer na `main` e ainda não em
  produção.
