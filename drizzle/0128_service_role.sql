-- Роль «Отдел сервиса» (06.12.2026, по просьбе руководителя): ведёт купивших клиентов от предоплаты до получения книги —
-- то, что обещают тарифы v2: личный менеджер (Базовый, Премиум) и общий на Стандарте (готовый PDF, заказ, доставка),
-- редактор пишет книгу за клиента (Премиум), права на книгу, апсейл и доплата, смена темы и главы, заказ и доставка, отзыв.
-- Все записи (не «только свои»): отдел контролирует всех купивших. Права роли меняются в «Команде» → «Роли».
INSERT INTO "crm_roles" ("key","name","scope","permissions") VALUES ('service','Отдел сервиса','all',ARRAY['deals.view','deals.edit','chats.view','chats.send','calls.view','calls.make','clients.view','clients.edit','clients.create','clients.reveal','orders.view','orders.edit','orders.files','promo.give','reviews.manage','prices.discount_unlimited']::text[]) ON CONFLICT ("key") DO NOTHING;
