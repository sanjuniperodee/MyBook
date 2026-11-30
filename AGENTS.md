## Раскладка (ADR 0013, чистка 27.11)

Это репозиторий бэкенда: API на NestJS (`apps/backend`), фон (`src/worker`), вёрстка PDF
(`src/modules/production/infrastructure/pdf`), модули, миграции, выкатка. Next.js здесь нет — сборка `npm run build`
собирает процессы esbuild-ом в `build/`. Страницы, компоненты, кабинет, редактор и CRM — только в `mybook-web`
(там Next.js нестандартной версии: правила — в `mybook-web/AGENTS.md`), приложения — в `mybook-mobile`.

- Общий чистый код для веба — `src/lib`, `src/i18n`, `src/config`, `src/shared` без `infrastructure`, `domain`/`ui`
  модулей и вид книги `src/book-view`; пакет `mybook-shared` собирает `scripts/packages/build-shared.mjs` (состав — `shared-sources.mjs`), его
  чистоту проверяет `tests/web-boundary.test.ts`. Новый общий модуль для веба кладётся сюда, не в веб.
- **Вид книги правится только здесь, в `src/book-view`** (обложка, развороты, превью глав, данные 3D-книги), затем выпуск
  shared: веб импортирует его из пакета (`@/book-view/…`), своей копии у веба нет; тесты сверки превью с PDF — по нему же.
- Тесты экранов — в `mybook-web` (`src/test`, vitest), здесь — домен, общий код, API и PDF.

## Сервер — только чтение (для всех и всегда)

На проде (185.102.75.191) ничего не менять ни Claude, ни через Claude: файлы, `.env`, nginx, cron, базы (запись), PM2,
`deploy/rollback.sh`, scp и разовые скрипты (`scripts/support/ticket.sh status|note|resolution`, `mybook-mobile/scripts/upload-apk.sh`,
`ios-adhoc.sh` — тоже правки сервера). Код на прод — только пушем в `master` (CI), откат — `git revert` + пуш. Смотреть прод —
`bash .claude/skills/prod-ro.sh help` (сервер пускает только команды чтения). Нужна правка на сервере — написать владельцу.

## Микросервисный рефакторинг (ветка `refactor/microservices`)

Перед любой работой по выносу бэкенда и разделению на сервисы прочитай:

1. `docs/microservices/HANDOFF.md` — как подхватить, ограничения, следующий шаг.
2. `docs/microservices/PROGRESS.md` — текущая задача, статус, блокеры.
3. `docs/microservices/02-target-architecture.md` и `03-migration-plan.md` — куда идём.

Правила: не менять UI без явного запроса; не выкатывать в прод без явного «да»; не начинать волну 1
до гейта G0; новые инфраструктурные технологии — только через ADR; обновлять `PROGRESS.md` после
каждой задачи.

## Обращения (поддержка)

Владелец присылает в чат номер обращения («обращение 12») и свои пояснения — порядок работы в
`docs/support/README.md`: забрать `bash scripts/support/ticket.sh show <N>`, сначала понять, что нужно на самом деле
(сверить с перепиской клиента, где это в UI, правильно ли технически и логически так делать), потом делать; коммит с
`Обращение №N` после выкатки сам закрывает обращение и пишет человеку в WhatsApp.
