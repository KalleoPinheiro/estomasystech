<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Ligar a conta da administradora ao cadastro profissional  
**Commit:** `9de3266d6126` na `feat/dev-254-vincular-cadastro-profissional`, em 31/12/2026, 13:22:58  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 10 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 1 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 150 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 0 s | [log](testes/integridade-dos-testes-regra-8.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-sem-vinculo.png" width="180" alt="prints/360-01-sem-vinculo.png"> <img src="prints/360-02-conta-ligada.png" width="180" alt="prints/360-02-conta-ligada.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-sem-vinculo.png" width="420" alt="prints/1280-01-sem-vinculo.png"> <img src="prints/1280-02-conta-ligada.png" width="420" alt="prints/1280-02-conta-ligada.png">

<!-- verify:fim -->