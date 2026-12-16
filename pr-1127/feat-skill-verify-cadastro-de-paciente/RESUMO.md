<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Cadastrar um paciente pela tela e abrir o prontuário dele  
**Commit:** `00f42ed1acfe` na `feat/skill-verify`, em 16/12/2026, 20:56:48  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 16 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 3 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 632 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 1 s | [log](testes/integridade-dos-testes-regra-8.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-lista-de-pacientes.png" width="180" alt="prints/360-01-lista-de-pacientes.png"> <img src="prints/360-02-formulario-preenchido.png" width="180" alt="prints/360-02-formulario-preenchido.png"> <img src="prints/360-03-paciente-na-lista.png" width="180" alt="prints/360-03-paciente-na-lista.png"> <img src="prints/360-04-prontuario-do-paciente.png" width="180" alt="prints/360-04-prontuario-do-paciente.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-lista-de-pacientes.png" width="420" alt="prints/1280-01-lista-de-pacientes.png"> <img src="prints/1280-02-formulario-preenchido.png" width="420" alt="prints/1280-02-formulario-preenchido.png"> <img src="prints/1280-03-paciente-na-lista.png" width="420" alt="prints/1280-03-paciente-na-lista.png"> <img src="prints/1280-04-prontuario-do-paciente.png" width="420" alt="prints/1280-04-prontuario-do-paciente.png">

<!-- verify:fim -->