<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Ver nome, horário, menu e foco sem corte em tela estreita  
**Commit:** `39dc40260e4a` na `feature/project-thread-jvrw9h`, em 29/12/2026, 15:27:36  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 12 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 3 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 24 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 2 s | [log](testes/integridade-dos-testes-regra-8.log) |
| ✅ | E2E | `npx playwright test -c playwright.prod.config.ts acessibilidade-equipe.spec.ts acessibilidade-portal-plataforma.spec.ts acessibilidade.spec.ts agenda-bloco-curto-legivel.spec.ts agenda-busca-falha.spec.ts agenda-celular-chips-e-visao.spec.ts agenda-filtro-status.spec.ts agenda-leitura-falha.spec.ts agenda-mes-dia-abre-no-dia-escolhido.spec.ts agenda-remarcar-ate-24h.spec.ts agenda-semana-carregando.spec.ts agenda.spec.ts alvos-de-toque-tablet.spec.ts comparar-fotos-da-condicao.spec.ts condicoes-acoes-celular.spec.ts foco-na-rolagem-e-dia-cheio.spec.ts layout-mobile-first.spec.ts mobile-prontuario-portal.spec.ts modal-csp-apos-login.spec.ts modal-csp.spec.ts modal-dismissao.spec.ts modal-titulo-fechar.spec.ts sair-sessao-expirada-foco-2fa.spec.ts server-first-agenda.spec.ts shell-mobile.spec.ts telas-estreitas-sem-corte.spec.ts` | 322 s | [log](testes/e2e.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-hoje.png" width="180" alt="prints/360-01-hoje.png"> <img src="prints/360-02-menu-aberto.png" width="180" alt="prints/360-02-menu-aberto.png"> <img src="prints/360-03-agenda-mes-768.png" width="180" alt="prints/360-03-agenda-mes-768.png"> <img src="prints/360-04-avaliacao-anel-de-foco.png" width="180" alt="prints/360-04-avaliacao-anel-de-foco.png"> <img src="prints/360-05-avaliacao-foco-depois-de-rolar.png" width="180" alt="prints/360-05-avaliacao-foco-depois-de-rolar.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-hoje.png" width="420" alt="prints/1280-01-hoje.png"> <img src="prints/1280-02-agenda-mes-1280.png" width="420" alt="prints/1280-02-agenda-mes-1280.png"> <img src="prints/1280-03-avaliacao-anel-de-foco.png" width="420" alt="prints/1280-03-avaliacao-anel-de-foco.png"> <img src="prints/1280-04-avaliacao-foco-depois-de-rolar.png" width="420" alt="prints/1280-04-avaliacao-foco-depois-de-rolar.png">

<!-- verify:fim -->