# Patrulha noturna, 2026-12-19

- Commit: 350f2098c6e57c9a5d0e287b64e30d7977fcdadb (refs/heads/main, schedule)
- Execução: https://github.com/KalleoPinheiro/estomasystech/actions/runs/50477839445
- Issues: criadas e atualizadas nesta rodada
- Jobs: integracao success, build-prod success, e2e-prod success, e2e-dev success, auditoria success, estado success

2 achado(s).

## Patrulha: E2E instável em e2e/sessao-expirada.spec.ts:48

- Classe: instável
- Issue: #1149

Falhou e passou no retry da configuração (o relatório marca como flaky). Instável: passou em 5 de 5 repetições.

Teste: SOAP salvo com a sessão vencida volta depois do login, na mesma ficha

```bash
for i in 1 2 3 4 5; do CI=1 npx playwright test e2e/sessao-expirada.spec.ts:48 --retries=0; done
```

```text
Test timeout of 60000ms exceeded.
```

## Patrulha: workflow Staging falhando na main

- Classe: —
- Issue: #1150

As últimas 10 execuções na main falharam (todas as que olhei), desde 2026-12-17. A última: https://github.com/KalleoPinheiro/estomasystech/actions/runs/50453524969

```bash
gh run list --workflow "Staging" --branch main --limit 10
gh run view 50453524969 -R KalleoPinheiro/estomasystech --log-failed
```
