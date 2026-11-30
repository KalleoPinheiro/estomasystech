---
title: "Domínio: Estoque"
status: living
audience: [dev, po, agent]
owner: "@KalleoPinheiro"
last_reviewed: 2026-10-31
domain: estoque
---

# Estoque

## Resumo

Catálogo de insumos (bolsas, placas, coberturas, cremes), lotes com validade, movimentações de
entrada e saída e o consumo automático por kit de procedimento.

**Termos ([`CONTEXT.md`](../../../CONTEXT.md)):** `Supply`, `Supply Batch`, `Stock Movement`.

## Regras de negócio

| ID | Regra | Onde é garantida |
| --- | --- | --- |
| EST-RN-01 | Estoque nunca fica negativo: saída maior que o saldo é bloqueada com mensagem | `src/domain/inventory/stock-movement.ts` |
| EST-RN-02 | Toda movimentação exige motivo e fica no histórico | idem |
| EST-RN-03 | Preço unitário congelado no momento da movimentação | idem |
| EST-RN-04 | Alerta de estoque baixo quando quantidade ≤ mínimo | `src/application/inventory/get-supply-insights.ts` |
| EST-RN-05 | Kit do procedimento baixa os insumos ao ser dispensado | `src/application/inventory/dispense-procedure-kit.ts`, `src/domain/catalog/procedure-kit.ts` |
| EST-RN-06 | Saldo muda só por movimentação atômica (`adjustStock`); editar o cadastro do insumo nunca regrava o saldo, então não desfaz baixa concorrente (#192) | `DrizzleSupplyRepository.save` |
| EST-RN-07 | Insumo tem categoria opcional: cobertura, solução, proteção ou outro (sem categoria = vazio). Valor desconhecido lido do banco vira sem categoria. Serve para o registro do curativo separar cobertura de solução (#963, decisão D2 do Kalléo em 2026-11-23) | `src/domain/inventory/supply.ts` |
| EST-RN-08 | Insumos do curativo saem do estoque (#963, T5; D1 do Kalléo em 2026-11-23: tudo o que foi usado na consulta sai do estoque). Ao registrar o curativo (PRO-RN-45), cada insumo das etapas gera uma saída com motivo "Curativo", ligada à consulta e com o custo do dia, na mesma transação do registro; o mesmo insumo em etapas diferentes sai numa saída só. Soma-se ao kit, que continua baixando na conclusão (EST-RN-05). O registro é criado uma vez, então a baixa não se repete. Como o kit, nunca bloqueia: insumo inativo, inexistente ou sem saldo (inclusive por baixa concorrente) volta como aviso e os demais seguem | `src/application/inventory/dispense-dressing-items.ts`, `tests/application/dispense-dressing-items.test.ts`, `tests/app/curativo-actions.test.ts` |
| EST-RN-09 | **Lote vale até o fim do dia da validade** (#1044; decisão do coordenador em 2026-11-29: leitura usual do rótulo). A validade é data civil ([ADR-073](../../adr/073-datas-no-fuso-da-clinica-explicito.md)): o lote com validade 01/08 conta como vencido a partir de 02/08 às 00h no fuso da clínica, e entra no aviso de 30 dias quando faltam 30 dias para esse fim do dia. Antes, a meia-noite UTC gravada o vencia em 31/07 às 21h em São Paulo | `src/domain/inventory/supply-batch.ts`, `src/domain/shared/time-zone.ts` (`endOfCivilDay`), `tests/domain/data-civil-vencimento-evolucao.test.ts`, `tests/application/supply-insights-fim-do-dia.test.ts` |
| EST-RN-10 | **Edição simultânea do cadastro é recusada** (#1016). O insumo tem uma versão que sobe a cada edição gravada; a tela devolve a versão que abriu e a gravação só entra se a versão no banco ainda for essa (trava otimista no `UPDATE`). Se outra pessoa salvou antes, a segunda edição volta `409` com o aviso "Este insumo foi alterado por outra pessoa enquanto você editava. Feche e abra de novo para ver a versão atual." e nada é gravado. Entrada e baixa de estoque não mexem na versão (EST-RN-06) | `src/application/inventory/update-supply.ts`, `DrizzleSupplyRepository.updateIfVersion`, `tests/application/update-supply-versao.test.ts`, `tests/infrastructure/drizzle-supply-versao.test.ts` |

## Funcionalidades

| Funcionalidade | Estado | Onde |
| --- | --- | --- |
| Catálogo de insumos, mínimo e preço | entregue | `/materiais` |
| Categoria do insumo (cobertura, solução, proteção, outro) | entregue | `/materiais`, formulário do insumo |
| Entradas, saídas e histórico | entregue | `/materiais` |
| Lotes e validade | entregue | `/materiais` |
| Alerta de estoque baixo | entregue | `/materiais`, dashboard |

PRD: [fase 1](../../product/prd-fase-1.md) (F4).

## Código

| Camada | Caminho |
| --- | --- |
| domínio | `src/domain/inventory/`, `src/domain/catalog/procedure-kit.ts` |
| casos de uso | `src/application/inventory/` |
| API | `src/app/api/supplies/` |
| UI | `src/app/(staff)/materiais/` (página no servidor, ações em `supply-actions.ts`) |
| leituras | `src/lib/server/data/supplies.ts` (a mesma resposta das rotas) |
| testes | `tests/domain/`, `tests/application/`, `e2e/inventario.spec.ts` |
| exceções | [`excecoes.md`](excecoes.md) — matriz de casos de exceção e o teste de cada um |

## Decisões

- [ADR-083](../../adr/083-materiais-e-procedimentos-no-servidor.md): `/materiais` no servidor; cadastro, edição e movimentação são Server Actions com auditoria na mesma transação
- Segue [ADR-001](../../adr/001-multi-tenancy.md) (estoque por empresa)
