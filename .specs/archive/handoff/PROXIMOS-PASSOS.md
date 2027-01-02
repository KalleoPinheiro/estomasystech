# Próximos passos (estado do projeto para a passagem de bastão, ADR-109)

Atualizada em 2027-01-02. É o **único** arquivo de estado do projeto: quem chega lê, quem sai atualiza no mesmo PR.
A **fila das tasks está no [quadro do GitHub Projects](https://github.com/users/KalleoPinheiro/projects/2)** (privado; o Linear ficou só como histórico), com prioridade e estado; aqui fica o que não é task: produção, `main`,
staging, migração e o que espera o dono ([`processo.md`](../../../docs/agents/processo.md) § 2). Curto, em lista,
sem nome de fornecedor. O remoto, o quadro e as issues valem se divergirem; quem notar corrige aqui.
Dois agentes dividindo o trabalho: regras, armadilhas e divisão por domínio em
[`docs/agents/handoff-outra-llm.md`](../../../docs/agents/handoff-outra-llm.md).

## Estado

- **Produção:** v0.19.1, publicada em 2027-01-01 (`9e46128e`, tag `v0.19.1`) pelo *Release deploy* (run 53147057044, 2ª tentativa), com validação logada efêmera e fumaça de produção verdes. Label `v0.19.1` aplicada e as 7 DEVs do lote (DEV-253 a DEV-257, DEV-259 e DEV-260) em "Em produção"; a DEV-53 segue aberta até o checklist da rotina (`#654`). A v0.19.0 nunca foi publicada: parou no backup externo em 2026-12-31 e foi revertida pela fumaça em 2027-01-01 (run 53140118676), por changeset pendente na `main`. Antes: v0.18.2 (2026-12-30, `ae18084c`), v0.18.1 (2026-12-19, `b781cfd8`, primeiro release sem staging, ADR-124), v0.18.0 (2026-12-06, `54e6357d`), v0.17.0 (2026-12-04), v0.16.0 (2026-12-02), v0.15.0 (2026-12-01), v0.14.1 (2026-11-30) e v0.13.0 (2026-11-29).
- **v0.20.0 preparada, à espera do *Release deploy*** (migrações `0111` e `0112`, as duas aditivas; rollback `redeploy` para `9e46128e`, a v0.19.1). Até ela sair, nenhum PR com changeset que suba a versão entra na `main`. O lote:
  - Atendimento e agenda: registrar a evolução direto da consulta (DEV-267, `#1225`); próximo horário, 24h, busca por paciente e cancelada com selo (DEV-269, `#1227`); correções da busca no celular e da data do pagamento (DEV-275, `#1238`); no celular a Agenda abre no Dia (PR `#1253`); hora em 24h nas Configurações (`#1256`); termo da busca de paciente fora do endereço (PR `#1250`).
  - Dinheiro: valor, pagamento e fatura ao concluir (DEV-268, `#1226`) e recebido pelo dia do pagamento (DEV-272, `#1234`).
  - Quem atende sozinha: menu, Recebimentos e primeiros passos (DEV-273, `#1236`).
  - Papéis das ações da ficha iguais aos da API (DEV-271, `#1231`).
  - Porta de entrada (DEV-274, `#1237`): tela Pedidos de acesso na plataforma, canal de e-mail compartilhado e página `/pedir-acesso`. **O canal e a página saem desligados**: sem `SHARED_EMAIL_*` e `ACCESS_REQUEST_CONTACT_EMAIL` nada é enviado e a página responde 404. Aviso de privacidade v4.
  - Trilha de auditoria pelo id da conta (DEV-262, `#1211`; todos entram de novo uma vez) e rotação de chave completa (DEV-261, `#1210`).
  - Só no repositório: melhorias do *Release deploy* (`#1218` a `#1220`).
- **O que entrou na v0.19.1** (sem migração, rollback `redeploy` para `ae18084c`): a conferência de logo e avatar lê o arquivo uma vez só (DEV-260, `#1213`); o admin que também atende liga a própria conta ao cadastro profissional (DEV-254, `#1205`, classe 3); a autônoma já nasce com cadastro profissional ligado à conta (DEV-255, `#1201`); a nova consulta abre com a única profissional ativa (DEV-256, `#1202`); a consulta de valor zero é concluída sem fatura e sem repasse fixo (DEV-257, `#1203`). A DEV-253 foi a descoberta que originou as DEV-254 a DEV-257, sem código próprio. Só no repositório: o workflow Docker não fica mais preso quando o `apt` trava (DEV-259, `#1208`), parse5 8.1.1 em dependência de desenvolvimento e renovação do risco aceito de minimatch e esbuild (DEV-53, `#1194` e `#1195`).
- **O que entrou na v0.18.2** (sem migração, rollback `redeploy` para `b781cfd8`): `@still-void/ui` 3.6.1 sem os remendos locais que ela cobre (DEV-222, `#1145`); refatoração sem efeito para a clínica em 33 arquivos do passivo de complexidade, que zerou (DEV-103, `#815`): 9 compartilhados, 10 de cadastro e documentos, 8 de acesso (`#1188`), 5 da ficha do paciente (`#1189`) e `session.ts` (classe 3); quatro cortes de tela em celular e tablet: horário na agenda do mês, toque no menu, nome na Hoje e anel de foco na avaliação (DEV-248 a DEV-251, `#1180` a `#1183`); anel de foco inteiro também quando a avaliação de ferida rola com o teclado (DEV-251, `#1183`) e botão "+N mais" sempre visível na agenda do mês em toque (DEV-252, `#1187`), ambos no PR `#1190`; e, só no repositório, o E2E de cadastro antes da busca num servidor recém-iniciado (DEV-128, `#862`) e as skills dos agentes reduzidas de 71 para 21 (DEV-219, `#1178`); `next dev` hidrata em 127.0.0.1 (DEV-245, `#1176`), poda de lições só por comando explícito (DEV-246, `#1174`) e E2E do filtro da agenda (DEV-48, `#1179`).
- **O que entrou na v0.18.1** (rollback `redeploy` para `54e6357`):
  - Produção: Next 16.5.2 + sharp 0.35.6 + semver 7.8.6 (`#1132`, DEV-214), agenda/Google Agenda/série semanal (`#1143`, DEV-217), trava otimista de versão da agenda + retenção com migração aditiva `0110` (`#1168`, DEV-238).
  - CI/processo: regras `deny` do Claude Code (`#1125`), skill `verify` (`#1127`), classe 3 pelo conteúdo (`#1126`, ADR-121), classe 3 na release (`#1133`, ADR-122), patrulha noturna (`#1135`, ADR-123; resumo em `patrulha/relatorios` `#1151`, DEV-232), eliminação do staging e validação logada efêmera (`#1169`, DEV-240, ADR-124), ajustes de E2E (`#1156`, `#1164`, `#1171`).
  - Avisos que ficaram sem correção no upstream (minimatch do Stryker, esbuild 0.18 do drizzle-kit) estão explicados no PR `#1132` e não rodam em produção.
- **Última migração `0112`** (`0112_link-de-confirmacao-do-pedido.sql`); em produção, até a v0.20.0 sair, é a `0110`. **A próxima livre é `0113`** (reservar na issue).
- **O que entrou na v0.18.0:** assinatura ICP-Brasil do receituário pela autônoma (`#958` / `#1118` e `#1119`, migração `0109`, `PRO-RN-62`), **desligada** até as variáveis do VIDaaS; também o ADR-120 (`#976`) e o passivo de complexidade em `relatorios` e `agenda` (`#815`, restam 33 arquivos em `biome.json`). `#958` fechada à mão e EST-157 em `Em produção`.
- **Staging (Vercel) eliminada pelo `#1169` ([ADR-124](../../../docs/adr/124-eliminacao-do-ambiente-de-staging.md)):** substituída por validação logada efêmera em container Docker + Postgres 18 no workflow `validacao-logada.yml` (roda em PRs de código, na `main` e no *Release deploy*).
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
  contração do nascimento (`#1005`, PR `#1006`). Desde 18 dez 2026 os PRs usam `Refs #N` e a issue fecha quando a EST vai para "Em produção"; conferir a cada release.
- **CodeRabbit:** no plano grátis tem limite horário por organização (avisou limite no PR `#1112`). Avaliar todos os comentários quando ele revisar antes do merge.
- **Regras `deny` do Claude Code (2026-12-16):** `.claude/settings.json` nega push forçado, push na `main`, `rm -rf` e os scripts de produção em toda sessão, inclusive na nuvem, onde os hooks não rodam. Detalhe em `docs/engineering/conventions.md` (regra 8).
- **Fluxo ADR-109:** branch curta da `main`, um PR para a `main` por sessão, CI como revisor, squash automático em PR comum com
  CI verde. Classe 3 espera o clique no Environment `aprovacao-classe-3`, com o link do job e só com o CI verde. Validação logada efêmera roda na `main` e no *Release deploy* (sem staging, ADR-124). Produção sai pelo workflow *Release deploy*, com o clique no Environment `producao`.

## Fila

A fila está no [quadro do GitHub Projects](https://github.com/users/KalleoPinheiro/projects/2): estados "Planejada/Brief" (pronta para pegar) e "Backlog", em ordem de prioridade.
P0 vem antes de tudo; depois, P1 sem dependência passa na frente de P2 e P3. A condição de cada item (o que falta, quem destrava) fica na issue ou no rascunho do quadro. As chaves `DEV-N` e `EST-N` deste arquivo são do Linear; no quadro elas estão no campo Task.

Release seguinte: antes de mandar o passo a passo ao dono, confirmar que a `main` não andou e que o CI (incluindo a validação logada efêmera) está verde no HEAD.

## Fora da fila imediata

- **Patrulha noturna** ([ADR-123](../../../docs/adr/123-patrulha-noturna.md)): depois do merge, as issues com o rótulo `patrulha` são a lista de manhã do que quebrou ou ficou instável na `main`. Ela só relata; corrigir é PR normal com `Fixes #N`.
- **EST-217** testes de propriedade com `fast-check` (`tests/propriedades/`): acharam e consertaram a corrida do Google Agenda (cancelar ou remarcar enquanto o evento é criado, AGE-RN-29) e a série semanal no horário de verão (AGE-RN-28). A gravação condicional por versão da consulta foi entregue depois em `DEV-238` (`#1168`, migração `0110`).
- **DEV-258** (`#1204`): `tests/propriedades/lembretes.test.ts` pode falhar por sorteio (horário de verão que começa à meia-noite, ex.: Santiago). Defeito anterior ao lote da v0.19.0; reexecutar o shard e anotar na issue.
- **#651**: P3 sem falha nova; volta se repetir (a `#650` fechou na v0.18.2).
- **RM-14** WhatsApp com template oficial, **RM-05** pagamento online e **RM-17** TISS: esperam decisão do dono (regra 5).

## Espera o dono

- **DEV-254, conferir em produção:** ligar a própria conta em Minha conta e ver se a próxima evolução sai com o nome dela. A ligação não se desfaz pela tela: conferir o nome antes de confirmar.
- **Backup cifrado:** recolocar o filtro de IP do servidor no token novo do R2 e apagar o token antigo ([`producao.md`](../../../docs/engineering/producao.md) § 0.1).
- **Publicar a v0.20.0:** *Release deploy* da `main` com `version=0.20.0` e `rollback=redeploy`, primeiro com `dry_run`. Não criar variável nova no Coolify.
- **E2E intermitente, causa desconhecida:** `e2e/server-first-portal.spec.ts` ("/portal de paciente em 390px com rede lenta, execução 5") estourou 60 s no `page.goto` na 1ª tentativa do run 53147057044. Passou na 2ª, nas 5 publicações anteriores e em 2 rodadas locais. O job não guardou o trace. Se repetir, investigar antes de rodar de novo.
- **#958** (assinatura ICP-Brasil no receituário, ADR-119): credenciamento na Valid (andamento e texto do pedido em `#1142` / `DEV-221`) e, depois, as variáveis `VIDAAS_CLIENT_ID`, `VIDAAS_CLIENT_SECRET`, `VIDAAS_BASE_URL` (host confirmado pela Valid) e `ICP_BRASIL_TRUST_ANCHORS` no ambiente de homologação/produção, com o retorno `<APP_URL>/api/care-plans/assinatura-icp/callback` registrado na Valid ([`vidaas.md`](../../../docs/engineering/integrations/vidaas.md)).
- **DEV-261:** até a v0.20.0 estar em produção, **não remover chave antiga depois de uma rotação** (`producao.md` § 6).
- **DEV-262:** com a v0.20.0 estável, converter a trilha antiga uma vez (`producao.md` § 10.1). Não tem volta: simular antes.
- **DEV-274, abrir a página de pedido:** só com o aviso próprio dela aprovado e o canal compartilhado ligado; ao abrir, `SHARED_EMAIL_DAILY_LIMIT=80` ([`onboarding.md`](../../../docs/engineering/onboarding.md)).
- **DEV-263**: teste de restauração de janeiro, com o roteiro na DEV, junto da rotina mensal (1º sábado, 2027-01-02).
- **DEV-17** (parecer jurídico, condição para paciente real; o espelho `#376` foi fechado por engano da sincronia), **#654** (rotina mensal de 2026-11, ainda aberta) e `EST-16` (credenciais do Google Agenda em produção).
- Prints da **#975** e **#968**.
- **Desligar o que sobrou da staging** (ADR-124, ações pós-merge; o ciclo de release verde sem staging já aconteceu com a v0.18.1): o projeto da staging na Vercel e a branch `staging` do Neon. A branch remota `staging` no GitHub já não existe.
- Atualizar o proxy da borda em horário calmo e endurecer o SSH do VPS, conforme combinado (`#867` fechada em 2026-11-15; reabrir se ainda não foi feito).
- P1 de segurança vem antes de tela, desempenho ou dívida. Mobile first. Cobertura: piso 90% global e 100% no
  núcleo. A issue fecha no merge (`Fixes #N`) e a task vai para Homologação, que no quadro quer dizer na `main` e ainda não em
  produção.
