# Карта модулей

> Сгенерировано `node scripts/microservices/module-map.mjs` — не править руками. Свежесть проверяет
> `tests/module-map.test.ts`: изменили модуль — перегенерируйте карту.

Как пользоваться: найдите модуль по задаче, дальше работайте внутри `src/modules/<модуль>` и его тестов.
Модуль не импортирует другие модули: нужное от соседа объявляется портом в `application`, адаптер подставляет
`src/server/container.ts`. Страницы и `src/server` видят модуль через фасад (`@/modules/<модуль>`), `domain` и `ui`.
Проверить один модуль: `npx vitest run <файлы из колонки «Тесты»>`.

| Модуль | Что делает | Файлов / строк | Вызовов `container()` |
|---|---|---:|---:|
| [access](#access) | Access: сотрудники, роли и права, правила безопасности, журнал. | 16 / 882 | 53 |
| [assistant](#assistant) | AI-помощник (Claude, ChatGPT, DeepSeek или свой OpenAI-совместимый сервер). | 27 / 2756 | 23 |
| [authoring](#authoring) | Authoring: книги, вопросы, оглавление своей книги, фото, письма близких. | 46 / 8949 | 44 |
| [automation](#automation) | Автоматизации (цифровая воронка CRM). | 17 / 2038 | 10 |
| [boards](#boards) | Доски задач: доски отделов, личные и проектные, колонки с лимитами, карточки (задачи CRM) с исполнителями, метками, чек-листами, комментариями и вложениями, правила досок, календарь, личная iCal-ссылка и Google Календарь сотрудника. | 15 / 3218 | 12 |
| [clients](#clients) | Клиенты CRM: профиль клиента, задачи и заметки менеджеров. | 10 / 1202 | 29 |
| [feedback](#feedback) | Отзывы: отзыв клиента о книге, благодарность автору, модерация и витрина. | 14 / 749 | 4 |
| [identity](#identity) | Identity: учётные записи, вход, пароли, второй фактор. | 21 / 1357 | 15 |
| [integrations](#integrations) | Запись правок из Sauda в MyBooks — через фасады других модулей (корень композиции). | 20 / 3398 | 6 |
| [marketing](#marketing) | Маркетинг: каналы привлечения, короткие ссылки, предложения из чата. | 13 / 1309 | 13 |
| [messaging](#messaging) | Переписка: единый инбокс, бот-квалификатор, виджет на сайте. | 64 / 18404 | 140 |
| [monitoring](#monitoring) | Наблюдаемость: пульс фоновых заданий (планировщик, сверки, сборка файлов для печати), сводка очередей «Фон и очереди» и уведомление руководителей о потоке в сбое. | 6 / 758 | 2 |
| [notifications](#notifications) | Уведомления: автописьма, напоминания из CRM, отписка. | 10 / 707 | 6 |
| [ordering](#ordering) | Заказы. Остальной код видит только его. | 50 / 6305 | 95 |
| [production](#production) | Производство: вёрстка PDF книги и сертификатов, предпросмотры полос и обложек, файлы для типографии, очередь сборки. В container — previews (BookPreviewService) и printFiles. | 46 / 6137 | 0 |
| [referrals](#referrals) | Приглашения: код для друзей, награда за их заказы и покупки из чата. | 10 / 358 | 2 |
| [reporting](#reporting) | Отчёты CRM — сторона чтения (CQRS): сводные выборки по нескольким контекстам для страниц (дашборд, аналитика, поиск, «Мой день»). Только чтение, без бизнес-правил: команды идут через модули контекстов. | 48 / 4876 | 62 |
| [sales](#sales) | Продажи: сделки, воронки, этапы, дубли, воронка по действиям на сайте. | 35 / 3858 | 130 |
| [support](#support) | Обращения: проблемы и просьбы с формы /support, расшифровка голосовых, статусы, уведомление и закрытие по выкатке. | 7 / 748 | 14 |
| [telephony](#telephony) | Телефония: журнал звонков из АТС, звонки из CRM, веб-телефон, записи, звонки WhatsApp. | 14 / 1171 | 28 |
| [workspace](#workspace) | Рабочее пространство CRM: свои поля, шаблоны ответов, уведомления и push сотрудников. | 23 / 1698 | 17 |

## access

Access: сотрудники, роли и права, правила безопасности, журнал.

- Папка: `src/modules/access` (domain, application, infrastructure, ui)
- Фасад: `AccessModule` → `container().access`
- Публичное: `resolver`, `team`, `roles`, `security`, `audit`, `queries`, `shifts`
- Таблицы: `crm_roles`, `crm_audit`
- Тесты (9): `access-audit.test.ts`, `backend/api-v1-crm-bot-kp-security.test.ts`, `backend/server-adapters-actions.test.ts`, `crm-v4.test.ts`, `crm.test.ts`, `errors.test.ts`, `identity-access.test.ts`, `role-pipelines.test.ts`, `workspace-ports.test.ts`

## assistant

AI-помощник (Claude, ChatGPT, DeepSeek или свой OpenAI-совместимый сервер).

- Папка: `src/modules/assistant` (domain, application, infrastructure)
- Фасад: `AssistantModule` → `container().assistant`
- Публичное: `service`, `proofreader`, `writer`, `seller`, `designSettings`, `designerFor`, `writerProvider`, `proofreadProvider`, `sellerProvider`, `sellerFallbacks`, `mediaProvider`, `transcribeSupport`, `dictate`, `briefly`, `mediaModel`
- Таблицы: своих нет
- Тесты (15): `ai-price.test.ts`, `ai-providers.test.ts`, `ai-stages.test.ts`, `assistant.test.ts`, `crm-help.test.ts`, `crm-modes.integration.test.ts`, `crm-v4.test.ts`, `delivery-abroad.test.ts`, `llm-router.test.ts`, `proofread-ai.test.ts`, `rewrite.test.ts`, `stage-order.test.ts`, `system-blocks.test.ts`, `template-draft.test.ts`, `workspace-ports.test.ts`

## authoring

Authoring: книги, вопросы, оглавление своей книги, фото, письма близких.

- Папка: `src/modules/authoring` (domain, application, infrastructure, ui)
- Фасад: `AuthoringModule` → `container().authoring`
- Публичное: `books`, `questions`, `outline`, `photos`, `letters`, `ordering`, `layoutRev`, `queries`, `entitlements`, `tariffs`, `transfer`, `photoRepository`, `themes`, `designAi`, `photoFile`, `photoStream`, `photoViewFile`
- Таблицы: `books`, `book_questions`, `book_chapters`, `photos`, `photo_edits`, `book_letters`, `design_ai_requests`, `design_ai_credits`, `design_ai_purchases`, `answer_files`, `answer_file_purchases`
- Тесты (37): `authoring.test.ts`, `backend/api-v1-design-editions.test.ts`, `backend/api-v1-photo-editor.test.ts`, `backend/api-v1-web-book-pages.test.ts`, `backend/api-v1-web-orders.test.ts`, `backend/api-v1.test.ts`, `backend/foreign-access.test.ts`, `backend/server-adapters-access.test.ts`, `book-letters-dedication.test.ts`, `book-modes.integration.test.ts`, `book-modes.test.ts`, `book-stats-empty-chapters.test.ts`, `book-theme-switch.test.ts`, `chapter-opener-left.test.tsx`, `chapter-start.test.tsx`, `crm-modes.integration.test.ts`, `design-edition-readers.test.tsx`, `editor-book-content.test.ts`, `errors.test.ts`, `i18n.test.ts`, `inline-photo-placement.test.ts`, `layout-rev2-property.test.ts`, `layout-rev2.integration.test.ts`, `layout-rev2.test.ts`, `new-year-2026.test.ts`, `open-letter-proof.test.ts`, `pages-photos.test.tsx`, `photo-crop.test.ts`, `photo-damage.test.ts`, `photo-edit.test.ts`, `photo-pages.test.ts`, `photo-rotate.test.ts`, `proofread-book.test.ts`, `server-adapters.test.ts`, `tariffs-v2-stage2.test.ts`, `title-page.test.tsx`, `turkish-book.test.ts`

## automation

Автоматизации (цифровая воронка CRM).

- Папка: `src/modules/automation` (domain, application, infrastructure)
- Фасад: `AutomationModule` → `container().automation`
- Публичное: `engine`, `rules`
- Таблицы: `crm_automations`, `crm_automation_runs`
- Тесты (9): `automation-runs.integration.test.ts`, `automation-scheduled.integration.test.ts`, `automation-subjects.integration.test.ts`, `automation.test.ts`, `crm.test.ts`, `greeting-name.test.ts`, `holidays.test.ts`, `stage-automation.test.ts`, `workspace-ports.test.ts`

## boards

Доски задач: доски отделов, личные и проектные, колонки с лимитами, карточки (задачи CRM) с исполнителями, метками, чек-листами, комментариями и вложениями, правила досок, календарь, личная iCal-ссылка и Google Календарь сотрудника.

- Папка: `src/modules/boards` (domain, application, infrastructure)
- Фасад: `BoardsModule` → `container().boards`
- Публичное: `boards`, `cards`, `calendar`, `google`, `openFile`
- Таблицы: `crm_boards`, `crm_board_columns`, `crm_board_members`, `crm_labels`, `crm_task_labels`, `crm_task_members`, `crm_task_checklists`, `crm_task_checklist_items`, `crm_task_comments`, `crm_task_attachments`, `crm_task_activity`, `crm_task_views`, `crm_board_rules`, `crm_board_rule_runs`, `crm_calendar_feeds`, `crm_google_accounts`, `crm_google_events`
- Тесты (3): `boards-google.integration.test.ts`, `boards.integration.test.ts`, `boards.test.ts`

## clients

Клиенты CRM: профиль клиента, задачи и заметки менеджеров.

- Папка: `src/modules/clients` (domain, application, infrastructure)
- Фасад: `ClientsModule` → `container().clients`
- Публичное: `clients`, `tasks`, `notes`, `links`, `usage`, `accountsByOtherPhones`, `onboarding`, `contact`
- Таблицы: `crm_notes`, `crm_tasks`
- Тесты (6): `agreement-copies.test.ts`, `agreement-gifts.test.ts`, `clients-onboarding.test.ts`, `clients.test.ts`, `discount-limit.test.ts`, `task-overdue.integration.test.ts`

## feedback

Отзывы: отзыв клиента о книге, благодарность автору, модерация и витрина.

- Папка: `src/modules/feedback` (domain, application, infrastructure, ui)
- Фасад: `FeedbackModule` → `container().feedback`
- Публичное: `reviews`, `queries`, `photoFile`
- Таблицы: `reviews`
- Тесты (3): `backend/api-v1-web-public.test.ts`, `backend/api-v1.test.ts`, `feedback.test.ts`

## identity

Identity: учётные записи, вход, пароли, второй фактор.

- Папка: `src/modules/identity` (domain, application, infrastructure, ui)
- Фасад: `IdentityModule` → `container().identity`
- Публичное: `auth`, `accounts`, `queries`, `tokens`, `passwords`
- Таблицы: `users`, `sessions`, `password_resets`
- Тесты (8): `backend/api-v1-crm-bot-kp-security.test.ts`, `backend/api-v1-web-cabinet.test.ts`, `backend/server-adapters-actions.test.ts`, `crm-v4.test.ts`, `errors.test.ts`, `identity-access.test.ts`, `identity-phone.integration.test.ts`, `security.test.ts`

## integrations

Запись правок из Sauda в MyBooks — через фасады других модулей (корень композиции).

- Папка: `src/modules/integrations` (плоская)
- Фасад: `IntegrationsModule` → `container().integrations`
- Публичное: `sauda`
- Таблицы: `sauda_links`, `sauda_outbound`, `sauda_inbound`, `sauda_provisions`
- Тесты (5): `sauda-bridge.integration.test.ts`, `sauda-bridge.test.ts`, `sauda-connection.test.ts`, `sauda-domain.test.ts`, `sauda-http.test.ts`

## marketing

Маркетинг: каналы привлечения, короткие ссылки, предложения из чата.

- Папка: `src/modules/marketing` (domain, application, infrastructure)
- Фасад: `MarketingModule` → `container().marketing`
- Публичное: `service`, `links`, `spend`, `landing`
- Таблицы: `crm_links`, `crm_link_clicks`, `marketing_spend`, `landing_visits`
- Тесты (10): `crm.test.ts`, `landing-podarok-config.test.ts`, `landing-report.test.ts`, `landing-visits.integration.test.ts`, `landing-visits.test.ts`, `marketing-spend.integration.test.ts`, `marketing-spend.test.ts`, `marketing-whatsapp.test.ts`, `marketing.test.ts`, `workspace-ports.test.ts`

## messaging

Переписка: единый инбокс, бот-квалификатор, виджет на сайте.

- Папка: `src/modules/messaging` (domain, application, infrastructure, ui)
- Фасад: `MessagingModule` → `container().messaging`
- Публичное: `chats`, `site`, `help`, `queries`, `gowa`, `wazzup`, `email`, `view`, `media`, `bot`, `catalog`, `coach`, `autofill`, `supportsNativeStickers`, `chatMediaFeatures`, `helpQuestionsOf`, `helpStats`, `sendSticker`, `sendUpload`, `forward`, `autoTranscribe`, `attributeShopMessages`, `transcribe`, `phoneHolder`, `setPhoneHolder`, `materials`, `saveMaterials`, `addMaterial`, `materialFile`, `removeMaterial`, `lessons`, `saveLessons`, `sendToPhone`, `whatsappProvider`, `botStatus`, `previewBot`, `botMetrics`, `botTrace`, `botTraces`, `purgeBotTraces`, `connectGowa`, `importGowaHistory`, `refreshAvatars`, `kickAvatars`, `avatarFile`, `syncGowaHistory`, `catchUpGowa`, `verifyGowaWebhook`, `widgetConfig`, `helpConfig`, `siteMessages`
- Таблицы: `crm_conversations`, `crm_messages`, `crm_bot_events`, `crm_blocklist`, `wa_catalog_products`
- Тесты (58): `agreement-gifts.test.ts`, `ai-autofill.integration.test.ts`, `auto-greeting.test.ts`, `automation-scheduled.integration.test.ts`, `automation.test.ts`, `bot-ai-seller.test.ts`, `bot-coach.test.ts`, `bot-engine.test.ts`, `bot-knowledge.test.ts`, `bot-langs.test.ts`, `bot-llm-routing.test.ts`, `bot-materials.test.ts`, `bot-persona.test.ts`, `bot-platform.test.ts`, `bot-remind.test.ts`, `bot-seller.test.ts`, `bot-status.test.ts`, `bot-store.integration.test.ts`, `bot-trace.test.ts`, `bot-weekday.test.ts`, `cabinet-help-actions.test.ts`, `cabinet-help.test.ts`, `chat-avatars.test.ts`, `chat-inbox-fixes.integration.test.ts`, `chat-inbox-fixes.test.ts`, `chat-media.integration.test.ts`, `chat-media.test.ts`, `chat-message-actions.test.ts`, `chat-sensitive-paths.test.ts`, `chat-sticker.test.ts`, `client-push-events.test.ts`, `crm-v4.test.ts`, `crm.test.ts`, `deal-invoice-payments.test.ts`, `delivery-abroad.test.ts`, `errors.test.ts`, `gowa-catchup.test.ts`, `gowa.test.ts`, `message-retry.integration.test.ts`, `message-retry.test.ts`, `messaging.test.ts`, `new-year-2026.test.ts`, `no-marketing-actions.test.ts`, `no-marketing.test.ts`, `review-fixes.test.ts`, `rule-sending.test.ts`, `seller-stats.integration.test.ts`, `sensitive.test.ts`, `settings-actions.test.ts`, `site-callback.test.ts`, `staff-line.test.ts`, `telephony.test.ts`, `voice-ogg-opus.test.ts`, `whatsapp-calls.test.ts`, `whatsapp-catalog.test.ts`, `whatsapp-external-changes.test.ts`, `whatsapp-media-dedup.test.ts`, `workspace-ports.test.ts`

## monitoring

Наблюдаемость: пульс фоновых заданий (планировщик, сверки, сборка файлов для печати), сводка очередей «Фон и очереди» и уведомление руководителей о потоке в сбое.

- Папка: `src/modules/monitoring` (domain, application, infrastructure)
- Фасад: `MonitoringModule` → `container().monitoring`
- Публичное: `pulses`, `health`, `alerts`
- Таблицы: `job_pulses`, `ops_alerts`
- Тесты (3): `ops-health.integration.test.ts`, `ops-health.test.ts`, `scheduler.test.ts`

## notifications

Уведомления: автописьма, напоминания из CRM, отписка.

- Папка: `src/modules/notifications` (domain, application, infrastructure)
- Фасад: `NotificationsModule` → `container().notifications`
- Публичное: `lifecycle`, `reminders`, `subscriptions`
- Таблицы: `email_log`
- Тесты (6): `book-modes.integration.test.ts`, `crm-modes.integration.test.ts`, `lifecycle-whatsapp.test.ts`, `new-year-2026.test.ts`, `notifications.test.ts`, `time.test.ts`

## ordering

Заказы. Остальной код видит только его.

- Папка: `src/modules/ordering` (domain, application, infrastructure, ui)
- Фасад: `OrderingModule` → `container().ordering`
- Публичное: `orders`, `invoices`, `invoiceLifecycle`, `payments`, `promos`, `gifts`, `queries`, `cloudPayments`, `kaspi`, `kaspiSetup`, `kaspiWatch`, `mailer`, `verifyKaspiWebhook`, `kaspiRecipient`, `deliverDueGifts`, `resendGift`, `giftPdf`
- Таблицы: `orders`, `order_payments`, `promo_codes`, `gift_cards`, `payment_invoices`, `order_events`
- Тесты (48): `agreement-copies.test.ts`, `agreement-gifts.test.ts`, `automation.test.ts`, `backend/api-v1-web-orders.test.ts`, `backend/api-v1-web-public.test.ts`, `backend/server-adapters-actions.test.ts`, `catalog.test.ts`, `checkout-quote.test.ts`, `client-push-events.test.ts`, `cloudpayments.test.ts`, `deal-invoice-payments.integration.test.ts`, `deal-invoice-payments.test.ts`, `deal-lifecycle.integration.test.ts`, `deal-lifecycle.test.ts`, `delivery-abroad.test.ts`, `errors.test.ts`, `gift-receipt.integration.test.ts`, `i18n.test.ts`, `invoice-access.test.ts`, `invoice-crm-actions.test.ts`, `invoice-crm.integration.test.ts`, `kaspi-view-order.test.ts`, `kaspi-watch.test.ts`, `kaspi.integration.test.ts`, `kaspi.test.ts`, `layout-approval.test.ts`, `occasions.test.ts`, `order-from-files.test.ts`, `order-money.test.ts`, `order-payments.test.ts`, `order-terms.test.ts`, `ordering-ports.test.ts`, `ordering.test.ts`, `pay-routes.test.ts`, `payments-settings.integration.test.ts`, `print.test.ts`, `production-stage.test.ts`, `promo-stats.integration.test.ts`, `referrals.test.ts`, `review-fixes.test.ts`, `sales-guards.test.ts`, `sauda-domain.test.ts`, `server-adapters.test.ts`, `server-routes-payments.test.ts`, `settings-actions.test.ts`, `tariff-editor.test.ts`, `time.test.ts`, `tools.test.ts`

## production

Производство: вёрстка PDF книги и сертификатов, предпросмотры полос и обложек, файлы для типографии, очередь сборки. В container — previews (BookPreviewService) и printFiles.

- Папка: `src/modules/production` (application, infrastructure)
- Фасад: нет класса-фасада (функции из index.ts)
- Таблицы: своих нет
- Тесты (50): `accepted-design-plates.test.tsx`, `author-marks.test.tsx`, `book-build.test.ts`, `chapter-opener-left.test.tsx`, `chapter-start.test.tsx`, `characterization/covers.test.ts`, `characterization/fingerprint.test.ts`, `characterization/render.test.ts`, `client-files.test.ts`, `cover-back-color.test.tsx`, `cover-emoji.test.tsx`, `cover-image-snapshot.test.ts`, `cover-lines.test.tsx`, `cover-reverse.test.tsx`, `dedication-fit.test.ts`, `design-edition-native-pdf.test.ts`, `design-edition-readers.test.tsx`, `design-polish.test.tsx`, `end-text.test.tsx`, `fixtures.test.ts`, `folio-all-pages.test.tsx`, `gallery-title.test.tsx`, `i18n.test.ts`, `keep-lines.test.tsx`, `layout-approval.test.ts`, `linebreak.test.tsx`, `page-layout.test.ts`, `pages-spreads.test.ts`, `paginate.test.tsx`, `pdf-critical.test.ts`, `pdf-drafts.test.ts`, `pdf-flow.test.ts`, `pdf-frames.test.tsx`, `pdf-media.test.tsx`, `pdf-opener-limits.test.ts`, `pdf-photos.test.tsx`, `pdf-pool-limits.test.ts`, `pdf-tree-parity.test.ts`, `pdf-turkish-case.test.tsx`, `pdf.test.tsx`, `photo-crop.test.ts`, `preview-page-numbers.test.ts`, `preview-pdf-parity.test.tsx`, `print-kinds.test.tsx`, `print-spec.test.ts`, `production.test.ts`, `render-progress.test.ts`, `title-page.test.tsx`, `toc.test.ts`, `verse-stanzas.test.tsx`

## referrals

Приглашения: код для друзей, награда за их заказы и покупки из чата.

- Папка: `src/modules/referrals` (domain, application, infrastructure)
- Фасад: `ReferralsModule` → `container().referrals`
- Публичное: `service`
- Таблицы: `referral_rewards`
- Тесты (3): `i18n.test.ts`, `referral-chat.integration.test.ts`, `referrals.test.ts`

## reporting

Отчёты CRM — сторона чтения (CQRS): сводные выборки по нескольким контекстам для страниц (дашборд, аналитика, поиск, «Мой день»). Только чтение, без бизнес-правил: команды идут через модули контекстов.

- Папка: `src/modules/reporting` (infrastructure, ui)
- Фасад: `ReportingModule` → `container().reporting`
- Публичное: `salesAnalytics`, `pipelineForecast`, `forecastWindowDays`, `dashboard`, `attention`, `managerListCounts`, `morningDigest`, `vcardClients`, `paymentsExport`, `myDay`, `search`, `dealById`, `dealCard`, `dealAssigneeHistory`, `staffRoleKey`, `clientBrief`, `clientById`, `clientCard`, `clientReferrals`, `inbox`, `conversationContext`, `taskList`, `taskById`, `callJournal`, `orderList`, `orderExport`, `productionBoard`, `orderOwnership`, `orderStatusOf`, `bookOwnership`, `orderCrm`, `orderNotice`, `dealList`, `dealTotals`, `dealTagCounts`, `savedViews`, `stageCounts`, `duplicateGroups`, `bookList`, `counters`, `live`, `clients`, `segmentCounts`, `finance`, `financeIssues`, `expenses`, `profit`, `leadStats`, `salesRegister`, `stageOrderCandidates`, `stageOrderPaid`, `aiStageCandidates`, `automationStats`, `designAi`
- Таблицы: своих нет
- Тесты (30): `attention.integration.test.ts`, `automation-stats.integration.test.ts`, `book-modes.integration.test.ts`, `clients-filters.integration.test.ts`, `clients-filters.test.ts`, `crm-help.test.ts`, `crm-modes.integration.test.ts`, `dashboard-new-clients.integration.test.ts`, `deal-filters.test.ts`, `deal-lifecycle.integration.test.ts`, `finance-batch.integration.test.ts`, `finance-reports.test.ts`, `finance-screen.test.ts`, `finance.integration.test.ts`, `invoice-crm.integration.test.ts`, `morning-digest.integration.test.ts`, `my-day.integration.test.ts`, `order-deal.integration.test.ts`, `phone-search.integration.test.ts`, `phone-search.test.ts`, `referral-chat.integration.test.ts`, `reporting-screens.test.ts`, `response-stats.test.ts`, `revenue-agreed.integration.test.ts`, `rnp-plan.test.ts`, `sales-analytics.integration.test.ts`, `stage-work.test.ts`, `store-time-client-ip.test.ts`, `time.test.ts`, `vcard.integration.test.ts`

## sales

Продажи: сделки, воронки, этапы, дубли, воронка по действиям на сайте.

- Папка: `src/modules/sales` (domain, application, infrastructure, ui)
- Фасад: `SalesModule` → `container().sales`
- Публичное: `deals`, `routing`, `funnel`, `queries`, `pipelines`, `savedViews`, `plans`, `receipts`, `payments`, `aiProposals`, `intake`, `agreementFor`, `attachAgreementOrder`, `money`, `refundAfterOrder`, `agreedPlan`, `agreedCopies`, `agreedGifts`, `dealNote`, `expectedAmount`, `batch`, `setClientAttribution`, `changeAgreedGifts`, `splitIntoBatch`
- Таблицы: `crm_pipelines`, `crm_stages`, `crm_deals`, `crm_payments`, `deal_invoices`, `book_entitlements`, `crm_receipts`, `crm_stage_history`, `crm_assignee_history`, `crm_saved_views`, `crm_plans`, `crm_ai_proposals`
- Тесты (27): `agreement-copies.test.ts`, `ai-price.test.ts`, `automation-stats.integration.test.ts`, `backend/api-v1-crm.test.ts`, `book-modes.integration.test.ts`, `crm.test.ts`, `deal-invoice-payments.integration.test.ts`, `deal-lifecycle.integration.test.ts`, `deal-lifecycle.test.ts`, `deal-merge.test.ts`, `deal-money.integration.test.ts`, `deal-note.test.ts`, `deal-repeat.integration.test.ts`, `discount-limit.test.ts`, `errors.test.ts`, `finance-batch.integration.test.ts`, `finance.integration.test.ts`, `payments-settings.integration.test.ts`, `receipts.test.ts`, `revenue.integration.test.ts`, `routing.integration.test.ts`, `sales-intake.test.ts`, `sales.test.ts`, `scheduler.test.ts`, `server-routes-payments.test.ts`, `time.test.ts`, `workspace-ports.test.ts`

## support

Обращения: проблемы и просьбы с формы /support, расшифровка голосовых, статусы, уведомление и закрытие по выкатке.

- Папка: `src/modules/support` (domain, application, infrastructure)
- Фасад: `SupportModule` → `container().support`
- Публичное: `tickets`, `attachment`, `openAttachment`, `attachmentFile`
- Таблицы: `support_tickets`
- Тесты (1): `support.test.ts`

## telephony

Телефония: журнал звонков из АТС, звонки из CRM, веб-телефон, записи, звонки WhatsApp.

- Папка: `src/modules/telephony` (domain, application, infrastructure)
- Фасад: `TelephonyModule` → `container().telephony`
- Публичное: `calls`, `phone`, `whatsapp`, `queries`, `purgeRecordings`
- Таблицы: `crm_calls`
- Тесты (5): `call-recordings.test.ts`, `crm.test.ts`, `telephony.test.ts`, `whatsapp-calls.test.ts`, `workspace-ports.test.ts`

## workspace

Рабочее пространство CRM: свои поля, шаблоны ответов, уведомления и push сотрудников.

- Папка: `src/modules/workspace` (domain, application, infrastructure)
- Фасад: `WorkspaceModule` → `container().workspace`
- Публичное: `fields`, `templates`, `personalTemplates`, `inbox`, `pinnedChats`, `financeResolutions`, `expenses`, `settings`, `notifier`, `live`, `fieldsReader`, `schedule`
- Таблицы: `crm_notifications`, `crm_templates`, `crm_fields`, `crm_mobile_devices`, `crm_ios_devices`, `crm_pinned_chats`, `crm_push_subscriptions`, `crm_settings`, `finance_issue_resolutions`, `finance_expenses`
- Тесты (32): `ai-stages.test.ts`, `apns.test.ts`, `auto-shift.test.ts`, `backend/api-v1-crm-bot-kp-security.test.ts`, `backend/api-v1-crm-finance.test.ts`, `backend/api-v1-crm.test.ts`, `chat-mark-read.test.ts`, `client-ai-limits.test.ts`, `client-push-events.test.ts`, `deal-lifecycle.test.ts`, `deal-merge.test.ts`, `design-ai-stats.integration.test.ts`, `discount-limit.test.ts`, `fcm.test.ts`, `invoice-crm-actions.test.ts`, `ios-app.test.ts`, `ios-sign.test.ts`, `kaspi-shared-session.test.ts`, `lead-grab.test.ts`, `marketing-whatsapp.test.ts`, `notify-prefs.test.ts`, `notify-thread.test.ts`, `notify.integration.test.ts`, `payments-settings.integration.test.ts`, `photo-limit.test.ts`, `role-pipelines.test.ts`, `sales-guards.test.ts`, `scheduler.test.ts`, `seller-details.test.ts`, `settings-actions.test.ts`, `stage-order.test.ts`, `workspace.test.ts`
