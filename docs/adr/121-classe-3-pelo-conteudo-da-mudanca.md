---
title: "ADR 121 — Lista de recifragem acrescida e lint endurecido deixam de ser classe 3"
status: living
audience: [dev, agent, po]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-16
related:
  - docs/adr/097-fluxo-enxuto-ate-a-producao-com-portoes-deterministicos.md
  - docs/adr/109-fluxo-de-entrega-simplificado.md
  - docs/adr/117-aprovacao-de-classe-3-pelo-conteudo.md
  - docs/engineering/classe-de-risco.md
---

# ADR 121 — Lista de recifragem acrescida e lint endurecido deixam de ser classe 3

- **Data:** 2026-12-16
- **Status:** proposto (entra em vigor com o merge do PR, que é decisão do dono). Pedido do dono (Kalléo,
  2026-12-16): sair do gargalo das aprovações de classe 3 sem perder qualidade nem segurança; escolheu "corrigir
  o classificador agora e levar a revisão de classe 3 para o disparo da release". Este ADR é a primeira parte.
- **Domínios afetados:** nenhum domínio do produto; esteira de entrega (classificador de risco).

## Contexto

De 15 nov a 16 dez, 43 de 154 PRs pararam no clique de classe 3 (mediana de 39 min de espera, p75 perto de
2 h). 12 delas pararam só por dois motivos que não aumentam o risco:

1. **Lista de recifragem acrescida** (PRs 982, 1011, 1078, 1081, 1107, 1110, 1119). Cada tabela clínica nova
   entra em `CIPHERED_TABLES` de `reencrypt-clinical-data.ts`, que casa com a regra `cifra`. O diff só acrescenta
   o import e a entrada; a lógica da recifragem não muda.
2. **Lint endurecido** (PRs 1101, 1103, 1105, 1115, 1116). Refatorações de complexidade tiram arquivos do override
   que rebaixa `noExcessiveCognitiveComplexity` para `warn`. O arquivo volta para a regra padrão, mais estrita.
   `biome.json` casa com a regra `portao`.

## Decisão

O caminho continua sensível. O classificador lê o conteúdo do arquivo no merge-base (o mesmo ponto do diff) e no
head, e desce o arquivo para **classe 1** só quando prova uma destas formas exatas. Fora delas, classe 3, como
hoje. No CI o head vem de `--head` e os dois lados são objetos git. Rodado à mão sem `--head`, o lado do head é o
arquivo na pasta de trabalho, ainda sem commit; para julgar o commit como o CI julga, passe `--head HEAD`.

| Regra | Arquivo | Condição (todas) |
| --- | --- | --- |
| `cifra-lista-acrescida` | `src/infrastructure/persistence/drizzle/reencrypt-clinical-data.ts` | Fora do bloco `import { … } from './schema';` e da lista `CIPHERED_TABLES`, o texto é idêntico. Dentro deles, nenhuma linha da base muda ou sai (só inserção). Linha nova no import é um nome por linha, sem `as`. Linha nova na lista é uma das formas fixas (`{`, `},`, `name: 'snake_case',`, `table: ident,`, `key: tabela.coluna,`, `chave: tabela.coluna,`, `columns: { … }` só de pares assim, comentário `//`), sem caractere de controle nem separador de linha invisível (`\r`, U+2028, U+2029). O head, lido pela árvore do TypeScript (sem executar), parseia sem erro e cada item de `CIPHERED_TABLES` é `{ name: 'literal', table: T, key: T.c, columns: { c: T.c, … } }`, com o nome de cada propriedade de `columns` igual ao da coluna citada, sem chave repetida, espalhamento ou coluna de outra tabela. A `key` de item novo é coluna declarada com `.primaryKey()`. Cada coluna nova é lida decifrada no código do HEAD: algum `.ts` de `src/infrastructure/persistence/` (fora a recifragem, o schema e testes) chama `algo.decrypt*(x.<coluna>)` dentro de uma função ou método que cita a tabela (direto ou por um `type`/`interface` do topo que só a cita), não cita outra tabela do schema e não apelida outra coluna com esse nome, lido pela árvore do TypeScript; sem isso (coluna em texto puro, como o hash do PDF da receita assinada) segue classe 3. O arquivo não ganha comentário-diretiva (`@ts-`, `biome-ignore`, `eslint`, `///`). Cada tabela citada pelas linhas novas é declarada no `schema.ts` do head, também lido pela árvore, uma única vez como `export const t = pgTable('nome', …)`: chamada nua ao `pgTable` importado de `drizzle-orm/pg-core` sem apelido nem redeclaração, nome literal igual ao `name` do item, e todo outro uso de `t` no schema só lê (`t.coluna`, `typeof t`). Nem as linhas novas nem o nome SQL citam identidade, auth, token, MFA, sessão, auditoria, consentimento ou infraestrutura (`user`, `account`, `auth`, `token`, `mfa`, `session`, `password`, `secret`, `audit`, `consent`, `ratelimit`, `jobrun`, `release`, `clinics`). |
| `lint-endurecido` | `biome.json` | Base e head são JSONC legível, com o mesmo número de overrides. A única diferença é a retirada de caminhos **literais** (sem `!` nem curinga; colchete só escapado, como `\\[id\\]`) do `includes` de overrides **de relaxamento** (só `includes` e `linter.rules`, nenhuma regra em `error` nem `enabled: true`), na mesma ordem, sobrando ao menos uma positiva. Para cada regra do override, a regra no `linter.rules` de cima está em `error` com limites numéricos iguais ou menores e as demais opções iguais, e nenhum override anterior que mexe na mesma regra pode casar com um arquivo retirado (glob lido por cima: padrão que o classificador não entende conta como casando). |

A classe da PR continua sendo a maior entre os arquivos: a mesma PR com outro caminho sensível segue classe 3.
`stryker.config.json`, configs do Vitest e do Playwright e os outros arquivos de cifra ficam como estão.

## Por que é seguro

- **Falha fechada.** Sem o par de conteúdos (merge-base ausente, arquivo novo, apagado ou ilegível), forma fora da
  lista ou mudança em qualquer linha já existente: classe 3. Os testes de propriedade apagam e mudam linhas
  aleatórias do arquivo real e conferem que nenhuma desce de classe.
- **O classificador continua rodando da base** (ADR-097): a PR não troca as regras que a julgam. Esta própria PR
  é classe 3 pelas regras de hoje.
- **Recifragem.** A entrada nova só passa a valer quando alguém roda `npm run data:reencrypt` (manual). O
  TypeScript recusa propriedade repetida, coluna que não existe e tabela não importada; os testes de integração de
  cada tabela nova conferem a recifragem dela. A lista de nomes proibidos bloqueia o erro grave (cifrar coluna de
  login, token ou trilha de auditoria).
- **Lint.** Tirar arquivo de uma exceção só deixa a regra padrão valer para ele. Pôr arquivo, tirar negação ou
  mexer em nível continua classe 3, e o `check:testes` segue julgando o `biome.json` como antes.

## Revisão adversarial

Três rodadas de revisão independente, cada achado com reprodução executada. A primeira achou três brechas na primeira versão. As três estão
fechadas e cada uma virou teste:

1. Apelido no `schema.ts` (`export { userAccounts as staffDirectory }`, arquivo de classe 1) escapava da lista de
   nomes proibidos e levaria a recifragem a cifrar a coluna de login. Agora a tabela tem de ser um `pgTable` com
   nome SQL literal, e o nome SQL também passa pela lista.
2. `\r`, U+2028 ou U+2029 dentro de um comentário `//` terminam a linha para o TypeScript e escondiam código.
   Agora linha nova com caractere de controle ou separador invisível não desce de classe.
3. Override `warn` por cima de um `off` anterior: tirar o arquivo do `warn` o levava ao `off`. Agora conta o
   override anterior e a regra de cima.

A segunda rodada achou mais três, também com reprodução executada, e todas viraram teste:

4. O schema era lido como texto: `export const staffDirectory = pgTable('staff_directory', {}) && userAccounts;`, ou
   uma declaração dentro de `/* … */` seguida de `export const staffDirectory = userAccounts;`, passavam com
   `tsc` e lint verdes. Agora o schema é lido pela árvore do TypeScript, e atribuição, `Object.assign` ou
   `delete` sobre a tabela no schema também barram.
5. Um comentário `// biome-ignore …` ou `// @ts-expect-error` deixava inserir uma segunda chave `columns:` num item
   existente, o que apagaria `patients.cpf` da recifragem. Agora a lista também é lida pela árvore: sem chave
   repetida, sem item quebrado no meio e sem diretiva nova.
6. Um glob tirado do `includes` (`src/legacy/**`) era comparado como se fosse caminho. Agora só sai caminho literal.

A terceira e última rodada achou mais quatro, com reprodução executada, e todas viraram teste:

7. Coluna errada numa tabela permitida (`patients.cpfHash`, `patients.clinicId`, `guardians.phone`): só o nome
   da tabela era conferido. Agora cada coluna nova tem de ser `text('nome')` com no máximo `.notNull()` e
   `.default()`, sem nome de chave, vínculo, índice cego, contato ou nome de pessoa, fora de índice e sem
   referência de outra tabela.
8. `Object.assign(guardians.id.table, …)` no schema trocava a tabela vista pelo job. Agora o schema só pode citar
   a tabela como `() => tabela.coluna` ou `[tabela.coluna]` numa opção, além de posição de tipo.
9. Config do Biome aninhada (`src/x/biome.jsonc` com `"root": false`) afrouxava o lint em classe 1. Agora qualquer
   `biome.json`/`biome.jsonc`, em qualquer pasta, é caminho do portão (classe 3).
10. O leitor de JSONC tirava `,` antes de `]`/`}` também dentro de string. Agora string com isso não desce de classe.

A revisão automática do PR 1126 achou mais cinco, todos reproduzidos e convertidos em teste:

11. Termos de contato em português (`celular`, `contato`, `whatsapp`) não estavam na lista de nomes de coluna
    barrados. Agora estão.
12. `key:` podia apontar para uma coluna que aceita nulo (por exemplo `signedPdf`), e o cursor da recifragem
    pularia linhas. Agora a chave nova tem de ser uma coluna com `.primaryKey()` na declaração da tabela.
13. `columns` aceitava `signerCertSerial: tabela.signerCertSubject`: o nome lido não era a coluna recifrada.
    Agora o nome da propriedade tem de ser o nome da coluna citada.
14. Uma opção não numérica maior na raiz (como uma lista `allow` do `noConsole`) afrouxava o arquivo retirado.
    Agora opção não numérica tem de ser igual na raiz e no override.
15. Um JSONC quebrado (`{ /*`) fazia o leitor lançar erro em vez de responder classe 3. Agora responde classe 3.

Segunda revisão automática do mesmo PR:

16. Opção escrita só na raiz ou só no override cai no padrão do Biome do outro lado, que não conhecemos. Agora as
    chaves de opção têm de ser as mesmas nos dois lados.
17. Um `biome.json` em que só um comentário mudou passava como endurecido. Agora é preciso tirar ao menos um arquivo.
18. O leitor de JSONC colava `1/* nota */0` em `10`. Agora cada comentário vira espaço antes da leitura, como no Biome.
19. Mudança só de modo do arquivo (`chmod`) deixa o conteúdo igual e caía em classe 1. Agora conteúdo igual segue
    classe 3, e a lista de recifragem precisa ganhar ao menos uma linha.
20. Uma coluna nova da lista só precisava ser `text`/`bytea` com nome permitido, sem prova de que já é guardada
    cifrada. Uma coluna em texto puro (como `signedPdfSha256`) passaria sem clique e o job a cifraria, quebrando a
    leitura que espera texto puro. O dono escolheu exigir prova no código (17 dez 2026): algum `.ts` de
    `src/infrastructure/persistence/` no HEAD (fora a recifragem, o schema e testes) cita a tabela e chama
    `algo.decrypt*(x.<coluna>)`, lido pela árvore do TypeScript. Nos 7 PRs de recifragem de 15 nov a 16 dez, 6 têm
    essa prova; o PR 1081 (`carePlans.goals`, lido por um método intermediário) volta a pedir o clique.
21. A prova do item 20 aceitava a tabela citada em qualquer ponto do arquivo e um `decrypt*` de mesmo nome de
    coluna lido para outra tabela. No código real, 160 pares `tabela.coluna` inexistentes passariam (por exemplo,
    `appointments.subject`, por causa do apelido `subject` da retenção). Agora a função ou o método do `decrypt*`
    cita a tabela (direto ou por um `type`/`interface` do topo que só a cita), não cita outra tabela do schema e não
    dá à coluna o nome de outra (`coluna: T.outra` na projeção). No código real, sobram 0 pares; os 6 PRs do item 20
    seguem com a prova.

## Risco aceito

O `schema.ts` é classe 1 hoje, antes e depois desta decisão, e é código que a recifragem executa. Uma mudança
no schema feita para enganar o job em tempo de execução (por exemplo, trocar o nome da tabela de uma entrada que
**já** está na lista) passa sem clique mesmo sem tocar a recifragem. Esta exceção não amplia isso: as formas que
a revisão achou (cadeia `tabela.coluna.table`, `Object.assign`, atribuição) também barram a descida. Tornar o
`schema.ts` sensível levaria toda migração aditiva para classe 3, o que é decisão do dono, fora deste ADR.

A prova dos itens 20 e 21 é lida do próprio HEAD do PR, e a regra é sintática. Uma revisão adversarial mostrou
que um leitor que só parece prova, vindo no mesmo PR, ainda passa: um método auxiliar de outra unidade, um import
renomeado, um `alias()` do drizzle, um `type` aninhado ou importado de outro arquivo. Hoje não há falso positivo
no código real. Exigir a prova só do código da base fecharia isso, mas nenhum dos 7 PRs de recifragem do período
desceria de classe, porque o leitor sempre chega no mesmo PR. O dono escolheu manter a prova lida do PR
(17 dez 2026) e aceitar esse resto, porque o job de recifragem é manual, roda só depois do backup, e o dado
cifrado por engano continua decifrável com a chave.

A segunda parte do pedido mitiga o resto: o resumo de classe 3 no disparo da release passa a listar também as
entradas `cifra-lista-acrescida` do período.

## Opções consideradas

| Opção | A favor | Contra |
| --- | --- | --- |
| A — Exceção por conteúdo, estreita (esta) | Tira 12 de 43 cliques sem tocar workflow, ruleset nem Environment | Regras novas no classificador para manter |
| B — Tirar `reencrypt-clinical-data.ts` e `biome.json` da lista sensível | Mais simples | Qualquer mudança na lógica da recifragem ou afrouxamento do lint passaria sem clique |
| C — Mover a lista `CIPHERED_TABLES` para outro arquivo | Caminho não sensível | Lista que decide o que é cifrado deixaria de ser revisada; mesma perda da B |

## Consequências

- Feature clínica que só acrescenta tabela à recifragem e refatoração que só endurece o lint entram sem clique.
- O relatório `classificar-risco/v1` ganha os motivos `cifra-lista-acrescida` e `lint-endurecido` (classe 1).
- A segunda parte (revisão de classe 3 no disparo da release) é outro PR, com outro ADR.
