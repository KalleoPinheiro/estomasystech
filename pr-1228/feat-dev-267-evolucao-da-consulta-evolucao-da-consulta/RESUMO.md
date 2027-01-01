<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Registrar a evolução a partir da consulta do dia  
**Commit:** `0ad98bb677b4` na `feat/dev-267-evolucao-da-consulta`, em 01/01/2027, 18:20:30  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 10 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 2 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 26 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 1 s | [log](testes/integridade-dos-testes-regra-8.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-detalhe-da-consulta.png" width="180" alt="prints/360-01-detalhe-da-consulta.png"> <img src="prints/360-02-hoje.png" width="180" alt="prints/360-02-hoje.png"> <img src="prints/360-03-formulario-aberto.png" width="180" alt="prints/360-03-formulario-aberto.png"> <img src="prints/360-04-evolucao-registrada.png" width="180" alt="prints/360-04-evolucao-registrada.png"> <img src="prints/360-05-consulta-fora-da-lista.png" width="180" alt="prints/360-05-consulta-fora-da-lista.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-detalhe-da-consulta.png" width="420" alt="prints/1280-01-detalhe-da-consulta.png"> <img src="prints/1280-02-hoje.png" width="420" alt="prints/1280-02-hoje.png"> <img src="prints/1280-03-formulario-aberto.png" width="420" alt="prints/1280-03-formulario-aberto.png"> <img src="prints/1280-04-evolucao-registrada.png" width="420" alt="prints/1280-04-evolucao-registrada.png"> <img src="prints/1280-05-consulta-fora-da-lista.png" width="420" alt="prints/1280-05-consulta-fora-da-lista.png">

<!-- verify:fim -->