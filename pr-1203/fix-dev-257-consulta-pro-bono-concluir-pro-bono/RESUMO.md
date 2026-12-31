<!-- verify:inicio -->
## Evidência (skill verify): ❌ REPROVADO

**Fluxo:** Concluir consulta pro bono sem gerar fatura  
**Commit:** `b5f9354d99cc` na `fix/dev-257-consulta-pro-bono`, em 31/12/2026, 12:52:52  
**Dados:** sintéticos, banco em memória criado só para esta execução (nenhum dado real de paciente).

### Testes

| | Verificação | Comando | Tempo | Saída |
| --- | --- | --- | --- | --- |
| ✅ | Tipos | `npm run typecheck` | 10 s | [log](testes/tipos.log) |
| ✅ | Lint | `npm run lint` | 1 s | [log](testes/lint.log) |
| ❌ | Testes do que mudou | `npx vitest run --changed origin/main` | 139 s | [log](testes/testes-do-que-mudou.log) |
| ✅ | Integridade dos testes (regra 8) | `npm run check:testes` | 0 s | [log](testes/integridade-dos-testes-regra-8.log) |

<details><summary>Fim da saída de Testes do que mudou</summary>

```text
  <div>
    <div
      aria-label="Notifications (F8)"
      role="region"
      style="pointer-events: none;"
      tabindex="-1"
    >
      <ol
        class="sv-toast__viewport"
        tabindex="-1"
      />
    </div>
  </div>
</body>
 ❯ waitForWrapper node_modules/@testing-library/dom/dist/wait-for.js:163:27
 ❯ node_modules/@testing-library/dom/dist/query-helpers.js:86:33
 ❯ Module.renderAgenda tests/support/agenda-app.tsx:279:16
    277|   // Primeiro flush: a tela só existe depois da primeira leitura.
    278|   // Por texto, não por papel: o modal do recall abre por cima e escon…
    279|   await screen.findByText('Agenda', { selector: 'h1' });
       |                ^
    280|   return { ...result, url: () => control.url };
    281| }
 ❯ tests/pages/agenda-visao-semana.test.tsx:296:7
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
```

</details>

### Telas

#### 360 px

![Fluxo em 360 px](video/fluxo-360.gif)

[Vídeo do fluxo em 360 px](video/fluxo-360.mp4)

<img src="prints/360-01-detalhe-valor-zero.png" width="180" alt="prints/360-01-detalhe-valor-zero.png"> <img src="prints/360-02-consulta-concluida.png" width="180" alt="prints/360-02-consulta-concluida.png"> <img src="prints/360-03-faturamento-sem-fatura.png" width="180" alt="prints/360-03-faturamento-sem-fatura.png">

#### 1280 px

![Fluxo em 1280 px](video/fluxo-1280.gif)

[Vídeo do fluxo em 1280 px](video/fluxo-1280.mp4)

<img src="prints/1280-01-detalhe-valor-zero.png" width="420" alt="prints/1280-01-detalhe-valor-zero.png"> <img src="prints/1280-02-consulta-concluida.png" width="420" alt="prints/1280-02-consulta-concluida.png"> <img src="prints/1280-03-faturamento-sem-fatura.png" width="420" alt="prints/1280-03-faturamento-sem-fatura.png">

<!-- verify:fim -->