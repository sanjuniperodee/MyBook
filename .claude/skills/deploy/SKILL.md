---
name: deploy
description: Выкатить бэкенд MyBooks (api.mybooks.kz) на прод — пуш в master запускает GitHub Actions, проверка релиза и живого трафика на сервере 185.102.75.191, откат. Использовать, когда просят «задеплой», «выкати на прод», «обнови прод», «откати прод», или спрашивают, что сейчас на проде.
---

# Выкатка бэкенда MyBooks на прод

Навык — про репозиторий **mybook-backend** (API на Nest, воркер, PDF, mybook-files). Сайт и CRM (mybook-web) выкатывает
Vercel по пушу в `main`, приложения (mybook-mobile) — своим CI; здесь их нет.

## Как устроено (с 19.10, сервер с 20.11)

Пуш в `master` → `.github/workflows/deploy.yml`: на GitHub идут типы, линтер, тесты (5 частей), Go, Dart-клиент, сборка
(`npm run build` → `build/`), пакет `mybook-shared` для веба; job «Выкатка» ждёт все и запускает `deploy/ci-run.sh`:
релиз rsync-ом против текущего → код на сервере `git merge --ff-only` → `deploy/deploy.sh --artifact` (smoke на временном
порту → переключение `current` → перезапуск PM2; не ответил — сам откатывается). Вся выкатка ~4 минуты.
Выкатки идут по одной (`concurrency: deploy-prod`). Коммит только с `docs/**`, `**/*.md`, `.claude/**` выкатку не запускает.

**Пуш в `master` — только по явному «да» владельца в этом разговоре** (AGENTS.md).

## Сервер — только чтение (жёсткое правило)

**На сервере 185.102.75.191 ничего не менять: ни файлы, ни `.env`, ни nginx, ни cron, ни базы, ни PM2 (restart/stop/
reload), ни скрипты через scp, ни `deploy/rollback.sh`.** Код на прод попадает только пушем в `master` → GitHub Actions.
Нужна правка на сервере — остановиться и написать владельцу, что и зачем, самому не делать и обходных путей не искать.

Смотреть прод — только так (список команд: `help`; всё, что не из списка, сервер отклоняет):

```bash
bash .claude/skills/prod-ro.sh <команда> [аргументы]     # из mybook-backend
```

`status`, `health`, `release`, `deploy-log <sha7> [строк]`, `logs <backend|worker|files|gowa> [out|error] [строк]`,
`grep-log <процесс> <out|error> <YYYY-MM-DDTHH>`, `disk`, `wa-traffic <YYYY-MM-DDTHH:MM>`, `ticket-*`.
Если ssh отказывает — сказать пользователю; ключи не искать, не генерировать, другие ключи и пользователей не пробовать.

| Что | Где |
|---|---|
| Код | `~/mybook` (ветка `master`, `.env`, `deploy/*`); сборки на сервере нет |
| Релизы | `~/mybook-releases/releases/<время>-<sha7>` (3 последних), рабочий — симлинк `~/mybook-releases/current` |
| Лог выкатки | `~/mybook-deploy-<sha7>.log`, код выхода — `~/mybook-deploy-<sha7>.log.exit` |
| PM2 MyBooks | `mybook-backend` (:3046, весь API), `mybook-worker` (фон), `mybook-files` (Go, :3050), `mybook-gowa` (WhatsApp) |
| Журналы | `~/.pm2/logs/mybook-<процесс>-{out,error}*.log`, время в строках — UTC |
| Здоровье | `curl -s localhost:3046/api/v1/health`, снаружи `https://api.mybooks.kz/api/v1/health` → `{"ok":true}` |
| Флаги | `~/mybook-flags/site` (старый сайт выключен, сайт на Vercel), `~/mybook-flags/files-service` |
| Бэкапы БД | cron 00:00 и 12:00 (Алматы), `~/bin/daily-backup.sh` → Telegram, копии за 7 суток в `~/db-backups` |
| Уведомление о выкатке | `~/bin/deploy-watch.sh` (cron раз в минуту) → Telegram; `deploy/notify.mjs` → WhatsApp-группа «MyBooks» (если группа есть у номера шлюза) |

Сервер общий (4 ядра, 14 ГБ): рядом `bilimland-api`, `mytest-v2`, `kaspi-pos` (общий с my-test — не перезапускать),
`dosewear*`, ILM HUB в Docker. Ничего из этого не трогаем — только смотрим.

## Порядок

### 1. Что уедет

```bash
git -C mybook-backend fetch -q origin
bash .claude/skills/prod-ro.sh release                         # current: <время>-<sha7>
git -C mybook-backend log --oneline <sha7-прода>..master
```

Показать пользователю список коммитов. Проверить, что рабочая папка не затрёт чужие правки (`git status`) и `master`
совпадает с `origin/master`; ветку вливать `git merge --ff-only`.

### 2. Проверки до пуша

CI проверит всё сам, но падение там — это 4 минуты впустую. Локально на уезжающем коде:

```bash
npx tsc --noEmit && npx tsc --noEmit -p apps/backend && npx eslint . && npx vitest run && npm run build
```

`npm run build` в конце запускает `smoke-bundles.mjs` (все четыре бандла стартуют). Что-то упало — не пушить, показать ошибку.

### 3. Пуш и ожидание

```bash
gh run list -R sanjuniperodee/MyBook -L 3                 # нет ли идущей выкатки
git -C mybook-backend push origin master
gh run list -R sanjuniperodee/MyBook -L 1                 # id нового запуска
gh run watch <id> -R sanjuniperodee/MyBook --exit-status --interval 30   # в фоне (run_in_background)
```

Упало на проверках — прод не тронут, показать шаг и ошибку (`gh run view <id> --log-failed`). Упало на «Выкатке» —
смотреть лог: `bash .claude/skills/prod-ro.sh deploy-log <sha7> 60`. Повторить выкатку без нового коммита:
`gh workflow run deploy.yml -R sanjuniperodee/MyBook`.

### 4. Проверка после выкатки

```bash
R=.claude/skills/prod-ro.sh
bash $R release; bash $R deploy-log <sha7> 4          # ✓ mybook-backend отвечает, exit=0
bash $R status        # mybook-*: online, restarts=0, память: backend ~210–290 МБ, воркер ~185 МБ
curl -s https://api.mybooks.kz/api/v1/health
```

Журналы — **только строки после переключения** (в файлах ошибок лежат и старые записи). Время выкатки — в имени релиза
(`20261127-132329-…` → 13:23 UTC):

```bash
bash $R grep-log backend error 2026-11-27T13; bash $R grep-log worker error 2026-11-27T13
```

Живой трафик — по тому, что менялось:
- **WhatsApp (GOWA)**: `bash $R wa-traffic <UTC-время выкатки, YYYY-MM-DDTHH:MM>` — новые строки после выкатки.
  Паузы по 5–10 минут бывают, особенно вечером, — подождать, прежде чем бить тревогу.
- **Вебхуки без побочных эффектов** (снаружи): `curl -X POST https://api.mybooks.kz/api/payments/kaspi/webhook -d '{}'` → 200 `ignored`.

Пользователю коротко: какой релиз на проде, что уехало, что проверено, что не проверено (например, PDF или живой платёж).

## Откат — через git, не на сервере

Только по просьбе пользователя или когда прод лежит после выкатки: `git revert <коммит(ы)>` → локальные проверки →
пуш в `master` (с «да» владельца) → CI выкатит предыдущее поведение. `deploy/deploy.sh` сам откатывается, если новый
релиз не ответил на smoke. Прод лежит, а CI не помогает — сразу писать владельцу; на сервере ничего не делать.

Миграции БД не откатываются: они только добавляют таблицы и колонки, старый код с ними работает.

## Диагностика без выкатки

```bash
bash .claude/skills/prod-ro.sh status
bash .claude/skills/prod-ro.sh health
bash .claude/skills/prod-ro.sh logs backend out 200
bash .claude/skills/prod-ro.sh disk
```
