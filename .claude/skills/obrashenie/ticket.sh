#!/usr/bin/env bash
# Обращения с прода — только чтение (сервер не меняем; статус и «что сделали» — в CRM /admin/support/<N>).
#   bash .claude/skills/obrashenie/ticket.sh list | show <N> | since <N>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; RO="$HERE/../prod-ro.sh"
OUT="${SUPPORT_OUT:-/tmp/mybooks-support}"
num() { [[ "${1:-}" =~ ^[0-9]+$ ]] || { echo "укажите номер обращения" >&2; exit 2; }; }
cmd="${1:-list}"
case "$cmd" in
  list) bash "$RO" ticket-list ;;
  since) num "${2:-}"; bash "$RO" ticket-since "$2" ;;
  show)
    num "${2:-}"; N="$2"; DIR="$OUT/$N"; mkdir -p "$DIR"
    bash "$RO" ticket-json "$N" > "$DIR/ticket.json"
    [ -s "$DIR/ticket.json" ] || { echo "обращения №$N нет"; exit 1; }
    node "$HERE/render.cjs" "$DIR/ticket.json" "$DIR" 2> "$DIR/.files" | tee "$DIR/ticket.txt"
    while IFS=$'\t' read -r id key name; do
      [ -n "$key" ] || continue
      dest="$DIR/$id-$name"; [ -s "$dest" ] && continue
      bash "$RO" ticket-file "$key" > "$dest" || echo "⚠ не скачался $name" >&2
    done < "$DIR/.files"
    echo; echo "Файлы: $DIR"
    ;;
  status|note|resolution)
    echo "Сервер не меняем. Статус, заметку и «что сделали» ставить в CRM: https://mybooks.kz/admin/support/${2:-<N>}" >&2; exit 2 ;;
  *) sed -n '2,3p' "$0"; exit 2 ;;
esac
