# Patrulha noturna, 2026-12-18

- Commit: 069bdaa88bc2bacbc6a8719ff004d54094e7e158 (refs/heads/feat/dev-232-patrulha-relatorio-git, workflow_dispatch)
- Execução: https://github.com/KalleoPinheiro/estomasystech/actions/runs/50286156261
- Issues: ensaio, nenhuma issue foi tocada
- Jobs: integracao success, build-prod failure, e2e-prod skipped, e2e-dev success, auditoria success, estado success

2 achado(s).

## Patrulha: workflow Staging falhando na main

- Classe: —
- Issue: #1150

As últimas 9 execuções na main falharam (todas as que olhei), desde 2026-12-16. A última: https://github.com/KalleoPinheiro/estomasystech/actions/runs/50203127440

```bash
gh run list --workflow "Staging" --branch main --limit 10
gh run view 50203127440 -R KalleoPinheiro/estomasystech --log-failed
```

## Patrulha: o job build-prod terminou em failure sem relatório

- Classe: —
- Issue: issue nova

O job build-prod da patrulha terminou em failure sem relatório (resultado: failure). O que ele devia testar ficou sem relato; o log do run diz por quê.

```bash
gh run view 50286156261 -R KalleoPinheiro/estomasystech --log-failed
```
