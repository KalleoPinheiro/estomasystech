#!/usr/bin/env bash
# Patrulha noturna (DEV-232): leva o resumo da rodada para uma branch só de relatórios, para quem só tem git (a rotina
# das correções roda sem a API do GitHub) ler a noite com `git fetch`.
#
#   RUN_ID=<id do run> bash scripts/patrulha/publicar.sh <pasta com resumo.json e resumo.md> <ramo> <remoto>
#
# O ramo é `patrulha/relatorios` (a noite e o disparo na main) ou `patrulha/ensaio` (disparo em outra branch);
# qualquer outro nome é recusado, para este script nunca escrever na `main` nem em branch de trabalho. A branch
# guarda:
#
#   ultimo.json, ultimo.md            a rodada mais recente
#   historico/<data>-<run>.json/.md   uma por rodada, só as dos últimos DIAS dias (padrão 14)
#
# Só git e jq: nada de npm nem código do projeto, porque este é o único passo com `contents: write`.
set -euo pipefail

dir="${1:?uso: publicar.sh <pasta> <ramo> <remoto>}"
ramo="${2:?uso: publicar.sh <pasta> <ramo> <remoto>}"
remoto="${3:?uso: publicar.sh <pasta> <ramo> <remoto>}"
dias="${DIAS:-14}"
run="${RUN_ID:?falta RUN_ID}"

if [[ ! "$ramo" =~ ^patrulha/(relatorios|ensaio)$ ]]; then
  echo "::error::publicar.sh só grava em patrulha/relatorios ou patrulha/ensaio, não em '$ramo'" >&2
  exit 2
fi
[[ "$run" =~ ^[0-9]+$ ]] || { echo "::error::RUN_ID inválido: '$run'" >&2; exit 2; }
[[ "$dias" =~ ^[0-9]+$ ]] || { echo "::error::DIAS inválido: '$dias'" >&2; exit 2; }
if [ ! -f "$dir/resumo.json" ] || [ ! -f "$dir/resumo.md" ]; then
  echo "::error::sem resumo.json/resumo.md em $dir: o relatório não chegou a gravar a rodada" >&2
  exit 1
fi
data="$(jq -r '.data' "$dir/resumo.json")"
[[ "$data" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "::error::data inválida no resumo: '$data'" >&2; exit 1; }

origem="$(cd "$dir" && pwd)"
trab="$(mktemp -d)"
trap 'rm -rf "$trab"' EXIT
cd "$trab"
git init -q
git config user.name "github-actions[bot]"
git config user.email "41898283+github-actions[bot]@users.noreply.github.com"

if git ls-remote --exit-code --heads "$remoto" "$ramo" >/dev/null 2>&1; then
  git fetch -q --depth=1 "$remoto" "refs/heads/$ramo"
  git checkout -q -B "$ramo" FETCH_HEAD
else
  git checkout -q --orphan "$ramo"
fi

mkdir -p historico
cp "$origem/resumo.json" "historico/$data-$run.json"
cp "$origem/resumo.md" "historico/$data-$run.md"
cp "$origem/resumo.json" ultimo.json
cp "$origem/resumo.md" ultimo.md

# Histórico curto: o nome começa pela data, e data ISO compara como texto.
limite="$(date -u -d "$dias days ago" +%F)"
shopt -s nullglob
for f in historico/*; do
  nome="${f##*/}"
  if [[ "${nome:0:10}" < "$limite" ]]; then rm -f "$f"; fi
done

git add -A
if git diff --cached --quiet; then
  echo "nada mudou em $ramo"
  exit 0
fi
git commit -q -m "patrulha: rodada $data (run $run)"

# Duas rodadas ao mesmo tempo no mesmo ramo: refaz em cima da outra, e o arquivo desta rodada vence.
for tentativa in 1 2 3; do
  if git push -q "$remoto" "HEAD:refs/heads/$ramo"; then
    echo "resumo gravado em $ramo: historico/$data-$run.json"
    exit 0
  fi
  echo "push recusado (tentativa $tentativa), refazendo sobre o ramo remoto"
  git fetch -q --depth=50 "$remoto" "refs/heads/$ramo"
  git rebase -q -X theirs FETCH_HEAD || { git rebase --abort; exit 1; }
done
echo "::error::não consegui gravar o resumo em $ramo" >&2
exit 1
