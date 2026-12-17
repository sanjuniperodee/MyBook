# Мост MyBooks ↔ Sauda CRM

Отдел продаж MyBooks переезжает из CRM MyBooks в Sauda, обе CRM работают параллельно. Мост держит их в постоянной
двусторонней синхронизации: клиенты, сделки, заметки, задачи, платежи и заказы. Своё MyBooks (книги, производство,
тарифы, промокоды, расходы) остаётся в MyBooks. **В Sauda ничего не подстраивается под MyBooks**: всё частное живёт в
этом мосте и в настройках организации MyBooks внутри Sauda (свои поля, статусы, сценарии, шаблоны).

**По умолчанию мост выключен** (`sauda.enabled = off`): триггеры не пишут события, вебхуки принимаются без
применения, страница оплаты заказа работает через Kaspi MyBooks, как раньше.

## Устройство

```
MyBooks → Sauda                                   Sauda → MyBooks
────────────────                                  ────────────────
триггеры БД (0132) → outbox_events                POST /api/integrations/sauda/webhook
  integrations.sauda.changed {entity,id,op}         подпись HMAC + окно ±300 с
        │ подписчик (без сети)                      повтор по id события (sauda_inbound)
        ▼                                           эхо: actor = ключ API моста
sauda_outbound (строка на запись, склейка)          перечитать запись по API (события «тонкие»)
        │ планировщик раз в 30 с                     «позже — побеждает» (updatedAt)
        ▼                                           запись через фасады модулей под origin='sauda'
SaudaPusher: состояние записи → публичное API
  by-external / external-refs, If-Match, 409 → перечитать и повторить
  Idempotency-Key = mybooks:<id события outbox>:<шаг>
  неудача → повтор 30 с·2ⁿ (до часа); 5 подряд или не временная ошибка → сбой пульса sauda.push
```

| Слой | Файл | Что делает |
|---|---|---|
| домен | `domain/signature.ts` | подпись `v1=hex(HMAC-SHA256(secret, ts + "." + тело))`, окно 300 с |
| | `domain/mapping.ts` | тиыны, этапы, статусы заказов, формы оплаты, свои поля, сотрудники ↔ участники |
| | `domain/records.ts` | снимки записей MyBooks и тела запросов Sauda (PATCH — только различия) |
| | `domain/webhook.ts` | разбор доставки, эхо, правило «позже — побеждает» |
| | `domain/reconcile.ts`, `domain/orderpay.ts` | сверка цифр; префикс `ext:` попыток оплаты |
| приложение | `application/push.ts`, `outbound.ts` | MyBooks → Sauda, очередь и повторы |
| | `application/inbound.ts` | Sauda → MyBooks |
| | `application/provision.ts` | сценарий 1 (клиент, права, ссылка доступа) |
| | `application/orderpay.ts` | сценарий 2 (счёт Sauda на странице оплаты MyBooks) |
| | `application/reconcile.ts` | сверка «цифры сходятся» раз в час |
| инфраструктура | `infrastructure/http.ts` | клиент публичного API Sauda (Bearer, таймаут 15 с) |
| | `infrastructure/persistence.ts`, `records.ts` | `sauda_*` таблицы; чтение записей MyBooks |

Запись в MyBooks — только через фасады других модулей (`MyBooksWriter`, реализация — `src/server/container.ts`,
функция `saudaWriter`). Мост открывает единицу работы и ставит `set_config('mybooks.origin','sauda', true)`:
триггеры видят пометку и не кладут правку обратно в очередь. События агрегатов (подписчики CRM) после коммита идут
обычным путём, и их собственные записи (системные заметки, задачи правил) уходят в Sauda как правки MyBooks.

### Таблицы (миграция `0132_sauda_links`)

- `sauda_links (entity, mybooks_id, sauda_id, origin, origin_version, synced_at)` — пары записей, уникальны в обе
  стороны. `origin` — где запись родилась; `origin_version` — версия Sauda, которую мост уже видел (старые доставки — `stale`).
- `sauda_outbound` — очередь отправки: строка на запись, новая правка сбрасывает попытки и сдвигает `updated_at`.
- `sauda_inbound` — принятые вебхуки (повторы Sauda приходят в пределах суток; чистка — 30 дней).
- `sauda_provisions` — выдачи доступа по сделке Sauda: клиент, логин, ссылка (зашифрована), права.
- триггеры `sauda_*` на `users` (role=user), `crm_deals`, `crm_notes`, `crm_tasks`, `crm_payments`, `order_payments`,
  `orders` — только значимые поля (`IS DISTINCT FROM`), только при `crm_settings['sauda.enabled'] = 'on'`.

### Соглашение о внешних id (одно и то же у моста и у выгрузки `scripts/sauda-export`)

Источник `mybooks` (настройка `sauda.source`), `externalId` — первичный ключ MyBooks строкой:

| Sauda | externalId | Примечание |
|---|---|---|
| contacts | `users.id` | только клиенты (role=user). Контакт сделки без клиента ищется по номеру или заводится **без** внешнего id |
| deals | `crm_deals.id` | |
| tasks | `crm_tasks.id` | |
| orders | `orders.id` | |
| payments | `crm_payments.id` или `order_payments.id` | обе таблицы — uuid, пересечений нет |
| notes | — | у заметок Sauda нет внешних id: пара хранится только в `sauda_links` |

Записи, родившиеся в Sauda, получают внешний id при создании зеркала в MyBooks.

### Правила

- **Деньги не сливаются.** У платежа одно место рождения: платёж MyBooks уходит в Sauda ручным платежом с чеком
  (`bankConfirmed` для Kaspi), платёж Sauda приходит в MyBooks платежом сделки (`request_key = sauda:<id>`). Пара с
  `origin` не даёт гонять его обратно. Возврат — запись возврата к платежу, отмена — `void`.
- **Конфликты.** Этап, сумма, ответственный, название: побеждает более поздняя правка. MyBooks → Sauda — время события
  outbox против `updatedAt` Sauda (решается один раз, до своих правок); Sauda → MyBooks — `updatedAt` Sauda против
  `updated_at` MyBooks. Участник Sauda без пары в `sauda.members` ответственного в MyBooks не меняет.
- **Заказы ведёт MyBooks** (производство, доставка, трек): статусы и трек идут в Sauda, обратно не принимаются.
- **Деньги в Sauda — тиыны** (×100), в MyBooks — целые тенге.

## Сценарии

### 1. «Предоплата → кабинет» (`POST /api/integrations/sauda/provision`)

Действие сценария Sauda `call_webhook` после оплаты сделки. Подпись — та же схема, что у вебхуков, секрет узла
сценария = `sauda.provisionSecret`. Тело: `{"dealId": "{объект.id}"}` (в шаблонах Sauda переменные — `{…}`, а «{{» —
литеральная скобка; объект запуска `trigger.payment_milestone` / `trigger.manual` — сделка) — остальное мост читает из Sauda сам.

1. Контакт сделки и его основной номер; тариф и «книг в пакете» — из своих полей сделки (`dealFields.plan`, `dealFields.books`).
2. Клиент MyBooks: прежняя выдача → пара контакта → ровно один клиент с этим номером → новый аккаунт (вход по телефону).
   Два аккаунта с номером — `409 several_accounts`; номер — «другой телефон» или телефон заказа другого клиента —
   `409 phone_on_other_account` (решает менеджер, дубль человека не заводится); тарифа нет — `422 no_plan`; номера нет — `422 no_phone`.
3. Зеркало сделки в MyBooks, привязка к клиенту, тариф договорённости, права на книги (тариф × книг, идемпотентно по сделке).
4. Кабинет и разовая ссылка — в свои поля сделки Sauda (`cabinet_url`, `cabinet_access_link`) ключом моста, до ответа:
   переменные `{ответ.*}` видит только следующий `call_webhook`, а `set_field` и шаблоны сообщений — нет. Ответ
   `{clientUrl, accessLink, login}` остаётся для следующих шагов-вебхуков. Ссылку клиенту отправляет менеджер по задаче сценария.

Повтор с тем же `dealId` — тот же клиент, те же права и та же ссылка (пока ей больше часа жизни; ссылка действует 72 ч).
Ответ 5xx — сценарий Sauda повторит шаг.

### 2. Заказ из кабинета и постоплата

Заказ MyBooks уходит в Sauda заказом (`by-external` + создание/правка): позиции (тариф — товаром из `products`,
допы, доставка), сумма `amount + prepaid_amount`, статус по таблице, трек. Статус MyBooks → код статуса Sauda:

| MyBooks | Sauda (код, по умолчанию) |
|---|---|
| pending_payment | awaiting_payment |
| paid | paid |
| in_production | in_production |
| shipped | shipped |
| delivered | delivered |
| cancelled | cancelled (отмена с причиной `cancelReason`) |

Постоплата при `sauda.orderPay = on`: страница заказа MyBooks показывает счёт Sauda. `KaspiPaymentsService` получил
порт `ExternalOrderPay`: попытка — `POST /invoices` на заказ Sauda (`remainder`, если была предоплата, иначе `full`;
`onOpen: replace`) + `POST /invoices/{id}/attempts` (`kaspi_phone` или `kaspi_qr`); в журнале счетов MyBooks она
хранится с `externalId = ext:<id счёта Sauda>`. Ссылка показывается, только если ведёт в `*.kaspi.kz` (как у Kaspi MyBooks);
QR — из `qrPayload`. Вебхук `payment.received` с заказом подтверждает попытку тем же путём, что ответ Kaspi (заказ
оплачен, строка `order_payments` с операцией `ext:…`); сверка Kaspi раз в 5 с и 3 мин спрашивает Sauda о таких попытках сама.
Выключено — всё как раньше, через Kaspi MyBooks.

## Мониторинг

- `sauda.push` («Отправка правок в Sauda», раз в 30 с): сбой — запись не уходит 5 раз подряд или ошибка не временная.
- `sauda.reconcile` («Сверка цифр с Sauda», раз в час): платежи по дням (Алматы) и формам оплаты, сделки воронки по
  этапам, заказы окна по статусам (число и сумма). Окно — `sauda.reconcileDays` (30), последний час не сверяется.
  Расхождение — сбой пульса; три часа подряд — «сбой» потока worker и уведомление руководителям (`ops_alerts`).
  Возвраты в сверку пока не входят: сравниваются поступления.

## Настройка организации MyBooks в Sauda

1. **Ключ API** для моста с правами на контакты, сделки, задачи, заказы, платежи, счета, файлы и внешние id;
   запомнить id ключа — это `sauda.apiKeyId` (эхо).
2. **Воронка** «MyBooks» и её этапы; пары этапов — в `sauda.mapping.stages` (`id этапа MyBooks → id этапа Sauda`),
   id воронки — `pipelineId`; причина отказа для сделок, проигранных в MyBooks, — `lostReasonId`.
3. **Свои поля сделки**: `agreed_plan` (список тарифов MyBooks), `agreed_copies`, `batch_size` («книг в пакете»),
   `agreed_gifts` (мультисписок) — их создаёт выгрузка `scripts/sauda-export`, ключи те же; вручную добавить
   `price_per_book` (деньги), `cabinet_url` и `cabinet_access_link` (ссылки; вторая — разовый вход на 72 ч, его видят
   все, кому видна сделка). Другие ключи — в `mapping.dealFields`; свои поля
   сделки MyBooks (`crm_fields`) мост переносит только перечисленные в `mapping.dealCustom` (`{"ключ MyBooks": "ключ Sauda"}`).
4. **Статусы заказов** с кодами из таблицы выше (или свои — в `mapping.orderStatuses`); товары-тарифы — `mapping.products`.
   Свои поля заказа — `recipient_name`, `recipient_phone`, `delivery_method`, `city`, `address`, `desired_date` (ключи — `mapping.orderFields`); отправляются после общего 11в.4 при `orderCustomFields: true`. Трек — родным треком заказа Sauda.
5. **Сотрудники**: `sauda.members` — `{"<id сотрудника MyBooks>": "<id участника Sauda>"}` (ключу API Sauda список
   участников не отдаёт — по замыслу, поэтому таблица ведётся вручную).
6. **Вебхук** на `https://api.mybooks.kz/api/integrations/sauda/webhook` с событиями `contact.updated`, `deal.*`,
   `task.created|updated|completed|reassigned`, `payment.received`, `payment.voided`, `refund.succeeded`; секрет →
   `sauda.webhookSecret`.
7. **Сценарий** «Предоплата → кабинет» (`trigger.payment_milestone` по сделке воронки MyBooks; для ручного запуска —
   `trigger.manual` по сделке): `call_webhook` на `https://api.mybooks.kz/api/integrations/sauda/provision`, тело
   `{"dealId": "{объект.id}"}`, секрет → `sauda.provisionSecret` → `move_stage` → `create_task` «Отправить клиенту
   ссылку на кабинет» (ссылка — в поле сделки `cabinet_access_link`, логин — номер клиента). `call_webhook` доступен при
   фиче тарифа `feature.webhooks_out` и праве `api.manage` у того, кто настраивает.
8. **Шаблоны** сообщений клиенту (оплата заказа и др.) — в организации, на языках ru/kk; ссылку на кабинет шаблоном
   пока не отправить (своих полей сделки среди переменных шаблонов нет).

Маршруты — `/api/integrations/sauda/*` (как остальные вебхуки интеграций; доступны и как `/api/v1/site/integrations/sauda/*`):
пространство `/api/v1/*` закреплено за контрактом API v1 для приложений.

## Настройки MyBooks («Интеграции», `crm_settings`)

| Ключ | Что | Где хранится |
|---|---|---|
| `sauda.enabled` | `off` / `on` — общий выключатель (читают и триггеры) | только в базе |
| `sauda.baseUrl` | адрес Sauda | база или `SAUDA_API_URL` |
| `sauda.apiKey` | ключ API моста | шифр в базе или `SAUDA_API_KEY` |
| `sauda.apiKeyId` | id этого ключа (эхо) | база или `SAUDA_API_KEY_ID` |
| `sauda.webhookSecret` | секрет вебхука | шифр в базе или `SAUDA_WEBHOOK_SECRET` |
| `sauda.provisionSecret` | секрет узла сценария 1 | шифр в базе или `SAUDA_PROVISION_SECRET` |
| `sauda.source` | метка внешних id (`mybooks`) | база |
| `sauda.members`, `sauda.mapping` | JSON соответствий | база |
| `sauda.orderPay` | `off` / `on` — постоплата заказов через Sauda | база |
| `sauda.reconcileDays` | окно сверки, дней (30) | база |

Без адреса или ключа мост считается выключенным, что бы ни стояло в `sauda.enabled`.

## Порядок включения

1. Выкатить код (мост выключен — ничего не меняется). Проверить пульсы `sauda.push` и `sauda.reconcile` — «выключено».
2. Настроить организацию в Sauda (раздел выше), заполнить `sauda.*` кроме `sauda.enabled`.
3. Выгрузка `scripts/sauda-export` — история с теми же внешними id.
4. `sauda.enabled = on`. С этого момента правки MyBooks идут в очередь; первые проходы находят выгруженные записи по
   внешним id и не создают дублей.
5. Подписать вебхук в Sauda; проверить в «Мониторинге» `sauda.push` и первую сверку `sauda.reconcile`.
6. Включить сценарий 1 в Sauda; проверить на тестовой сделке.
7. `sauda.orderPay = on` — постоплата заказов кабинета через счёт Sauda (Kaspi MyBooks остаётся для сертификатов,
   счетов из чата и пакетов ИИ).

## Откат

- Быстро, без выкатки: `sauda.orderPay = off` — оплата заказов снова через Kaspi MyBooks (открытые попытки `ext:`
  продолжает сверять тот же проход, пока они живы); `sauda.enabled = off` — триггеры молчат, очередь не отправляется,
  вебхуки принимаются без применения (в Sauda отключить подписку и сценарий 1).
- Записи, уже созданные в другой системе, остаются там; пары в `sauda_links` сохраняются — повторное включение
  продолжит с того же места. Очередь `sauda_outbound` можно очистить, если повторно отправлять не нужно.
- Код: `git revert` коммита моста. Миграция 0132 только добавляет таблицы и триггеры; триггеры при выключенном флаге
  ничего не делают, удалять их для отката не нужно.

## Известные ограничения

- Подписчики CRM, сработавшие на запись моста (системные заметки, задачи правил), пишут уже без пометки `origin` —
  их записи уходят в Sauda как правки MyBooks.
- Заметки — только MyBooks → Sauda; выгруженные историей заметки мосту не известны: их правка создаст в Sauda новую.
- Платёж, пришедший из Sauda, в финансах MyBooks — ручной платёж сделки без проверки банком.
- Досчитанный выгрузкой платёж «оплаченный заказ без `order_payments`» (id = `orders.id`) в MyBooks не существует —
  сверка покажет расхождение за эти дни, пока они в окне `sauda.reconcileDays`.
- Человек без аккаунта на момент выгрузки, заведший аккаунт позже: мост вешает ссылку `users.id` на найденный по номеру
  контакт; если Sauda откажет (`external_ref.conflict`), заводится новый контакт.
- Ссылка оплаты Sauda вне `*.kaspi.kz` на странице MyBooks не показывается (QR работает).

## Чего не хватает в Sauda (общие возможности)

- Чтение задачи по id ключом API (`GET /tasks/{id}`): сейчас задачу ищем в задачах сделки.
- Чтение заметки ключом API и внешние id у заметок: заметки, написанные в Sauda, в MyBooks не переносятся.
- Список задач без фильтра статуса (`status=any`).
- Свои поля заказа (11в.4) — до слияния доставка и получатель в Sauda не уходят.
- Поиск возврата/платежа Sauda по внешнему id для сверки возвратов.
- Переменные `{ответ.*}` в шагах `set_field` и `send_message`/`send_template` и свои поля сделки как переменные шаблонов
  сообщений: тогда ссылку на кабинет отправлял бы сам сценарий, без поля `cabinet_access_link` и задачи менеджеру.
