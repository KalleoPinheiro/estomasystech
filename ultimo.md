# Patrulha noturna, 2026-12-18

- Commit: 6bf133c725e6afade59ee7e29c2a89a0e2dabf40 (refs/heads/feat/dev-232-patrulha-relatorio-git, workflow_dispatch)
- Execução: https://github.com/KalleoPinheiro/estomasystech/actions/runs/50287243413
- Issues: ensaio, nenhuma issue foi tocada
- Jobs: integracao success, build-prod success, e2e-prod success, e2e-dev success, auditoria success, estado success

1 achado(s).

## Patrulha: workflow Staging falhando na main

- Classe: —
- Issue: #1150

As últimas 9 execuções na main falharam (todas as que olhei), desde 2026-12-16. A última: https://github.com/KalleoPinheiro/estomasystech/actions/runs/50203127440

```bash
gh run list --workflow "Staging" --branch main --limit 10
gh run view 50203127440 -R KalleoPinheiro/estomasystech --log-failed
```
