<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Usar o sistema atendendo sozinha e ver o menu completo voltar quando a equipe cresce  
**Commit:** `1276df611cd3` na `feature/project-thread-sc6ill`, em 01/01/2027, 21:56:17  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 11 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 3 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 315 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 2 s | [log](testes/integridade-dos-testes-regra-8.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-hoje-com-primeiros-passos.png" width="180" alt="prints/360-01-hoje-com-primeiros-passos.png"> <img src="prints/360-02-um-passo-pronto.png" width="180" alt="prints/360-02-um-passo-pronto.png"> <img src="prints/360-03-menu-de-quem-atende-sozinha.png" width="180" alt="prints/360-03-menu-de-quem-atende-sozinha.png"> <img src="prints/360-04-recebimentos.png" width="180" alt="prints/360-04-recebimentos.png"> <img src="prints/360-05-configuracoes.png" width="180" alt="prints/360-05-configuracoes.png"> <img src="prints/360-06-equipe-cresceu.png" width="180" alt="prints/360-06-equipe-cresceu.png"> <img src="prints/360-07-menu-da-equipe.png" width="180" alt="prints/360-07-menu-da-equipe.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-hoje-com-primeiros-passos.png" width="420" alt="prints/1280-01-hoje-com-primeiros-passos.png"> <img src="prints/1280-02-um-passo-pronto.png" width="420" alt="prints/1280-02-um-passo-pronto.png"> <img src="prints/1280-03-menu-de-quem-atende-sozinha.png" width="420" alt="prints/1280-03-menu-de-quem-atende-sozinha.png"> <img src="prints/1280-04-recebimentos.png" width="420" alt="prints/1280-04-recebimentos.png"> <img src="prints/1280-05-configuracoes.png" width="420" alt="prints/1280-05-configuracoes.png"> <img src="prints/1280-06-equipe-cresceu.png" width="420" alt="prints/1280-06-equipe-cresceu.png"> <img src="prints/1280-07-menu-da-equipe.png" width="420" alt="prints/1280-07-menu-da-equipe.png">

<!-- verify:fim -->