#!/usr/bin/env bash
# Verificação de integridade da produção, primeiro passo de escrita-zero do Release deploy (antes do backup).
# Substitui a rodada manual do `prod-verifica-integridade` antes de cada publicação: as consultas de
# `integridade-producao.sql` (só leitura, só contagens) rodam como o dono pelo comando `integridade` da chave SSH
# de migração (deploy/migrate/ci-migrate.sh). Qualquer linha FALHA (por exemplo `sem indice cego` ou `nascimento`
# diferente de 0) reprova o passo, e o job para antes de backup, migração e deploy.
#
# Obrigatórias (env do passo, nunca em argumento): VPS_MIGRATE_SSH_KEY, VPS_KNOWN_HOSTS, VPS_HOST
# Opcionais: VPS_USER (padrão estoma-ci), INTEGRIDADE_SSH (cliente ssh; só teste), INTEGRIDADE_SQL (arquivo de
#   consultas; padrão o ao lado), GITHUB_STEP_SUMMARY (tabela no resumo do job).
# Sem `set -x`. A chave e o known_hosts vão para uma pasta 0700 apagada ao sair.
set -uo pipefail

: "${VPS_MIGRATE_SSH_KEY:?defina VPS_MIGRATE_SSH_KEY}" "${VPS_KNOWN_HOSTS:?defina VPS_KNOWN_HOSTS}" "${VPS_HOST:?defina VPS_HOST}"
[[ "$VPS_HOST" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "VPS_HOST inválido"; exit 2; }
usuario="${VPS_USER:-estoma-ci}"
[[ "$usuario" =~ ^[a-z_][a-z0-9_-]*$ ]] || { echo "VPS_USER inválido"; exit 2; }
sql="${INTEGRIDADE_SQL:-$(dirname "${BASH_SOURCE[0]}")/integridade-producao.sql}"
[ -r "$sql" ] || { echo "consultas de integridade ausentes: $sql"; exit 2; }

umask 077
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
printf '%s\n' "$VPS_MIGRATE_SSH_KEY" | tr -d '\r' | sed -e '/^[[:space:]]*$/d' > "$dir/chave"
printf '%s\n' "$VPS_KNOWN_HOSTS" | tr -d '\r' | sed -e '/^[[:space:]]*$/d' > "$dir/known_hosts"
# Marca de fim exigida pelo ci-migrate.sh: entrada cortada no meio do ssh é recusada.
{ cat "$sql"; printf '\n%s\n' '-- ESTOMASYSTECH-FIM'; } > "$dir/consultas.sql"

"${INTEGRIDADE_SSH:-ssh}" -T -i "$dir/chave" -o IdentitiesOnly=yes -o BatchMode=yes \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$dir/known_hosts" \
  -o ConnectTimeout=20 -o ServerAliveInterval=30 "$usuario@$VPS_HOST" integridade \
  < "$dir/consultas.sql" > "$dir/saida" 2> "$dir/erro" || true
tr -d '\r' < "$dir/saida" > "$dir/resposta"

ultima="$(tail -n 1 "$dir/resposta")"
if [ "$ultima" != INTEGRIDADE_OK ]; then
  if [ "$ultima" = "MIGRACAO_FALHOU comando não aceito" ]; then
    echo "::error title=Integridade::o VPS ainda tem o ci-migrate.sh antigo (sem o comando integridade). Reinstale-o (producao.md § 4.9, passo 2) e dispare de novo. Nada foi alterado."
  elif [[ "$ultima" =~ ^MIGRACAO_FALHOU\  ]]; then
    echo "::error title=Integridade::${ultima:0:300}"
  else
    echo "ssh: $(tail -n 8 "$dir/erro" | tr -d '\r' | cut -c1-200)"
    echo "::error title=Integridade::sem resposta válida do VPS (chave de migração, known_hosts, ci-migrate.sh ou rede). Nada foi alterado."
  fi
  exit 1
fi

grep -E '^CHECK\|' "$dir/resposta" > "$dir/checks" || true
[ -s "$dir/checks" ] || { echo "::error title=Integridade::o VPS respondeu sem nenhuma conferência"; exit 1; }

falhas=0
avisos=0
tabela="| Status | Conferência | Detalhe (só contagens) |"$'\n'"| --- | --- | --- |"
while IFS='|' read -r _ nome status detalhe; do
  printf '%-6s %-26s %s\n' "$status" "$nome" "$detalhe"
  tabela+=$'\n'"| $status | \`$nome\` | $detalhe |"
  case "$status" in
    FALHA)
      falhas=$((falhas + 1))
      echo "::error title=Integridade: $nome::$detalhe"
      ;;
    AVISO) avisos=$((avisos + 1)) ;;
  esac
done < "$dir/checks"

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Integridade da produção (antes do backup)"
    echo
    echo "$tabela"
    echo
    echo "Falhas: $falhas. Avisos: $avisos."
  } >> "$GITHUB_STEP_SUMMARY"
fi

echo "FALHAS: $falhas   AVISOS: $avisos"
if [ "$falhas" -gt 0 ]; then
  echo "::error title=Integridade reprovada::nada foi alterado em produção. Corrija (cifra: npm run data:reencrypt, producao.md § 3) e dispare de novo."
  exit 1
fi
echo "Integridade ok: o deploy pode seguir."
