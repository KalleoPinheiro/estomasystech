---
title: "Lacunas do `@still-void/ui` — backlog para a lib"
status: living
audience: [dev, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-12-29
---

# Lacunas do `@still-void/ui` — backlog para a lib

- **Status:** Aberto — seções abertas: `touch-target-size` (só links do app), `combobox` (só relato)
- **Data:** 2026-08-26
- **Versão verificada:** `@still-void/ui@3.6.1`
- **Origem:** migração 2.0 → 3.1 do EstomaSysTech (`.specs/features/still-void-v3-migration/`); as
  6 lacunas levantadas ali foram fechadas pela migração 3.1 → 3.2
  (`.specs/features/still-void-v3.2-migration/`) — ver histórico no fim deste documento.

Componentes que o EstomaSysTech precisa e a `3.1.0` **não** exporta, mais os defeitos
encontrados no que ela exporta. Cada entrada é candidata a issue no repositório
[still-void](https://github.com/KalleoPinheiro/still-void).

## Como ler

Cada lacuna tem um `slug`. O mesmo `slug` aparece no código do EstomaSysTech como
comentário `sv-gap: <slug>`, na linha acima do workaround. `npm run check:sv`
mantém os dois lados em sincronia nos dois sentidos: marcação sem seção aqui, ou
seção aqui sem marcação no código, falham o gate. A exceção é uma seção anotada
com `<!-- sv-gap-doc-only -->`, para a lacuna que não tem workaround local — é
relato sobre a lib, não dívida no EstomaSysTech.

**Prova de ausência:** cada nome abaixo foi conferido contra a *export line* de
`dist/react/index.d.ts` e `dist/react/client/index.d.ts` da `3.1.0` — o artefato
publicado, não a documentação.

**Contagem de call sites** é de ocorrências no código, não de arquivos.

---

## Lacunas abertas

Conferida contra `dist/style.css` da `@still-void/ui@3.6.1`. O workaround mora em
[src/app/globals.css](../src/app/globals.css) e é provado por
[e2e/portal-responsivo.spec.ts](../e2e/portal-responsivo.spec.ts) e
[e2e/layout-mobile-first.spec.ts](../e2e/layout-mobile-first.spec.ts).

### `touch-target-size`

**Lacuna.** A `3.6.0` dá 44px de toque à marca (`.sv-logo`), aos links do rodapé e ao novo `.sv-link`
(`TextLink`), além do que a `3.5.1` já cobria. Os links do app são `next/link` sem classe da lib: "Ver
agenda", "Prontuário" e os links de documento medem a altura da linha (~20px). O link do menu da
equipe usa `.sv-header__link`, que só chega a 44px no menu suspenso do cabeçalho da lib: na gaveta do
`Sidebar` ele fica com 24px (DEV-249).

**Workaround local.** Em `(width < 64rem), (pointer: coarse)`, todo `a[href]` dentro de `main` (telas da
equipe), de `.portal-shell` e da navegação em `.sv-app-sidebar` ganha `min-height`/`min-width` de
`calc(var(--sv-space-10) + var(--sv-space-1))` (44px) e vira `inline-flex`. Desktop com mouse fica
como está. Provado por [e2e/alvos-de-toque-tablet.spec.ts](../e2e/alvos-de-toque-tablet.spec.ts) e
[e2e/telas-estreitas-sem-corte.spec.ts](../e2e/telas-estreitas-sem-corte.spec.ts).

**Por que fica na 3.6.1.** Só `.sv-link` recebe a regra, e ela também muda cor, sublinhado e altura no
desktop: trocar os links do app por `TextLink asChild` é mudança visual, decisão do dono.

**Correção sugerida na lib (minor).** Uma classe só com o tamanho de toque, sem cor nem sublinhado, ou a
regra em `a[href]` dentro de `.sv-app-shell`.

### `combobox`

<!-- sv-gap-doc-only -->

**Lacuna.** Até a `3.5.1` a lib não exportava combobox/autocomplete (campo de busca com lista de resultados
assíncrona e seleção). O `Select`/`NativeSelect` exigem a lista inteira carregada — o que quebrou a
seleção de paciente a partir do 101º (#197).

**Composição local (sem elemento cru).** `src/components/patient-picker.tsx` compõe `Input`
(`type="search"`) + lista de `Button` `ghost`; não precisa de marcação `sv-gap` no código.

**Situação na 3.6.1.** A `3.6.0` exporta `Combobox` com `onSearch` assíncrono, estados de
carregando/vazio e navegação por teclado. A lacuna da lib acabou; falta trocar a composição local do
seletor de paciente, que fica para uma task própria.

---

## Histórico — lacunas fechadas pela 3.6.0

App na `3.6.1` desde a DEV-222 (2026-12-29).

- **`sidebar-ssr-space`** — o `SidebarProvider` renderiza o menu como `<aside>` já no HTML do servidor e
  uma media query o esconde abaixo de 1024 px; o `SidebarSpace` local saiu. O `SidebarPanel` não pode
  levar um utilitário de `display` solto (`flex`): ele vence a media query da lib e o menu aparece no
  celular até hidratar (CLS 0,28 medido). Provado por
  [tests/app/staff-layout-ssr.test.tsx](../tests/app/staff-layout-ssr.test.tsx) e
  [e2e/server-first-mais.spec.ts](../e2e/server-first-mais.spec.ts) (CLS ≤ 0,1).
- **`field-font-16`** — `.sv-field` usa no mínimo 16px em `(width < 64rem), (pointer: coarse)`. O CSS da
  lib entra em `layer(components)`, então um utilitário `text-*` no campo vence essa regra (o remendo
  local, fora de camada, vencia o utilitário): campo com letra menor no desktop usa
  `sm:pointer-fine:text-xs` ou `md:pointer-fine:text-xs`. Provado por
  [e2e/shell-mobile.spec.ts](../e2e/shell-mobile.spec.ts).
- **`field-date-time-width`** — a lib leva `min-width: 0`, `max-width: 100%` e o ajuste de aparência no
  iOS. Provado por [e2e/campos-data-hora-celular.spec.ts](../e2e/campos-data-hora-celular.spec.ts) no
  Chromium; o iOS real não roda no CI.
- **`touch-target-size` (marca)** — `.sv-logo` chega a 44px pela lib; sobra só o link comum (acima).

## Histórico — lacunas fechadas pela 3.4.0

- **`layout-grid-min-content`** — `.sv-layout` passou a declarar `minmax(0, 1fr)`; o workaround
  `.portal-shell .sv-layout` saiu de `globals.css`.
- **`touch-target-size` (botões e campos)** — `.sv-btn` e `.sv-field` ganharam `min-height` de
  44px em tela estreita/toque; o workaround ficou só para links (acima).
- **Tabela no celular** (sem `sv-gap`, as telas usavam rolagem lateral) — `Table stack` +
  `TableCell label` empilham a linha em pares rótulo/valor abaixo de 40rem.

## Histórico — lacunas fechadas pela 3.2.0

A `3.2.0` (2026-08-26) fechou, num único release, as 6 lacunas abaixo — as 4
com workaround local marcado (`sv-gap: <slug>`) foram portadas para o artefato
equivalente da lib; as 2 `doc-only` (`progress`, `dialog-close-label`) fecham
por nota, sem call site próprio de código a migrar. Ver
[.specs/features/still-void-v3.2-migration/](../.specs/features/still-void-v3.2-migration/)
para spec, design, tasks e o veredito do Verifier independente.

#### pagination

A `3.2.0` passa a exportar `Pagination`/`PaginationContent`/`PaginationItem`/
`PaginationNext`. [src/components/load-more-button.tsx](../src/components/load-more-button.tsx)
foi migrado do `Button variant="outline"` avulso para
`Pagination > PaginationContent > PaginationItem > PaginationNext label="Carregar mais"` —
mesmo comportamento de cursor (`onClick`), agora com `<nav aria-label="pagination">`
semântico. Commit `3a61988`.

#### progress

A `3.2.0` continua sem exportar um `Progress` genérico (só `ReadingProgress`,
inalterado desde a `3.1.0`). A lacuna fecha porque a necessidade real —
visualizar os scores PUSH/DET e a escala de dor — já é servida pelo
`HealingChart` migrado (ver `data-chart` abaixo); nunca houve um segundo call
site próprio marcado `sv-gap: progress` no código para portar. Junto do
commit `03e5004`.

#### separator

A `3.2.0` passa a exportar `Separator`.
[src/app/login/page.tsx](../src/app/login/page.tsx) foi migrado dos dois
`<span className="h-px flex-1 bg-surface-2" />` para
`<Separator decorative={false} className="flex-1" />`, expondo
`role="separator"` — o texto "ou" continua como nó de texto solto ao lado.
Commit `faaa974`.

#### data-chart

A `3.2.0` passa a exportar primitivos de gráfico (`ChartContainer`,
`ChartAxis`, `ChartLine`).
[src/components/healing-chart.tsx](../src/components/healing-chart.tsx) foi
migrado: `ChartContainer` substitui o `<svg role="img">` manual, `ChartAxis`
substitui a `<line>` de base, e `ChartLine` substitui as 3 `<polyline>` de
série; círculos de dado e textos de série continuam manuais — a lib não expõe
marcador de ponto nem legenda livre. Commit `03e5004`.

#### icon-set-gaps

A `3.2.0` adiciona `camera`, `blocked` e `pending` a `IconName`.
[(staff)/page.tsx](../src/app/(staff)/page.tsx) e
[(staff)/materiais/page.tsx](../src/app/(staff)/materiais/page.tsx) foram
migrados dos glifos `📷`/`⛔`/`⏳` para
`<Icon name="camera"|"blocked"|"pending" />`, decorativos — o texto adjacente
já anuncia o significado. Commit `746939c`.

#### dialog-close-label

A `3.2.0` mantém `DialogContentProps.showCloseButton?: boolean` mas adiciona
`closeLabel?: string`, que controla o texto do `<span className="sv-sr-only">`
interno do botão nativo de fechar (antes hardcoded em inglês, `"Close dialog"`).
[src/components/modal.tsx](../src/components/modal.tsx) foi migrado:
`showCloseButton={false}` e o `DialogClose`/`Icon` manuais saem;
`DialogContent` ganha `closeLabel="Fechar"`. AD-015 foi superseded por AD-016
em `.specs/STATE.md`. Commit `252df2e`.

---

## Relacionado

- [.specs/features/still-void-v3.2-migration/](../.specs/features/still-void-v3.2-migration/) —
  spec, design e tasks da migração `3.1` → `3.2` que fechou as 6 lacunas
  restantes (histórico acima).
- [backlog-design-system.md](backlog-design-system.md) — backlog da adoção da 1.x;
  os itens 1, 2 e 3 são fechados pela migração para a `2.0.1`.
- [.specs/features/still-void-v3-migration/](../.specs/features/still-void-v3-migration/) —
  spec, design e tasks da migração `2.0` → `3.1` que fechou 14 das 19 lacunas
  anteriores e levantou `dialog-close-label` e `icon-set-gaps`.
- [.specs/features/still-void-v2-migration/](../.specs/features/still-void-v2-migration/) —
  spec, design e tasks da migração `1.x` → `2.0` que levantou as lacunas
  originais.
