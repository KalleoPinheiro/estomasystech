<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Trazer de volta os primeiros passos, ver a pendência chegar e o repasse de quem saiu  
**Commit:** `0aec72b8389d` na `feature/project-thread-htthd8`, em 01/01/2027, 22:50:28  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 10 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 2 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 62 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 1 s | [log](testes/integridade-dos-testes-regra-8.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-primeiros-passos-ocultos.png" width="180" alt="prints/360-01-primeiros-passos-ocultos.png"> <img src="prints/360-02-caminho-de-volta-em-configuracoes.png" width="180" alt="prints/360-02-caminho-de-volta-em-configuracoes.png"> <img src="prints/360-03-primeiros-passos-de-volta.png" width="180" alt="prints/360-03-primeiros-passos-de-volta.png"> <img src="prints/360-04-pedido-sobe-sem-recarregar.png" width="180" alt="prints/360-04-pedido-sobe-sem-recarregar.png"> <img src="prints/360-05-repasse-de-quem-saiu.png" width="180" alt="prints/360-05-repasse-de-quem-saiu.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-primeiros-passos-ocultos.png" width="420" alt="prints/1280-01-primeiros-passos-ocultos.png"> <img src="prints/1280-02-caminho-de-volta-em-configuracoes.png" width="420" alt="prints/1280-02-caminho-de-volta-em-configuracoes.png"> <img src="prints/1280-03-primeiros-passos-de-volta.png" width="420" alt="prints/1280-03-primeiros-passos-de-volta.png"> <img src="prints/1280-04-foco-no-link-de-mais.png" width="420" alt="prints/1280-04-foco-no-link-de-mais.png"> <img src="prints/1280-05-pedido-sobe-sem-recarregar.png" width="420" alt="prints/1280-05-pedido-sobe-sem-recarregar.png"> <img src="prints/1280-06-repasse-de-quem-saiu.png" width="420" alt="prints/1280-06-repasse-de-quem-saiu.png">

<!-- verify:fim -->