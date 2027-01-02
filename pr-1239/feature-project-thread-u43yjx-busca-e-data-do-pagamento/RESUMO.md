<!-- verify:inicio -->
## Evidência (skill verify): ✅ APROVADO

**Fluxo:** Busca da Agenda no celular e data do pagamento  
**Commit:** `f885ff0b995b` na `feature/project-thread-u43yjx`, em 01/01/2027, 21:33:24  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 11 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 3 s | [log](testes/lint.log) |
| ✅ | Testes do que mudou | `npx vitest run --changed origin/main` | 94 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 1 s | [log](testes/integridade-dos-testes-regra-8.log) |

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-hoje.png" width="180" alt="prints/360-01-hoje.png"> <img src="prints/360-02-busca-com-situacao-a-vista.png" width="180" alt="prints/360-02-busca-com-situacao-a-vista.png"> <img src="prints/360-03-nova-consulta-com-nome-longo.png" width="180" alt="prints/360-03-nova-consulta-com-nome-longo.png"> <img src="prints/360-04-ano-errado-recusado.png" width="180" alt="prints/360-04-ano-errado-recusado.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-hoje.png" width="420" alt="prints/1280-01-hoje.png"> <img src="prints/1280-02-busca-com-situacao-a-vista.png" width="420" alt="prints/1280-02-busca-com-situacao-a-vista.png"> <img src="prints/1280-03-nova-consulta-com-nome-longo.png" width="420" alt="prints/1280-03-nova-consulta-com-nome-longo.png"> <img src="prints/1280-04-ano-errado-recusado.png" width="420" alt="prints/1280-04-ano-errado-recusado.png">

<!-- verify:fim -->