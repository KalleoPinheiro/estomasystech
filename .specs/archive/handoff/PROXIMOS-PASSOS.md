# Próximos passos (fila única de passagem de bastão, ADR-109)

Atualizada em 2026-12-06, depois da v0.18.0. É o **único** arquivo de passagem de bastão: quem chega lê, quem sai atualiza no mesmo
PR (tira o que entregou, move o que mudou, acrescenta o que surgiu). Curto, em lista, sem nome de fornecedor.
O remoto e as issues valem se divergirem; quem notar corrige aqui.
Dois agentes dividindo o trabalho: regras, armadilhas e divisão por domínio em
[`docs/agents/handoff-outra-llm.md`](../../../docs/agents/handoff-outra-llm.md).

## Estado

- **Produção:** v0.18.0, publicada em 2026-12-06 (`54e6357d`, tag `v0.18.0`): assinatura ICP-Brasil do receituário pela autônoma (`#958` / `#1118` e `#1119`, migração `0109`, `PRO-RN-62`), **desligada** até as variáveis do VIDaaS; também o ADR-120 (`#976`) e o passivo de complexidade em `relatorios` e `agenda` (`#815`, restam 33 arquivos em `biome.json`). `#958` fechada à mão e EST-157 em `Em produção`. Antes: v0.17.0 (2026-12-04), v0.16.0 (2026-12-02), v0.15.0 (2026-12-01), v0.14.1 (2026-11-30) e v0.13.0 (2026-11-29).
- **Na `main`, fora da produção:** nada visível para a clínica; Next.js 16.5.2 com as correções de segurança de 15/12 (`#1131`). Avisos que ficaram sem correção no upstream (minimatch do Stryker, esbuild 0.18 do drizzle-kit) estão explicados no PR e não rodam em produção. Última migração `0109`; a próxima livre é `0110` (reservar na issue).
- **Staging (Vercel) pausada** por cota de CPU desde 2026-12-06. Enquanto isso, publicar com `sem_staging` no *Release deploy*: o `validar` faz build de produção e roda o E2E completo nos 3 shards do PR (`#1121`, `#1122`). Ensaiar antes com `dry_run`.
- **Release deploy** verifica a integridade (cifra, RLS e papéis) antes do backup: o dono não roda mais o script antes do clique.
- **O que entrou na v0.16.0:** 2FA opcional para toda a equipe e desativação pela própria pessoa (`#1090`, ADR-118, sem migração) e título do diálogo no celular (`#1092`).
- **O que entrou na v0.15.0:** timbre da clínica nos documentos e nos PDFs (`#965`, `#1077`, `0103`), resumo da estomia na parte
  visível da tabela (`#1071`), cuidados para a família e metas do plano (`#966`, `#1082`, `0104` e `0105`), botão + Novo plano no
  celular (`#1084`) e trava de versão do catálogo de diagnósticos (`#1080`, `0106`). Issues fechadas à mão.
- **O que entrou na v0.14.x:** 2ª etapa da contração do nascimento (`#1036`, migração `0096`), perfil e avaliação de ferida
  (`#959`, `0097` e `0098`), perfil e avaliação de estomia (`#960`, `0099` e `0100`, com `#1056`, `#1057` e `#1058`), Braden e RESVECH 2.0
  (`#962`, `0101`, com `#1060`), trava de versão do insumo (`#1016`, `0102`), atendente sem documento clínico e sem emissão de
  repasse (`#1045`, `#1049`, `#1063`), datas sem hora (`#1041`, `#1044`), túnel sem profundidade (`#1047`), alerta sistêmico no celular
  (`#1046`), ações da condição no celular (`#1042`) e E2E das sextas (`#952`). Issues fechadas à mão.
- **O que entrou na v0.12.0:** cadastro rápido (`#972`), aviso de paciente repetido (`#992`), Plano de acompanhamento (`#957`),
  receituário em PDF congelado e no portal (`#956`, `#998`) e a contração do e-mail de login (PR `#990`, migração `0091`).
- **O que entrou na v0.13.0:** curativo em etapas completo (`#963`, migrações `0093` a `0095`, com `#1025`, `#1026`, `#1027`, `#1030` e
  `#1031`), proposta do plano em PDF (`#964`), autônoma troca CPF por CNPJ (`#986`), critérios na avaliação de ferida (`#955`), botão
  Novo agendamento na tela Hoje (`#973`), ações da lista de pacientes (`#971`, `#1009`), categoria do insumo (`#1015`) e a 1ª etapa da
  contração do nascimento (`#1005`, PR `#1006`). Issues fechadas à mão: o `Closes #N` do squash não fecha; conferir a cada release.
- **CodeRabbit:** no plano grátis tem limite horário por organização (avisou limite no PR `#1112`). Avaliar todos os comentários quando ele revisar antes do merge.
- **Regras `deny` do Claude Code (2026-12-16):** `.claude/settings.json` nega push forçado, push na `main`, `rm -rf` e os scripts de produção em toda sessão, inclusive na nuvem, onde os hooks não rodam. Detalhe em `docs/engineering/conventions.md` (regra 8).
- **Fluxo ADR-109:** branch curta da `main`, um PR para a `main` por sessão, CI como revisor, squash automático em PR comum com
  CI verde. Classe 3 espera o clique no Environment `aprovacao-classe-3`, com o link do job e só com o CI verde. Staging publica
  sozinha a cada merge na `main`. Produção sai pelo workflow *Release deploy*, com o clique no Environment `producao`.

## Fila da v0.18.0 (sugestão pós-v0.17.0)

Não há P1 sem dependência aberto; se surgir, passa na frente de tudo. Quem pega segue a divisão de [`handoff-outra-llm.md`](../../../docs/agents/handoff-outra-llm.md) § 5 (A = release, infra, segurança e prontuário; B = agenda, CI instável e lint).

| # | Item | Quem | Condição |
| --- | --- | --- | --- |
| 1 | **#958** assinatura ICP-Brasil no receituário ([ADR-119](../../../docs/adr/119-assinatura-digital-icp-brasil.md)) | A | Partes 1 (`#1118`) e 2 (classe 3: migração `0109`, rotas OAuth2, UI, retenção, [`vidaas.md`](../../../docs/engineering/integrations/vidaas.md), `PRO-RN-62`) entregues; recurso **desligado** até o credenciamento na Valid. Próximos: validar ponta a ponta em homologação com as credenciais, depois `AD-RT` (carimbo do tempo) e CPF por profissional para clínica com várias profissionais (fase 2). |
| 2 | **#815** passivo de complexidade, um PR por domínio restante (`relatorios` e `agenda` pagos; restam 33 arquivos em `acesso`, `pacientes-prontuario` e compartilhados no `biome.json`) | B | P3, sem dependência de informação externa; toca `biome.json` (classe 3, exige clique do dono no `aprovacao-classe-3`). |
| 3 | **#975** prontuário: melhorar a edição da anotação | A | P2 visível; entra assim que o dono enviar o print/referência do que incomoda. |
| 4 | **#968** + `EST-16` Google Agenda na produção | B | P1 operacional; entra assim que o dono enviar print e credenciais de produção. |
| 5 | **#376** (parecer jurídico) e **#961** (termos por procedimento, bloqueada pela `#376`) | A | Entram quando o parecer jurídico liberar `#376`. |

Release seguinte: antes de mandar o passo a passo ao dono, confirmar que a `main` não andou e que a staging está verde no HEAD.

## Fora da fila imediata

- **Patrulha noturna** ([ADR-123](../../../docs/adr/123-patrulha-noturna.md)): depois do merge, as issues com o rótulo `patrulha` são a lista de manhã do que quebrou ou ficou instável na `main`. Ela só relata; corrigir é PR normal com `Closes #N`.
- **EST-217** testes de propriedade com `fast-check` (`tests/propriedades/`): acharam e consertaram a corrida do Google Agenda (cancelar ou remarcar enquanto o evento é criado, AGE-RN-29) e a série semanal no horário de verão (AGE-RN-28). Limite conhecido, fora deste PR: qualquer ação da recepção ainda grava a linha inteira da consulta (`save`), então duas ações simultâneas na mesma consulta ficam com a última; vale uma issue própria para gravação condicional por versão.
- **#862**, **#651** e **#650**: P3 de teste e desempenho sem falha nova; voltam se repetirem.
- **RM-14** WhatsApp com template oficial, **RM-05** pagamento online e **RM-17** TISS: esperam decisão do dono (regra 5).

## Espera o dono

- **#958** (assinatura ICP-Brasil no receituário, ADR-119): credenciamento na Valid e, depois, as variáveis `VIDAAS_CLIENT_ID`, `VIDAAS_CLIENT_SECRET`, `VIDAAS_BASE_URL` (host confirmado pela Valid) e `ICP_BRASIL_TRUST_ANCHORS` na staging, com o retorno `<APP_URL>/api/care-plans/assinatura-icp/callback` registrado na Valid ([`vidaas.md`](../../../docs/engineering/integrations/vidaas.md)).
- **#376** (parecer jurídico, condição para paciente real), **#654** (rotina mensal de 2026-11, ainda aberta) e `EST-16` (credenciais do Google Agenda em produção).
- Prints da **#975** e **#968**.
- Atualizar o proxy da borda em horário calmo e endurecer o SSH do VPS, conforme combinado (`#867` fechada em 2026-11-15; reabrir se ainda não foi feito).
- P1 de segurança vem antes de tela, desempenho ou dívida. Mobile first. Cobertura: piso 90% global e 100% no
  núcleo. `Closes #N` fecha a issue no merge. Homologação no board EST quer dizer na `main` e ainda não em
  produção.
