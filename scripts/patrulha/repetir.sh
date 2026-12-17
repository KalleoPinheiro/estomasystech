#!/usr/bin/env bash
# Patrulha noturna (ADR-123): repete 5 vezes, sem retry, cada teste que falhou ou só passou no retry, e grava cada
# rodada em `<relatorio>.repeticao-<n>.json` para o relatório separar instável de quebrado.
#
#   bash scripts/patrulha/repetir.sh <relatorio-playwright.json> [argumentos extras do playwright, ex.: -c arquivo]
#
# Cada rodada é uma execução do Playwright, com servidor e banco novos: com `--repeat-each` as tentativas dividem o
# banco, e um teste que agenda consulta colide com o agendamento da tentativa anterior (o slot só muda no retry).
#
# Sai 0 mesmo quando a repetição falha: quem decide o que é achado é o relatório. Repete no máximo 10 testes por
# relatório, para a noite não virar dia quando muita coisa quebra junto (aí a rodada já diz o bastante).
set -uo pipefail

relatorio="${1:?uso: repetir.sh <relatorio.json> [args do playwright]}"
shift
[ -f "$relatorio" ] || { echo "sem relatório em $relatorio: nada a repetir"; exit 0; }

locais=()
while IFS= read -r local; do
  # Só caminho de spec com linha: o valor vem de um JSON e vira argumento, nunca código.
  if [[ "$local" =~ ^e2e/[A-Za-z0-9_./-]+\.spec\.ts:[0-9]+$ ]]; then locais+=("$local"); fi
done < <(npx tsx scripts/patrulha/run.ts falhas --relatorio "$relatorio" --pasta e2e | head -n 10)

if [ "${#locais[@]}" -eq 0 ]; then
  echo "nada falhou em $relatorio"
  exit 0
fi

for rodada in 1 2 3 4 5; do
  echo "repetição $rodada de 5, sem retry: ${locais[*]}"
  PLAYWRIGHT_JSON_OUTPUT_FILE="${relatorio%.json}.repeticao-$rodada.json" \
    npx playwright test "$@" "${locais[@]}" --retries=0 --reporter=list,json || true
done
exit 0
