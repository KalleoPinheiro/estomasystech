---
title: "Classe de risco da PR e veredito do the-judge"
status: living
audience: [dev, ops, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-19
---

# Classe de risco da PR e veredito do the-judge

Fase 2c do fluxo enxuto (ADR-097, PR #758, issue #756).
Princípio: **humano onde o erro é irreversível; máquina onde é reversível e verificável.** A classe sai do
diff por script, sem LLM. O the-judge entra por cima desse piso, com saída estruturada.

## 1. Classe de risco (`npm run check:risco`)

```bash
npm run check:risco                          # texto, contra a base detectada (a mesma do check:changeset)
npm run check:risco -- --json                # relatório classificar-risco/v1
npm run check:risco -- --saida-github        # classe=N e aprovacao_humana=true|false ($GITHUB_OUTPUT)
npm run check:risco -- --base origin/release/v0.6.2
npm run check:risco -- --base <sha> --head <sha>   # conteúdo do head via git, árvore de trabalho intacta
npm run check:risco -- --migracao rel.json   # usa um check-migracao/v1 já gerado
```

Sai com `0` sempre que consegue classificar: a classe é informação para o deploy e para a aprovação, não reprova
a PR. Sai com `1` só se o `git diff` falhar. A lista de caminhos usa `git diff -z` (separador NUL, sem as aspas
do `core.quotePath`): nome com acento, espaço, aspas ou quebra de linha continua casando com a regra.

| Classe | Critério | Aprovação humana |
| --- | --- | --- |
| 0 | só documentação (`.md` fora de código) e testes (`tests/`, `e2e/`) | não |
| 1 | código sem migração e sem caminho sensível | não |
| 2 | mudança em `package-lock.json` sem dependência sensível de runtime | não |
| 2 | migração **aditiva** (passa no `check:migracao`), sem caminho sensível; ou só lockfile (acima) | não |
| 3 | qualquer caminho sensível, migração não aditiva ou com erro, relatório de migração ausente, dependência sensível | **sim** |

**Onde o dono aprova a classe 3 (ADR-122).** Classe 3 só de produto (`escopo-de-empresa`, `cifra`, `auditoria`,
`auth`, `migracao-nao-aditiva`) com todo o diff em `src/`, `drizzle/`, `tests/`, `e2e/`, `docs/`, `.md` na raiz,
changeset (`.changeset/*.md`) ou spec (`.specs/**/*.md`) sai com `revisaoNaRelease: true`: o Portão de risco não
pede o clique no PR, e o dono a revisa no disparo do Release deploy, onde o job `resumo-classe-3` (juiz
da última publicação aprovada, sem instalar o SHA publicado) lista toda classe 3 desde ela antes do Environment
`producao` (a de controle vem anotada; depois de um commit que muda o classificador, tudo entra como não
classificado). Qualquer outra regra de classe 3 (dependência sensível incluída), qualquer arquivo fora
do produto no mesmo diff (`package.json`, lockfile, `scripts/`, `.changeset/config.json`...) ou o teste
`tests/lib/tenant-scope.test.ts` (guarda a lista de `systemScope`) continua com o clique no PR (Environment
`aprovacao-classe-3`). Base sem o campo ou JSON ilegível: clique no PR.

A classe da PR é a **maior** entre os arquivos. O relatório lista só os motivos da classe final.

### Caminhos sensíveis (classe 3)

Lista única em `CAMINHOS_SENSIVEIS` (`scripts/release/classificar-risco-lib.ts`):

| Regra | Caminhos |
| --- | --- |
| `escopo-de-empresa` | `**/tenant-scope*.ts`, `src/lib/auth/*-scope.ts`, `tests/lib/tenant-scope.test.ts` (allowlist do `systemScope()`) |
| `cifra` | `data-cipher`, `crypto`, `blind-index`, `reencrypt-clinical-data` |
| `auditoria` | `src/{domain,application}/audit/`, repositórios de auditoria em `src/infrastructure/` |
| `auth` | `src/domain/auth/`, `src/lib/auth/`, `src/proxy.ts` |
| `dados-de-producao` | `scripts/backup*.sh`, `scripts/restore*.sh` (backup e restauração) |
| `imagem-e-deploy` | `Dockerfile`, `deploy/` |
| `workflow` | `.github/workflows/`, `.github/CODEOWNERS` |
| `portao` | `scripts/gate/`, `scripts/gate-cloud*`, `scripts/release/`, `scripts/check-*` e `scripts/docker-smoke.sh` (executados pelo `ci.yml`), `.gate/`, `.husky/`, `.claude/hooks/`, `.claude/settings.json`, `vitest*.config.mts`, `stryker.config.json`, `playwright*.config.ts` (`playwright.config.ts`, `playwright.prod.config.ts`, `playwright.console.config.ts` e o mesmo formato), `biome.json` e `biome.jsonc`, na raiz ou aninhados (ADR-121) |
| `portao` (comandos) | mudança em `package.json > scripts` de `check:*`, `test*`, `gate*`, `lint*`, `typecheck*`, `build*` |
| `dependencia-sensivel` | mudança em `package.json`, ou de runtime (`dev` fora) no `package-lock.json`, de `next`, `drizzle-orm`, `drizzle-kit`, `pg`, `@aws-sdk/client-s3`, `googleapis`, `sharp` ou de pacote com `argon`, `bcrypt`, `jose`, `jsonwebtoken`, `crypto`, `oauth`, `passport`, `auth`, `helmet` no nome |

Quando mais de uma regra casa, vale a primeira da lista (a mais específica): `src/lib/auth/tenant-scope.ts`
é `escopo-de-empresa`, não `auth`.

### Exceções pelo conteúdo (ADR-121)

Dois caminhos sensíveis descem para **classe 1** quando o conteúdo no merge-base e no head prova uma mudança
estreita (`scripts/release/conteudo-sensivel-lib.ts`). Qualquer outra mudança no arquivo, ou par de conteúdos
ausente, segue classe 3. No CI os dois lados são objetos git. Rodado à mão sem `--head`, o head é o arquivo na
pasta de trabalho, ainda sem commit; use `npm run check:risco -- --base <sha> --head HEAD` para julgar o commit
como o CI julga.

| Regra | Arquivo | Só desce quando |
| --- | --- | --- |
| `cifra-lista-acrescida` | `reencrypt-clinical-data.ts` | só há linhas novas no import de `./schema` e em `CIPHERED_TABLES`, nas formas fixas, cada item segue `{ name, table, key, columns }` sem chave repetida nem diretiva nova, e cada tabela citada é um `pgTable` do `schema.ts`, lido pela árvore do TypeScript, com nome igual ao `name` e fora de identidade, auth ou auditoria; cada coluna nova é `text` livre, sem chave, vínculo, índice cego, contato ou nome, com a propriedade de `columns` igual ao nome da coluna, e a `key` nova é coluna com `.primaryKey()`; cada coluna nova já é lida com `decrypt*` num arquivo de `src/infrastructure/persistence/`, dentro de uma função ou método que cita só essa tabela do schema e não apelida outra coluna com o mesmo nome |
| `lint-endurecido` | `biome.json` | só saem caminhos literais (sem curinga nem `!`) do `includes` de overrides de relaxamento (`warn`/`off`), sobrando ao menos um, e o arquivo retirado cai numa regra `error` igual ou mais estrita (mesmas opções, limites numéricos iguais ou menores, demais opções iguais); conteúdo igual ou só comentário mudado segue classe 3 |

### Migração

`check:risco` roda `check:migracao --json` quando o diff toca `drizzle/` e lê o `check-migracao/v1`
([`migracoes-aditivas.md`](migracoes-aditivas.md)):

| `check-migracao/v1` | Classe |
| --- | --- |
| `nenhuma` (tocou `drizzle/` sem migração nova) | 1 |
| `aditiva` e `ok: true` | 2 |
| `nao_aditiva` | 3 |
| `ok: false` (erro estrutural) | 3 |
| ausente, schema diferente ou JSON ilegível | 3 (falha fechada) |

### Formato `classificar-risco/v1`

```json
{
  "schema": "classificar-risco/v1",
  "classe": 3,
  "aprovacaoHumana": true,
  "revisaoNaRelease": true,
  "motivos": [{ "classe": 3, "regra": "escopo-de-empresa", "arquivo": "src/lib/auth/tenant-scope.ts", "detalhe": "..." }]
}
```

`revisaoNaRelease` só aparece, como `true`, na classe 3 só de produto (ADR-122).

### O que o script não decide

- **Ligar uma flag para clínica real** (portão humano da proposta, seção 5): acontece fora do diff (painel ou
  variável de ambiente), então o classificador não vê. Feature flags estão explicitamente adiadas
  ([ADR-124](../adr/124-eliminacao-do-ambiente-de-staging.md)); quando surgir a primeira feature grande e isolável
  que peça rollout gradual, entram com `flags.registry.ts` (dono, validade e auditoria).
- **Mudança só em `package-lock.json`** é classe 2; vira 3 se alterar dependência sensível de runtime
  (direta ou transitiva). Decisão do coordenador, 2026-11-08.
- **"Só comentários"** não é detectável por caminho; um `.ts` com só comentário é classe 1.

### De onde o classificador roda

No evento `pull_request`, o `check:risco` e o `check:migracao` que o portão executa são os do commit
da **base** da PR (`pull_request.base.sha`), nunca os do head. O head entra só como objeto git
(`--head <sha>`): o diff usa `-z` (`core.quotePath=false`, `--no-ext-diff`, `--no-textconv`) e o
conteúdo (`package.json`, lock, SQL, journal) sai de `git cat-file` e `git ls-tree -z`. Não há
checkout do head, nem `npm ci` dele, nem execução de script da PR. O `npm ci --ignore-scripts` é o
da base. O subprocesso do lint usa `node_modules/.bin/tsx` com `npm_config_offline=true`.

O YAML de `.github/workflows/portao-risco.yml` que o GitHub dispara nesse evento é o do **merge**.
Uma PR que edita esse arquivo pode desligar o checkout da base. Isso só se fecha com ruleset (por
exemplo, "require workflows to pass" apontando para o arquivo numa ref protegida). Essa decisão é do
Kalléo e esta PR não a aplica.

A mitigação que já existe: editar o workflow é classe 3 e exige o clique do dono no Environment
`aprovacao-classe-3`.

Sem segredo. `permissions: contents: read`. `persist-credentials: false`. O SHA do head é conferido
como 40 hex. Se o objeto não está no clone, o fetch é `refs/pull/<número>/head` e o `cat-file`
seguinte falha fechado (também se o repositório for privado e o checkout não tiver credencial).

## 2. Veredito do the-judge (`npm run check:veredito`)

O the-judge é LLM e **não é determinístico**: fica acima do piso mecânico, nunca no lugar dele. O que é
determinístico é o contrato do veredito.

```bash
npm run check:veredito -- --autor <id> --arquivo veredito.json            # JSON puro ou texto de comentário
npm run check:veredito -- --autor <id> --comentarios comentarios.json     # lista de textos; vale o último com veredito
npm run check:veredito -- --autor <id> --sha <sha>                        # padrão: HEAD
```

O veredito vai num comentário da PR, no bloco abaixo (ou como JSON puro num arquivo):

````text
```json the-judge
{
  "schema": "the-judge/v1",
  "sha": "<40 hex do head da PR>",
  "autor": "<quem escreveu a PR>",
  "revisor": "<quem revisou, outra identidade>",
  "achados": [
    { "severidade": "bloqueante", "titulo": "...", "arquivo": "src/x.ts", "linha": 12, "detalhe": "..." }
  ],
  "resumo": "opcional"
}
```
````

Severidades: `bloqueante`, `importante`, `sugestao`. O check sai com `1` se:

1. não há veredito, ou o JSON está quebrado ou fora do schema (falha fechada);
2. o `sha` não é o do head da PR (push novo pede veredito novo);
3. o `revisor` é o `autor` (**o autor não aprova a si mesmo**) ou o `autor` declarado não é o da PR;
4. há ao menos um achado `bloqueante`.

No `pull_request`, `--sha` deve ser `github.event.pull_request.head.sha`: o `HEAD` do checkout é o commit de merge, e o veredito
vale para o head da PR.

`autor` e `revisor` são identificadores opacos, só comparados entre si. Como todas as PRs de agentes saem com o
mesmo login do GitHub, o workflow deve passar um identificador que distinga as sessões (por exemplo o id da thread do
bloco de atribuição do corpo da PR). **No CI o veredito não vem de comentário**: o job `Veredito do the-judge`
(`.github/workflows/veredito-judge.yml`) confere a review `the-judge/v1` (COMMENT, veredito `APPROVE` na primeira linha) que a thread revisora
publica no head SHA, sem chamar modelo; comentário, `autor` e `revisor` declarados por sessão não valem
([ADR-101](../adr/101-veredito-do-the-judge-por-status-da-revisora.md), que substitui a chamada à API do
[ADR-100](../adr/100-veredito-do-the-judge-montado-no-actions.md)). O uso manual acima segue valendo para
investigação, nunca como portão.

## 3. Como a classe 3 exige o dono (mecanismo proposto)

> Desenho original (#757). O workflow em vigor é `.github/workflows/portao-risco.yml`: o job de aprovação também é
> pulado quando a aprovação é reaproveitada pelo conteúdo ([ADR-117](../adr/117-aprovacao-de-classe-3-pelo-conteudo.md)).

Todas as PRs dos agentes saem com o login do dono, então **CODEOWNERS não garante nada sozinho**: o GitHub não
deixa o autor aprovar a própria PR, e um agente poderia mexer em qualquer arquivo. O sinal que o agente não
consegue forjar é a **aprovação de um Environment protegido com o dono como revisor**, o mesmo mecanismo do
ADR-095 para o deploy. Proposta (o workflow é da #757; aqui só o desenho):

```yaml
jobs:
  risco:
    outputs: { classe: ${{ steps.r.outputs.classe }}, humana: ${{ steps.r.outputs.aprovacao_humana }} }
    steps:
      - id: r
        run: npm run check:risco -- --saida-github >> "$GITHUB_OUTPUT"
  aprovacao-classe-3:
    needs: risco
    if: needs.risco.outputs.humana == 'true'
    environment: aprovacao-classe-3   # Environment com o dono como Required reviewer
    runs-on: ubuntu-latest
    steps: [{ run: 'echo "dono aprovou a classe 3 para ${{ github.sha }}"' }]
  portao-risco:                        # único check exigido no ruleset da main
    needs: [risco, aprovacao-classe-3]
    if: always()
    runs-on: ubuntu-latest
    steps:
      - run: test "${{ needs.risco.result }}" = success && test "${{ needs.aprovacao-classe-3.result }}" != failure && test "${{ needs.aprovacao-classe-3.result }}" != cancelled
```

- O job `aprovacao-classe-3` só roda na classe 3 e **fica parado até o dono aprovar** no Environment; o agente não
  tem como clicar, e o aprovador não pode ser quem disparou se "Prevent self-review" estiver ligado.
- A aprovação vale pelo **conteúdo de classe 3**, não pela execução ([ADR-117](../adr/117-aprovacao-de-classe-3-pelo-conteudo.md)):
  push que não muda os arquivos que explicam a classe 3 (motivos + `git patch-id`) reaproveita a aprovação já dada
  nesta PR; conteúdo sensível novo pede clique novo. O ruleset da `main` exige o check `portao-risco`.
- O workflow que define isso e o próprio Environment ficam em caminhos de classe 3 (`.github/workflows/`), então
  mudá-los também exige o dono. Isto fecha o ciclo "quem escreve o portão não o abre sozinho".
- Passo do dono no painel: criar o Environment `aprovacao-classe-3` com ele como revisor. O repositório é público
  desde 2026-11-07, então o recurso existe no plano atual.

## 4. CODEOWNERS (só documentação)

`.github/CODEOWNERS` registra quem é dono de `scripts/gate/`, `scripts/gate-cloud*`, `scripts/release/`,
`.github/workflows/`, `.husky/`, `.claude/hooks/`, `.claude/settings.json` e do próprio arquivo. Serve de mapa para
humanos e para revisão por pessoa; **não é o mecanismo de segurança** (seção 3).

## 5. Decidido, ainda não implementado: classe 3A e 3B (ADR-105)

O [ADR-105](../adr/105-classe-3-dividida-em-3a-automatica-e-3b-humana.md) (issue #818) divide a classe 3 em **3A**
(automática: config de lint/teste/gate e workflows de CI que não enfraquecem o portão) e **3B** (humana: deploy,
produção, auth, cifra e PII, migração não aditiva, o próprio classificador e a regra 8). A 3A troca o clique por
controles de máquina (gate rodando da base, não regressão de limiar, canário em job isolado, `compat-migracao`,
análise estrutural do YAML por lista branca) mais duas reviews do the-judge em sessões limpas, que são processo fraco e
declarado, e por auditoria por release. Na primeira fase a 3A é estreita (`biome.json` e acréscimos puros a workflow);
scripts de gate e `package.json > scripts` seguem 3B. O ADR foi **aceito** em 2026-11-14; a implementação é a #819. A 3B de produto passa a ter um clique por
release, no PR `release → main`; a 3B que mexe no portão mantém o clique por PR.

**Nada disso vale hoje.** Esta página, as seções 1 a 4 e o `check:risco` seguem como estão até a issue
[#819](https://github.com/KalleoPinheiro/estomasystech/issues/819) (v0.8.0) entrar e o Kalléo ligar a chave
`CLASSE_3A_AUTOMATICA`. Quem implementar atualiza esta página no mesmo PR.
