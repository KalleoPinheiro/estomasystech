---
title: "Handoff para dividir o trabalho entre dois agentes de LLM"
status: living
audience: [agent, dev, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-18
related:
  - AGENTS.md
  - docs/adr/109-fluxo-de-entrega-simplificado.md
  - .specs/archive/handoff/PROXIMOS-PASSOS.md
---

# Handoff para dividir o trabalho entre dois agentes de LLM

> **TL;DR.** Dois agentes de LLM trabalham no mesmo repositório, às vezes ao mesmo tempo. Este arquivo é o
> que o segundo agente precisa para começar sem perguntar nada ao dono: estado, fluxo (ADR-109), regras para
> não colidir, armadilhas técnicas, preferências do dono e a divisão da fila por domínio. A fila viva está no
> Linear (time EST, [processo](processo.md)); o estado de produção, `main` e staging fica em
> [`PROXIMOS-PASSOS.md`](../../.specs/archive/handoff/PROXIMOS-PASSOS.md). O remoto e o Linear valem se
> divergirem deste texto.

O repositório é **público**: nada de dado de paciente, segredo, IP, nome de container ou credencial em issue,
PR, commit ou doc. Os agentes são chamados aqui de **Agente A** (o que já trabalha no projeto) e **Agente B**
(o que está chegando), sem nome de fornecedor.

## 1. Leia antes, nesta ordem

1. [`AGENTS.md`](../../AGENTS.md): produto, comandos e as 8 regras invioláveis. É a fonte única; este arquivo não a repete.
2. [ADR-109](../adr/109-fluxo-de-entrega-simplificado.md): o fluxo de entrega vigente.
3. A fila no Linear (time EST, por prioridade; [processo](processo.md)) e [`PROXIMOS-PASSOS.md`](../../.specs/archive/handoff/PROXIMOS-PASSOS.md): estado de produção, `main` e staging e o que espera o dono.
4. [`CONTEXT.md`](../../CONTEXT.md): glossário. Use os termos dele (ex.: "Plano de acompanhamento", não "pacote").
5. O README do domínio que a issue toca, pela tabela "Mapa de contexto" do `AGENTS.md`.

Documentos marcados `status: superseded` (ex.: `docs/engineering/convivencia-llms.md`, ADR-052, ADR-103) descrevem
o fluxo antigo, com release aberta, vagas e handoff por issue. **Não siga.** Vale o ADR-109 e este arquivo.

## 2. Estado em 2026-12-02

| Onde | O quê |
| --- | --- |
| Produção | **v0.16.0** (publicada em 2026-12-02): 2FA opcional para toda a equipe e desativação pela própria pessoa (#1090, ADR-118, sem migração) e o título do diálogo no celular (#1092). Antes: v0.15.0 (2026-12-01). |
| `main` | Liberada. Nada na `main` fora da produção. |
| Em andamento (Agente A) | Automação da verificação de integridade pré-release (scripts de produção e workflow). Domínio reservado: release/infra. |
| Última migração | `drizzle/0106_catalogo-versao.sql`. A próxima livre é `0107`, a reservar (ver § 4). |
| Pós-release da v0.16.0 | Mover as EST para "Em produção" (a integração fecha #1090 e #1092; feche à mão se ficarem abertas). |

## 3. Fluxo de entrega (ADR-109) em uma tela

1. **Branch curta a partir da `main` atualizada:** `feat/<slug>`, `fix/<slug>` ou `docs/<slug>`. Uma issue, uma sessão, um PR.
2. **PR para a `main`, já pronto** (rascunho deixa "Gate do PR" e `ci` vermelhos de propósito). Descrição com `Fixes DEV-N` e `Refs #N`; commits sem `Fixes`/`Closes`.
   Changeset (`npm run changeset`) se tocar `src/`, `drizzle/` ou `Dockerfile`; `--empty` se nada muda para a clínica.
   Doc do domínio no mesmo PR quando o comportamento muda (regra 6).
3. **O CI é o revisor:** typecheck, lint (Biome), cobertura (100% no núcleo, 90% global), integração com Postgres real,
   compatibilidade da migração, E2E, mutação nos arquivos de regra alterados e integridade dos testes (regra 8).
4. **Merge:** habilite o auto-merge (squash). Se o PR já estiver verde, mergeie em squash: o dono autorizou isso para PR
   comum com CI verde. Avalie **todo** comentário de bot (CodeRabbit, Copilot) antes de encerrar: o procedente vira
   correção no próprio PR ou issue nova feita logo em seguida.
5. **Classe 3** (`npm run check:risco`: login/auth, cifra, escopo de empresa, auditoria, migração não aditiva, RLS,
   workflows, portão de testes, deploy e backup): o check "Portão de risco" espera o clique do dono no Environment
   `aprovacao-classe-3`. Rode a revisão the-judge na sessão antes. Peça o clique **só com o CI verde no head final**,
   com o link exato do job.
6. **Staging automática:** cada merge na `main` reconstrói a staging e roda a validação logada (3 papéis, larguras
   360, 390, 768 e 1280). Leva uns 15 min.
7. **Produção, só com o dono:** `npm run release:prepare -- --rollback=redeploy|backup` numa branch curta, PR
   `chore(release): vX.Y.Z`, staging verde nesse SHA, verificação de integridade, backup e o workflow **Release deploy**
   (dry_run antes, depois o real, com aprovação no Environment `producao`), deploy da tag no Coolify. Release só sai
   com mudança visível para a clínica.
8. **Passagem de bastão:** a fila e o estado de cada task ficam no Linear (time EST); quem sai atualiza a EST e, no mesmo PR, o estado do projeto no `PROXIMOS-PASSOS.md` ([`processo.md`](processo.md) § 2).

## 4. Regras de divisão (para não colidir)

| Regra | Como cumprir |
| --- | --- |
| **Uma issue por agente por vez** | Termine (PR mergeado ou devolvido) antes de pegar outra. |
| **Nunca o mesmo domínio ao mesmo tempo** | Domínio = linha do "Mapa de contexto" do `AGENTS.md`. Release/infra/CI/workflows contam como um domínio só. |
| **Reservar antes de começar** | EST no Linear em "Em andamento" e comentário nela: `Assumida: <agente>, branch fix/est-<n>-<slug>, migração <número> (se houver)`. Sem reserva visível, não comece ([`processo.md`](processo.md) § 2). |
| **Número de migração** | Próximo livre = maior arquivo em `drizzle/` + reservas abertas nas issues. Reserve o número no mesmo comentário. |
| **Arquivos globais** | `AGENTS.md`, `CONTEXT.md`, `.specs/STATE.md`, `PROXIMOS-PASSOS.md`, `package.json`, `drizzle/meta/*` e workflows: edite só o trecho seu e faça merge da `main` antes do push. |
| **Publicação em curso** | Enquanto um agente prepara ou publica release (PR `chore(release)` aberto ou dono avisou), o outro **não mexe no GitHub**: sem push, merge, comentário ou issue, até o aviso de fim. |
| **`main` congelada** | Quando o dono congelar a `main` (ex.: entre preparar e publicar uma release), abra PR mas não mergeie. |
| **Linear e issues em dia** | A cada entrega: EST no estado certo e com o que foi feito. Crie a task pelo Linear (a issue espelho nasce sozinha); issue criada no GitHub vira EST em Triage: triar no mesmo dia, com prioridade (P0 Urgente para exposição ativa ou perda de dado, P1 Alta, P2 Média, P3 Baixa). |
| **Homologação** | Estado da EST para "na `main`, ainda não em produção". A automação de PR do Linear leva a EST para cá no merge. Depois do deploy, para "Em produção", e a integração fecha a issue espelho. |
| **Escopo de produto** | Decisão de produto não é do agente (regra 5): registre como pergunta aberta na issue. Escolha técnica dentro da issue você decide, documenta (ADR ou doc do domínio) e segue. |
| **Teste existente** | Intocável (regra 8). Mudar só se o requisito mudou, com `TESTE-ALTERADO: <motivo>` no PR. |
| **Autoria** | Commits com trailer `Co-authored-by:` do seu agente, para o dono saber quem fez o quê. |

## 5. Divisão proposta da fila

Proposta por domínio. O dono pode trocar; a ordem dentro de cada coluna segue a prioridade (P1 de segurança antes de tudo).

| Agente A (já no projeto) | Agente B (chegando) |
| --- | --- |
| **release/infra/CI:** automação da verificação de integridade (em andamento); pós-release da v0.16.0; próximos `release:prepare`. | **agenda:** #974 filtros (quando houver print), #968 Google Agenda na produção (quando houver print e credenciais do EST-16), #650 E2E do filtro de status se voltar. |
| **acesso/segurança:** qualquer P1 de segurança que surgir, ajustes do 2FA (#1090) depois da validação. Tudo classe 3. | **CI/testes fora de release:** #933 shard de cobertura intermitente, #862 E2E de produção a frio, #651 tempo bloqueado de /triagem. Coordenar com o A: se ele estiver em release/infra, espere. |
| **pacientes-prontuario:** #967 anamnese estruturada e exames em série, #975 edição da anotação (quando houver print). | **dívida de lint (#815):** um PR por domínio, só em domínio que o A não estiver tocando (ex.: estoque, financeiro, relatórios, equipe-parceiros). |
| **discovery:** #958 ICP-Brasil (sem guardar chave no servidor), #976 Cutimed Wound Navigator. | Domínios hoje sem fila (estoque, financeiro, portal, relatórios, comunicação): bugs novos que o dono trouxer. |

Fora dos dois: #376 (jurídico), #654 (rotina mensal), EST-16 (credenciais do Google Agenda), #961 (espera a #376),
RM-14 WhatsApp com template da Meta, RM-05 pagamento online e RM-17 TISS esperam decisão do dono.

## 6. Armadilhas técnicas

**Ambiente e build**

- Node **24** (`>=24.11 <25`), npm **11.21.1** (o `release:prepare` exige). Na nuvem o `node` do PATH pode ser 22: prefixe o 24.
- Next.js 16 tem quebras em relação ao que o modelo conhece: leia `node_modules/next/dist/docs/` antes de usar API nova.
  Dev com `npm run dev` (Turbopack), em `localhost` ou `127.0.0.1` (o reload infinito da nuvem foi resolvido na DEV-245).
- Não crie `.env` na raiz: o Vitest carrega e quebra testes de falha fechada. Segredos de dev em `.env.development.local`.
- Não remova `--max-old-space-size=4096` do build nem o `NODE_OPTIONS` do `Dockerfile`. Build local pode precisar de 6144.
- `import()` com template literal (`${}`) é proibido; use caminho literal ou mapa `as const`.
- PGlite (testes unitários) **não aplica RLS**: isolamento entre empresas só se prova na suíte de integração (Postgres real).
- Next copia módulos por camada: `instanceof` de erro entre Server Action e rota falha, e o minify apaga nome de classe.
  Compare por código de erro, não por classe.

**Git e PR**

- **Nunca `git add -A`**: `vitest --changed` cria `.tmp-migrate-*` na raiz. Adicione arquivo por arquivo.
- PR criado com conflito não dispara o CI: faça merge da `main` na branch e push.
- Auto-merge armado mergeia antes de um push de ajuste. Confira se o PR já entrou antes de pushar; senão o push recria a branch apagada.
- Não use `Closes #N`: fechar a issue espelho leva a DEV direto para "Em produção". Use `Fixes DEV-N` + `Refs #N` só na descrição do PR: palavra que fecha num commit também pula Homologação.
- "Impacto do diff" cancelado por run duplicado derruba o "Gate do PR": rerun resolve. Rerun não relê corpo nem variáveis do PR.
- `pull_request_target` roda o workflow da **base**, não o do PR.

**Migrações**

- Dois PRs com o mesmo número de migração: o segundo a entrar faz merge da `main`, volta `drizzle/meta` (snapshot e journal)
  para o da `main`, apaga o próprio SQL e regenera com o número seguinte.
- `drizzle-kit generate` emite `DROP COLUMN birth_date` por causa de um resto de snapshot: apague a linha da migração nova
  e confira o snapshot gerado.
- Migração não aditiva, `CREATE POLICY`/`ENABLE`/`FORCE ROW LEVEL SECURITY`, e tabela clínica nova que entra na recifra
  (`reencrypt-clinical-data.ts`) são **classe 3**.
- O check "Compatibilidade da migração" roda a suíte de integração **da base** sobre o esquema novo: teste antigo que lê uma
  coluna removida reprova. Solução: PR curto só de teste antes do PR da migração.

**Testes**

- Mutação (Stryker) só enxerga `tests/domain` e `tests/application`. Caso de uso testado só em `tests/app` sai com nota baixa
  e reprova: escreva teste de aplicação com fakes.
- `toEqual` do DTO inteiro barra campo novo: o teste existente é intocável, então avalie antes se o campo cabe no DTO.
- E2E `pacientes.spec`: não repita celular de paciente já usado; use `e2e/support/possible-duplicate.ts`.
- Importar Server Action em componente do grafo da agenda deixa os testes jsdom lentos.
- `rerender` em teste jsdom precisa repetir `ToastProvider` e `TooltipProvider`.

**Tetos de documento (testes em `tests/docs/`)**

- `AGENTS.md` ≤ 150 linhas. `.specs/STATE.md` ≤ 250 linhas (hoje no teto: tire algo para pôr algo).
- Todo `docs/**` tem frontmatter (`npm run check:docs`).

## 7. Preferências do dono

- **Mobile first:** toda tela nasce em 360 px e sobe para 390, 768 e 1280.
- **P1 de segurança vem antes** de tela, desempenho ou dívida. PR de classe 3 fica pronto esperando o clique enquanto outro trabalho anda.
- **Só funcionalidade:** nada de PR de processo ou de cerimônia. Mudança rápida e eficaz, sem gambiarra e sem tentativa e erro.
- **Passo a passo de terminal:** um comando por linha, sem aspas, sem crases, sem `*` nem `#` em linha única (o terminal dele é zsh).
  Diga **onde** roda cada comando (WSL dele ou dentro do VPS). Não peça para colar chave em editor.
- **Nunca** peça senha, nunca peça para apagar branch, nunca peça saldo em console de API.
- **Ao dono só vai** o que só ele pode fazer: clique de classe 3, deploy de produção, credenciais, painéis, jurídico, dinheiro.
  Mande uma ação, o motivo e o link, em lista curta.
- **Status:** curto, começando pelo que depende dele.
- Staging nunca usa dado de produção. Dado de saúde sob LGPD: segurança antes de crescimento.

## 8. Checklist de quem pega uma issue

1. `git fetch origin main` e confira se há PR `chore(release)` aberto ou aviso de publicação. Se houver, espere.
2. Confira se a issue e o domínio estão livres (comentários de reserva, EST em andamento, PRs abertos).
3. Comente a reserva na issue (branch e, se houver, número de migração) e mova a EST para "Em andamento".
4. Branch curta da `main`, implementação com testes, `npm run typecheck`, `npm run lint`, `npm run test:changed -- origin/main`.
5. Changeset, doc do domínio, `PROXIMOS-PASSOS.md` atualizado.
6. PR pronto para a `main` com `Fixes DEV-N` e `Refs #N` na descrição (commits só com `Refs`), auto-merge (squash). Classe 3: the-judge e pedido de clique com o link do job.
7. Depois do merge: confira a EST em Homologação, comentários do CodeRabbit avaliados, reserva liberada na issue.
