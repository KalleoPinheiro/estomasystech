<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Marcar consulta com a única profissional ativa já selecionada  
**Commit:** `d24258af91e2` na `feat/dev-256-unica-profissional`, em 31/12/2026, 12:28:57  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 10 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 1 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 18 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 0 s | [log](testes/integridade-dos-testes-regra-8.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-formulario-ja-com-a-profissional.png" width="180" alt="prints/360-01-formulario-ja-com-a-profissional.png"> <img src="prints/360-02-formulario-preenchido.png" width="180" alt="prints/360-02-formulario-preenchido.png"> <img src="prints/360-03-consulta-marcada.png" width="180" alt="prints/360-03-consulta-marcada.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-formulario-ja-com-a-profissional.png" width="420" alt="prints/1280-01-formulario-ja-com-a-profissional.png"> <img src="prints/1280-02-formulario-preenchido.png" width="420" alt="prints/1280-02-formulario-preenchido.png"> <img src="prints/1280-03-consulta-marcada.png" width="420" alt="prints/1280-03-consulta-marcada.png">

<!-- verify:fim -->