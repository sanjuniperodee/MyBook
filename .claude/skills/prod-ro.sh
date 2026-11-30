#!/usr/bin/env bash
# Прод MyBooks только на чтение: bash .claude/skills/prod-ro.sh <команда> [аргументы]   (список — help)
# На сервере команды проверяет ~/bin/mybooks-ro.sh: разрешено только чтение, остальное — отказ.
# Ключ ~/.ssh/mybooks-ro сервер пускает только в этот список. Владелец с ключом id_ed25519 идёт через тот же список.
set -euo pipefail
HOST="${PROD_HOST:-srv@185.102.75.191}"
for a in "$@"; do [[ "$a" =~ ^[A-Za-z0-9/_.:-]*$ ]] || { echo "prod-ro: недопустимый аргумент: $a" >&2; exit 2; }; done
if [ -f "$HOME/.ssh/mybooks-ro" ]; then
  exec ssh -i "$HOME/.ssh/mybooks-ro" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 "$HOST" "$*"
else
  exec ssh -i "$HOME/.ssh/id_ed25519" -o BatchMode=yes -o ConnectTimeout=15 "$HOST" "SSH_ORIGINAL_COMMAND='$*' ~/bin/mybooks-ro.sh"
fi
