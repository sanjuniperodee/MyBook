#!/usr/bin/env bash
# Запуск шлюза WhatsApp (GOWA) под PM2: deploy/ecosystem.config.cjs → mybook-gowa. Рабочая папка — ~/mybook-sidecars/gowa.
#
# Зачем. Шлюз при каждом старте печатает в stdout все пары из файла .env в своей рабочей папке (src/cmd/root.go:
# fmt.Println(viper.AllSettings()); маскирование появилось в upstream только в PR #926, в нашей сборке bb2e921 его нет),
# и PM2 складывает эту строку в лог. Поэтому секреты в .env лежать не должны: они живут в secrets.env (права 600) и
# передаются шлюзу переменными окружения процесса — viper читает их (AutomaticEnv), но в печатаемый список они не попадают.
#
# Папку задаёт PM2 (cwd), как раньше. Что делает скрипт: секретные строки (имя содержит AUTH, SECRET, TOKEN, PASSWORD, PASSWD или KEY) переносит из .env в
# secrets.env, если они ещё там, читает secrets.env, экспортирует значения и запускает шлюз (exec — тот же PID, PM2 видит
# сам шлюз). Значения нигде не печатаются. Нет secrets.env и нет секретов в .env — шлюз стартует без пароля API, это ошибка
# настройки: скрипт пишет об этом в stderr и не запускается.
set -euo pipefail
ENV_FILE=".env"
SECRETS_FILE="secrets.env"
BIN="${GOWA_BIN:-./whatsapp}"
SECRET_KEY_RE='^[A-Za-z0-9_]*(AUTH|SECRET|TOKEN|PASSWORD|PASSWD|KEY)[A-Za-z0-9_]*='

umask 077
touch "$SECRETS_FILE"
chmod 600 "$SECRETS_FILE"

# Перенос из .env: строки с секретами — в secrets.env (если такого ключа там ещё нет), из .env — убрать.
if [ -f "$ENV_FILE" ] && grep -q -E "$SECRET_KEY_RE" "$ENV_FILE"; then
  while IFS= read -r line; do
    key="${line%%=*}"
    grep -q "^${key}=" "$SECRETS_FILE" || printf '%s\n' "$line" >>"$SECRETS_FILE"
  done < <(grep -E "$SECRET_KEY_RE" "$ENV_FILE")
  tmp="$(mktemp "$ENV_FILE.XXXXXX")"
  grep -v -E "$SECRET_KEY_RE" "$ENV_FILE" >"$tmp" || true
  chmod 600 "$tmp"
  mv -f "$tmp" "$ENV_FILE"
  echo "gowa-run: секреты перенесены из $ENV_FILE в $SECRETS_FILE (значения не показываются)" >&2
fi

grep -q '^APP_BASIC_AUTH=.' "$SECRETS_FILE" || { echo "gowa-run: в $SECRETS_FILE нет APP_BASIC_AUTH — шлюз без пароля не запускаю" >&2; exit 1; }

# Экспорт построчно, без source: значение — всё после первого «=», как есть.
while IFS= read -r line; do
  case "$line" in '' | '#'*) continue ;; esac
  export "${line%%=*}=${line#*=}"
done <"$SECRETS_FILE"

exec "$BIN" rest
