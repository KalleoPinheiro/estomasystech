---
name: verify
description: Proves a delivery is done before Claude says so, by running the affected flow in the real app with synthetic data and returning evidence the owner can check without running anything - full-page prints at 360 and 1280 px, a video (mp4 + gif) of the flow per width, and the output of typecheck, lint, the tests of what changed and the test-integrity gate (rule 8). Publishes the evidence on the `evidencias` branch and writes it into the PR body. Use before declaring any UI or flow change ready, when asked to "prove it works", "mostre que terminou", "verify", "rode o verify", or when the PR needs screenshots or a video. Do NOT use to change tests, to test against production or staging data, or as a substitute for the CI.
---

# verify

Prova que a entrega terminou. Nenhuma entrega de interface ou de fluxo é declarada pronta sem
a evidência desta skill no PR. O dono confere olhando o PR, sem rodar nada.

O que a skill entrega, numa pasta `verify-evidencia/<branch>-<fluxo>/` (ignorada pelo git):

- `prints/`: print da página inteira em cada momento do fluxo, em **360 px** e em **1280 px**.
- `video/`: o fluxo gravado em cada largura, em `.mp4` e em `.gif` (o gif aparece no PR).
- `testes/`: o log de cada verificação e o log do servidor.
- `resultado.json` e `RESUMO.md` (com prints e gifs por caminho relativo): veredito, tempos, achados (erro de console, API 4xx/5xx,
  página que transborda a largura) e a tabela de testes.

O veredito é **APROVADO** só se todos os testes passam, o fluxo roda até o fim, não há achado
e nenhuma tela transborda. O comando sai com código 0 só nesse caso.

## Regras

1. **Só dados sintéticos.** O app sobe com PGlite em memória e a semente do E2E
   (`e2e/global-setup.ts`). Nunca aponte para o banco de produção nem de staging, nunca use
   dado real de paciente, nunca copie dado de um print real. O repositório é **público**, e a
   branch `evidencias` também: tudo o que for publicado lá é visível para qualquer pessoa.
2. **Nunca altere um teste para fazê-lo passar** (regra 8 do `AGENTS.md`). Se um teste falha,
   o veredito é REPROVADO e a entrega não está pronta. Conserte o código, não o teste.
3. **Não declare pronto com veredito REPROVADO.** Relate o que falhou, com o log.
4. A skill não substitui o CI. O CI roda a suíte completa; a skill prova o fluxo afetado.

## Como usar

```bash
npm run build                      # uma vez; depois use --sem-build enquanto não mudar código
npm run verify -- --fluxo cadastro-de-paciente
```

Opções:

| Opção | Efeito |
| --- | --- |
| `--fluxo <nome>` | roda um fluxo registrado em `scripts/verify/fluxos/index.ts` |
| `--rotas /a,/b` | sem fluxo escrito: visita as rotas e tira um print de cada |
| `--e2e <spec,...>` | roda também esses specs do Playwright contra o build de produção |
| `--base <ref>` | base para os testes do que mudou (padrão `origin/main`) |
| `--sem-build` | pula o `npm run build` se já existe `.next/BUILD_ID` |
| `--sem-testes` | só grava o fluxo (útil enquanto escreve um fluxo novo) |
| `--saida <pasta>` | muda a pasta de evidência |
| `--publicar <PR>` | publica a evidência na branch `evidencias` e escreve o bloco no corpo do PR |

Depois de abrir o PR, rode de novo com `--publicar <número>`. O bloco de evidência fica entre
`<!-- verify:inicio -->` e `<!-- verify:fim -->` no corpo do PR e é trocado a cada execução,
então o PR sempre mostra a última evidência. O bloco leva o veredito, a tabela de testes, uma
linha por largura e o caminho do `RESUMO.md` publicado; não leva links nem HTML, porque o
caminho de escrita no GitHub das sessões na nuvem neutraliza os dois no corpo do PR. Os prints,
gifs, vídeos e logs ficam em `pr-<N>/<branch>-<fluxo>/` na branch `evidencias`, e o
`RESUMO.md` de lá mostra tudo ao ser aberto no GitHub. A branch `evidencias` é órfã: não tem
código, não dispara nenhum workflow e nunca vai para a `main`. Não tente contornar a
neutralização dos links (montar a URL em pedaços, codificar, etc.).

## Escrever um fluxo

Cada entrega que muda uma tela ou um fluxo prova esse fluxo. Se ele ainda não existe:

1. Crie `scripts/verify/fluxos/<nome>.ts` exportando `default` um `Fluxo`
   (`scripts/verify/fluxos/tipos.ts`): `titulo`, `passos({ page, seed, largura, print })` e,
   se precisar, `consoleEsperado` (regex de mensagens de console que o fluxo provoca de
   propósito).
2. Registre no mapa `FLUXOS` de `scripts/verify/fluxos/index.ts` com `import()` de caminho
   literal (o `AGENTS.md` só aceita `import()` literal ou mapa estático `as const`).
3. Chame `print('momento')` em cada estado que o dono precisa ver. Use os helpers de `e2e/support`
   (nomes sintéticos, `confirmIfPossibleDuplicate`) e os dados de `seed`.
4. Rode com `--sem-testes` até o fluxo passar nas duas larguras, depois rode completo.

O exemplo de referência é `cadastro-de-paciente`: lista, formulário preenchido, paciente na
lista e prontuário aberto.

## Ambiente na nuvem

O Playwright precisa de um Chromium. Onde `npx playwright install chromium` funciona, basta
isso. Onde o download do Playwright é bloqueado, aponte para um Chrome já instalado:

```bash
CHROME=/caminho/para/chrome npm run verify -- --fluxo cadastro-de-paciente
```

A gravação de vídeo usa o ffmpeg do Playwright. Se ele não foi baixado, aponte
`PLAYWRIGHT_BROWSERS_PATH` para uma pasta com `ffmpeg-<versão>/ffmpeg-linux` ligado ao ffmpeg
do sistema. A conversão para mp4 e gif usa o `ffmpeg` do sistema. Node 24 é obrigatório.

O app sobe em `localhost:3000`; se a porta estiver ocupada, a skill para com erro em vez de
gravar outro app. No CI, o `validacao-logada.yml` repete a validação logada em container efêmero
(360, 390, 768 e 1280 px) com os três papéis.

## Relato

Ao relatar a entrega, cite o veredito, o link do PR (onde está a evidência) e qualquer teste
que falhou com a cauda do log. Não diga "pronto" sem o veredito APROVADO.
