// Выгрузка MyBooks → пакет импорта Sauda (API-011). Читает базу только чтением (одна транзакция REPEATABLE READ READ ONLY),
// пишет части NDJSON, отчёт сверки и списки того, что переносится вручную. Ничего не отправляет. Подробно — README.md рядом.
//
//   npm run sauda:export -- --out ~/MyBook-private/sauda-export/bundle [--attachments presign] [--members-map map.json]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { createS3 } from "@/shared/infrastructure/s3";
import { AGREEMENT_GIFTS } from "@/shared/domain/agreementGifts";
import { dealSourceLabels, dealSources } from "@/shared/domain/dealSources";
import { common as ruCommon } from "@/i18n/messages/ru/common";
import { describeAutomations, type AutomationRow } from "./automations";
import {
  ContactBook,
  allocateRefunds,
  clip,
  cleanEmail,
  contactName,
  dayKey,
  dealHistory,
  fieldKey,
  fieldTypeOf,
  fieldValue,
  iso,
  kvLines,
  mediaSource,
  mergeConversations,
  messageText,
  orderHistory,
  orderStatusCode,
  payFormOf,
  phoneMatchKey,
  PIPELINE_NAME_MAX,
  ref,
  STAGE_NAME_MAX,
  uniqueName,
  tiyn,
  toE164,
  type BundleRecord,
  type FieldValue,
  type Ref,
  type SaudaFieldType,
} from "./map";
import { PRESIGN_MAX_SEC, presignKey, type PresignConfig } from "./presign";
import { Report, renderCsv, renderMarkdown } from "./report";
import { insideGit } from "./paths";
import { BundleWriter } from "./writer";

const { values: opt } = parseArgs({
  options: {
    out: { type: "string" },
    "database-url": { type: "string" },
    attachments: { type: "string", default: "none" },
    "presign-ttl": { type: "string", default: String(PRESIGN_MAX_SEC) },
    "gowa-media-url": { type: "string" },
    "members-map": { type: "string" },
    "fallback-member": { type: "string" },
    "utc-offset": { type: "string", default: "+05:00" },
    "skip-system-notes": { type: "boolean", default: false },
    now: { type: "string" },
  },
});

const REPO = path.resolve(import.meta.dirname, "../..");
const expand = (p: string) => path.resolve(p.replace(/^~(?=$|\/)/, os.homedir()));

if (!opt.out) throw new Error("Укажите --out <папка вне репозитория>");
const OUT = expand(opt.out);
if (OUT.startsWith(REPO + path.sep) || insideGit(OUT)) throw new Error("Папка пакета — вне репозиториев: там персональные данные");
if (existsSync(OUT) && readdirSync(OUT).some((f) => f.startsWith("part-"))) throw new Error(`В ${OUT} уже есть пакет — укажите пустую папку`);
const DB = opt["database-url"] ?? process.env.DATABASE_URL;
if (!DB) throw new Error("Нет DATABASE_URL (или --database-url)");
const NOW = opt.now ? new Date(opt.now) : new Date();
if (Number.isNaN(NOW.getTime())) throw new Error("--now: дата ISO");
const OFFSET = opt["utc-offset"]!;
dayKey(NOW, OFFSET);
if (!["none", "presign"].includes(opt.attachments!)) throw new Error("--attachments none | presign");
const PRESIGN_TTL = Math.min(Number(opt["presign-ttl"]) || PRESIGN_MAX_SEC, PRESIGN_MAX_SEC);
if (opt["gowa-media-url"] && !/^https:\/\/.+\{path\}/.test(opt["gowa-media-url"])) throw new Error("--gowa-media-url: https-адрес с {path}");

const s3cfg: PresignConfig | null =
  opt.attachments === "presign"
    ? (() => {
        const { S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
        if (!S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) throw new Error("--attachments presign: нужны S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY");
        return {
          endpoint: process.env.S3_ENDPOINT || "https://object.pscloud.io",
          region: process.env.S3_REGION || "us-east-1",
          bucket: S3_BUCKET,
          accessKeyId: S3_ACCESS_KEY_ID,
          secretAccessKey: S3_SECRET_ACCESS_KEY,
          prefix: process.env.S3_PREFIX ?? "mybooks/",
        };
      })()
    : null;

// ─── чтение ──────────────────────────────────────────────────────────────────

const client = new pg.Client({ connectionString: DB, application_name: "sauda-export" });
await client.connect();
await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const q = async (text: string, params: unknown[] = []): Promise<Row[]> => (await client.query(text, params)).rows;

const report = new Report(OFFSET);
const writer = new BundleWriter(OUT);
mkdirSync(path.join(OUT, "manual"), { recursive: true });

try {
  const [snap] = await q("select current_database() as db, now() as at, (select count(*) from drizzle.__drizzle_migrations)::int as migrations");

  // Сотрудники → участники (по почте). Карта почт: MyBooks → Sauda, если в Sauda участники заведены под другой почтой.
  const membersMap: Record<string, string> = opt["members-map"] ? JSON.parse(readFileSync(expand(opt["members-map"]), "utf8")) : {};
  const staff = await q(`select u.id, u.email, u.name, u.staff_disabled, u.created_at, r.key as role_key, r.name as role_name
    from users u left join crm_roles r on r.id = u.crm_role_id where u.role = 'admin' order by u.created_at, u.id`);
  const members = new Set<string>();
  const staffNames = new Map<string, string>(staff.map((s) => [s.id, s.name || "сотрудник"]));
  for (const s of staff) {
    if (s.staff_disabled) {
      report.skip("сотрудник отключён — не участник");
      continue;
    }
    const email = cleanEmail(membersMap[String(s.email).toLowerCase()] ?? s.email);
    if (!email) {
      report.skip("сотрудник без почты — не участник");
      continue;
    }
    writer.write({ kind: "member", externalRef: ref(s.id), email });
    members.add(s.id);
  }
  const member = (id: string | null | undefined): Ref | undefined => (id && members.has(id) ? ref(id) : undefined);
  const fallbackId = (() => {
    const want = opt["fallback-member"]?.toLowerCase();
    const s = want ? staff.find((x) => String(x.email).toLowerCase() === want && members.has(x.id)) : staff.find((x) => x.role_key === "owner" && members.has(x.id)) ?? staff.find((x) => members.has(x.id));
    if (want && !s) throw new Error("--fallback-member: нет такого участника");
    return s?.id as string | undefined;
  })();

  // Справочники и записи (кроме сообщений — их много, они идут страницами).
  const pipelines = await q("select * from crm_pipelines order by position, created_at, id");
  const stages = await q("select * from crm_stages order by pipeline_id, position, created_at, id");
  const pipelineOfStage = new Map<string, string>(stages.map((s) => [s.id, s.pipeline_id]));
  const crmFields = await q("select * from crm_fields order by entity, position, created_at, id");
  const clients = await q("select * from users where role = 'user' and deleted_at is null order by created_at, id");
  const deals = await q("select * from crm_deals order by created_at, id");
  const moves = await q("select deal_id, from_stage_id, to_stage_id, created_at from crm_stage_history order by created_at, id");
  const notes = await q("select * from crm_notes order by created_at, id");
  const tasks = await q("select * from crm_tasks order by created_at, id");
  const convs = await q("select * from crm_conversations order by created_at, id");
  const calls = await q("select * from crm_calls order by started_at, id");
  const orders = await q("select * from orders order by created_at, id");
  const orderEvents = await q("select order_id, status, created_at from order_events order by created_at, id");
  const dealPayments = await q("select * from crm_payments order by paid_at, created_at, id");
  const orderPayments = await q("select * from order_payments order by paid_at, created_at, id");
  const receipts = await q("select payment_id, storage_key from crm_receipts where payment_id is not null order by created_at, id");
  const receiptsTotal = await q("select count(*)::int n, count(payment_id)::int linked from crm_receipts");

  // ─── свои поля ─────────────────────────────────────────────────────────────

  type FieldDef = { id: string; entity: "deal" | "contact" | "order"; key: string; labelRu: string; type: SaudaFieldType; options?: string[]; labels?: Record<string, string>; createdAt: Date };
  const epoch: Date = pipelines[0]?.created_at ?? deals[0]?.created_at ?? NOW;
  const fields: FieldDef[] = [];
  const fieldOf = new Map<string, FieldDef>();
  const used = new Map<string, Set<string>>();
  const addField = (f: FieldDef) => {
    const k = `${f.entity}.${f.key}`;
    if (fieldOf.has(k)) {
      report.skip(`своё поле ${k}: ключ занят полем MyBooks`);
      return;
    }
    fields.push(f);
    fieldOf.set(k, f);
  };
  for (const f of crmFields) {
    const key = fieldKey(f.key);
    if (!key) {
      report.skip("своё поле с ключом не по формату");
      continue;
    }
    addField({ id: f.id, entity: f.entity === "client" ? "contact" : "deal", key, labelRu: clip(f.label, 100) ?? key, type: fieldTypeOf(f.type), options: f.type === "select" ? f.options : undefined, createdAt: f.created_at });
  }
  const own = (entity: "deal" | "contact" | "order", key: string, labelRu: string, type: SaudaFieldType, extra: Partial<FieldDef> = {}) =>
    addField({ id: `${entity}.${key}`, entity, key, labelRu, type, createdAt: epoch, ...extra });
  own("deal", "source", "Источник", "select", { options: [...dealSources], labels: dealSourceLabels });
  own("deal", "utm", "UTM и откуда пришёл", "textarea");
  own("deal", "tags", "Теги", "multiselect", { options: [] });
  own("deal", "staff_note", "Примечание сотрудников", "textarea");
  own("deal", "lost_reason", "Причина отказа", "text");
  own("deal", "extra_phones", "Другие телефоны", "text");
  own("deal", "seller", "Кто продал", "member");
  own("deal", "agreed_plan", "Тариф по договорённости", "select", { options: [] });
  own("deal", "agreed_gifts", "Бесплатно по договорённости", "multiselect", { options: [...AGREEMENT_GIFTS], labels: { giftwrap: "Подарочная упаковка", delivery: "Доставка" } });
  own("deal", "agreed_copies", "Экземпляров по договорённости", "number");
  own("deal", "batch_id", "Пакет книг (общий id)", "text");
  own("deal", "batch_index", "Книга в пакете №", "number");
  own("deal", "batch_size", "Книг в пакете", "number");
  own("contact", "tags", "Теги", "multiselect", { options: [] });
  own("contact", "first_touch", "Первое касание (UTM)", "textarea");
  own("contact", "extra_phones", "Другие телефоны", "text");
  own("contact", "locale", "Язык", "select", { options: ["ru", "kk", "ky", "uz", "en"], labels: { ru: "Русский", kk: "Қазақша", ky: "Кыргызча", uz: "O‘zbekcha", en: "English" } });
  // Доставка заказа — своими полями заказа (ключи — mapping.orderFields моста; трек — своим полем: родного трека в формате нет).
  const deliveryIds = Object.keys(ruCommon.delivery) as (keyof typeof ruCommon.delivery)[];
  own("order", "recipient_name", "Получатель", "text");
  own("order", "recipient_phone", "Телефон получателя", "phone");
  own("order", "delivery_method", "Способ доставки", "select", { options: deliveryIds, labels: Object.fromEntries(deliveryIds.map((id) => [id, ruCommon.delivery[id].name])) });
  own("order", "city", "Город", "text");
  own("order", "address", "Адрес", "textarea");
  own("order", "postal_code", "Индекс", "text");
  own("order", "delivery_country", "Страна доставки", "text");
  own("order", "desired_date", "Желаемая дата", "date");
  own("order", "track", "Трек-номер", "text");
  own("order", "gift_note", "Подпись к подарку", "textarea");
  own("order", "customer_comment", "Комментарий клиента", "textarea");

  /** Значения своих полей записи: { ключ: сырое значение } → custom формата; варианты списков копятся для определения поля. */
  const custom = (entity: "deal" | "contact" | "order", raw: Record<string, unknown>): { field: Ref; value: FieldValue }[] | undefined => {
    const out: { field: Ref; value: FieldValue }[] = [];
    for (const [key, v] of Object.entries(raw)) {
      const f = fieldOf.get(`${entity}.${key}`);
      if (!f) continue;
      const value = f.type === "member" ? member(v as string) : fieldValue(f.type, v);
      if (value === undefined) continue;
      if (f.type === "select" || f.type === "multiselect") {
        const k = `${entity}.${key}`;
        if (!used.has(k)) used.set(k, new Set());
        for (const x of Array.isArray(value) ? value : [String(value)]) used.get(k)!.add(x);
      }
      out.push({ field: ref(f.id), value });
    }
    return out.length ? out : undefined;
  };

  // ─── контакты (собираются из всех записей до записи строк) ─────────────────

  const book = new ContactBook();
  const clientFieldKeys = crmFields.filter((f) => f.entity === "client").map((f) => f.key);
  const contactCustom = new Map<string, Record<string, unknown>>();
  for (const c of clients) {
    book.addClient({ id: c.id, name: clip(c.name), phone: toE164(c.phone), email: cleanEmail(c.email), ownerId: member(c.manager_id)?.id ?? null, createdAt: c.created_at, custom: {} });
    const raw: Record<string, unknown> = {
      tags: c.tags,
      first_touch: kvLines(c.source),
      extra_phones: (c.extra_phones as string[]).map(toE164).filter(Boolean).join(", "),
      locale: c.locale,
    };
    for (const k of clientFieldKeys) raw[k] = c.custom_fields?.[k];
    contactCustom.set(c.id, raw);
  }
  report.add("контакты: клиенты MyBooks", clients.length);

  const dealContact = new Map<string, string>();
  for (const d of deals) {
    const cid = book.has(d.client_id)
      ? d.client_id
      : book.resolve("deal", d.id, { name: clip(d.contact_name), phone: d.contact_phone, email: d.contact_email, ownerId: member(d.assignee_id)?.id ?? null, createdAt: d.created_at });
    dealContact.set(d.id, cid);
  }

  type ConvOut = { id: string; contact: string; deal?: string; phone: string; channelPhone?: string; createdAt: Date; updatedAt: Date };
  const convOut = new Map<string, ConvOut>();
  const convByPhone = new Map<string, string>();
  let siteConvs = 0;
  for (const c of convs) {
    const isWa = c.channel === "whatsapp";
    const contactOfClient = book.has(c.client_id) ? book.contacts.get(c.client_id) : undefined;
    const phone = toE164(isWa ? c.chat_id : (c.meta?.phone ?? contactOfClient?.phone ?? null));
    if (!phone) {
      report.skip(`диалог без телефона (${c.channel}) — с сообщениями`);
      continue;
    }
    const contact = book.has(c.client_id)
      ? c.client_id
      : c.deal_id && dealContact.has(c.deal_id)
        ? dealContact.get(c.deal_id)!
        : book.resolve("conversation", c.id, { name: clip(c.contact_name), phone, ownerId: member(c.assignee_id)?.id ?? null, createdAt: c.created_at });
    const channelPhone = isWa ? toE164(c.channel_id) ?? undefined : undefined;
    convOut.set(c.id, { id: c.id, contact, deal: c.deal_id ?? undefined, phone, channelPhone, createdAt: c.created_at, updatedAt: c.updated_at });
    if (!isWa) siteConvs += 1;
    const k = phoneMatchKey(phone);
    if (isWa && k && !convByPhone.has(k)) convByPhone.set(k, c.id);
  }
  if (siteConvs) report.add("диалоги чата сайта (перенесены как диалог по телефону)", siteConvs);

  const callConv = new Map<string, string>();
  for (const c of calls) {
    const k = phoneMatchKey(c.client_phone);
    const existing = k ? convByPhone.get(k) : undefined;
    if (existing) {
      callConv.set(c.id, existing);
      continue;
    }
    const phone = toE164(c.client_phone);
    if (!phone) {
      report.skip("звонок без телефона");
      continue;
    }
    const contact = book.has(c.client_id)
      ? c.client_id
      : c.deal_id && dealContact.has(c.deal_id)
        ? dealContact.get(c.deal_id)!
        : book.resolve("call", c.id, { name: null, phone, ownerId: member(c.staff_id)?.id ?? null, createdAt: c.started_at });
    convOut.set(c.id, { id: c.id, contact, deal: c.deal_id ?? undefined, phone, createdAt: c.started_at, updatedAt: c.started_at });
    if (k) convByPhone.set(k, c.id);
    callConv.set(c.id, c.id);
    report.add("диалоги, собранные из звонков без переписки");
  }

  // Sauda держит один диалог на номер (без подключённого канала — архив «Импорт» по цифрам номера), и две внешние ссылки
  // на один диалог дают conflict. Диалоги MyBooks с одним номером (разные линии магазина, чат сайта) сливаются в первый.
  const convGroups = mergeConversations([...convOut.values()]);
  const convPrimary = new Map<string, string>();
  for (const [primary, group] of convGroups) for (const c of group) convPrimary.set(c.id, primary);
  const convRef = (id: string) => ref(convPrimary.get(id) ?? id);
  const mergedConvs = convOut.size - convGroups.size;
  if (mergedConvs) report.add("диалоги с тем же номером слиты в один (Sauda — один диалог на номер)", mergedConvs);

  const orderContact = new Map<string, string>();
  for (const o of orders) {
    const cid = book.has(o.user_id)
      ? o.user_id
      : book.resolve("order", o.id, { name: clip(o.contact_name), phone: o.contact_phone, email: o.contact_email, ownerId: member(o.assignee_id)?.id ?? null, createdAt: o.created_at });
    orderContact.set(o.id, cid);
  }

  // Значения полей сделок собираем заранее: варианты списков нужны в строках field.
  const dealCustom = new Map<string, { field: Ref; value: FieldValue }[] | undefined>();
  for (const d of deals) {
    const raw: Record<string, unknown> = { ...(d.custom_fields ?? {}) };
    Object.assign(raw, {
      source: d.source,
      utm: kvLines(d.utm),
      tags: d.tags,
      staff_note: d.note,
      lost_reason: d.lost_reason,
      extra_phones: (d.extra_phones as string[]).map(toE164).filter(Boolean).join(", "),
      seller: d.seller_id,
      agreed_plan: d.agreed_plan,
      agreed_gifts: d.agreed_gifts,
      agreed_copies: d.agreed_plan || d.agreed_copies > 1 ? d.agreed_copies : null,
      batch_id: d.batch_id,
      batch_index: d.batch_index === null ? null : d.batch_index + 1,
      batch_size: d.batch_size,
    });
    dealCustom.set(d.id, custom("deal", raw));
  }
  const contactCustomOut = new Map<string, { field: Ref; value: FieldValue }[] | undefined>();
  for (const [id, raw] of contactCustom) contactCustomOut.set(id, custom("contact", raw));

  // ─── запись: поля, воронки, этапы ─────────────────────────────────────────

  for (const f of fields) {
    const rec: BundleRecord = { kind: "field", externalRef: ref(f.id), createdAt: iso(f.createdAt), entity: f.entity, key: f.key, labelRu: f.labelRu, type: f.type };
    if (f.type === "select" || f.type === "multiselect") {
      const values = [...new Set([...(f.options ?? []), ...(used.get(`${f.entity}.${f.key}`) ?? [])])].filter((v) => v.length <= 100).slice(0, 100);
      if (values.length === 0) {
        report.skip(`своё поле-список без вариантов (${f.entity}.${f.key})`);
        continue;
      }
      rec.options = values.map((value) => ({ value, labelRu: clip(f.labels?.[value] ?? value, 100) ?? value }));
    }
    writer.write(rec);
  }

  const pipelineNames = new Set<string>();
  for (const p of pipelines) writer.write({ kind: "pipeline", externalRef: ref(p.id), createdAt: iso(p.created_at), updatedAt: iso(p.updated_at), name: uniqueName(pipelineNames, p.name, PIPELINE_NAME_MAX) });
  const stageNames = new Map<string, Set<string>>();
  for (const s of stages) {
    if (!stageNames.has(s.pipeline_id)) stageNames.set(s.pipeline_id, new Set());
    writer.write({ kind: "stage", externalRef: ref(s.id), createdAt: iso(s.created_at), updatedAt: iso(s.updated_at), name: uniqueName(stageNames.get(s.pipeline_id)!, s.name, STAGE_NAME_MAX), pipeline: ref(s.pipeline_id), type: s.kind });
  }

  // ─── контакты ──────────────────────────────────────────────────────────────

  const origins = new Map<string, number>();
  for (const c of book.contacts.values()) {
    const rec: BundleRecord = { kind: "contact", externalRef: ref(c.id), createdAt: iso(c.createdAt), name: contactName(c.name, c.phone) };
    if (c.ownerId) rec.owner = ref(c.ownerId);
    if (c.phone) rec.phone = c.phone;
    if (c.email) rec.email = c.email;
    const cu = contactCustomOut.get(c.id);
    if (cu) rec.custom = cu;
    writer.write(rec);
    origins.set(c.origin, (origins.get(c.origin) ?? 0) + 1);
  }
  for (const [o, n] of origins) report.add(`контакты по происхождению: ${o}`, n);

  // ─── сделки ────────────────────────────────────────────────────────────────

  const movesByDeal = new Map<string, Row[]>();
  for (const m of moves) {
    if (!movesByDeal.has(m.deal_id)) movesByDeal.set(m.deal_id, []);
    movesByDeal.get(m.deal_id)!.push(m);
  }
  const dealById = new Map<string, Row>(deals.map((d) => [d.id, d]));
  for (const d of deals) {
    const rec: BundleRecord = {
      kind: "deal",
      externalRef: ref(d.id),
      createdAt: iso(d.created_at),
      updatedAt: iso(d.updated_at),
      contact: ref(dealContact.get(d.id)!),
      title: clip(d.title) ?? `Сделка №${d.number}`,
      amount: tiyn(Math.max(0, d.amount)),
      number: d.number,
      stage: ref(d.stage_id),
    };
    const owner = member(d.assignee_id);
    if (owner) rec.owner = owner;
    const history = dealHistory(
      d.created_at,
      (movesByDeal.get(d.id) ?? []).map((m) => ({ fromStageId: m.from_stage_id, toStageId: m.to_stage_id, at: m.created_at })),
      d.stage_id,
      d.stage_changed_at,
      (id) => pipelineOfStage.get(id),
    );
    if (history) rec.history = history;
    if (history && new Set((movesByDeal.get(d.id) ?? []).map((m) => pipelineOfStage.get(m.to_stage_id))).size > 1) {
      report.add("сделки: переходы до переноса в другую воронку не переносятся (история Sauda — внутри одной воронки)");
    }
    const cu = dealCustom.get(d.id);
    if (cu) rec.custom = cu;
    writer.write(rec);
  }
  report.add("сделки: переходов этапов в истории", moves.length);
  const assigneeHist = await q("select count(*)::int n from crm_assignee_history");
  report.add("сделки: смен ответственного (не переносятся)", assigneeHist[0].n);

  // ─── заметки и задачи ─────────────────────────────────────────────────────

  const NOTE_PREFIX: Record<string, string> = { system: "[система] ", call: "[звонок] ", email: "[письмо] ", message: "[сообщение] ", note: "" };
  for (const n of notes) {
    if (n.kind === "system" && opt["skip-system-notes"]) {
      report.skip("служебная заметка (--skip-system-notes)");
      continue;
    }
    const target = n.deal_id && dealById.has(n.deal_id) ? { target: "deal", record: ref(n.deal_id) } : book.has(n.client_id) ? { target: "contact", record: ref(n.client_id) } : null;
    const text = clip(`${NOTE_PREFIX[n.kind] ?? ""}${n.text}`, 20000);
    if (!target || !text) {
      report.skip(!target ? "заметка без сделки и клиента" : "пустая заметка");
      continue;
    }
    const rec: BundleRecord = { kind: "note", externalRef: ref(n.id), createdAt: iso(n.created_at), ...target, text };
    const author = member(n.author_id);
    if (author) rec.author = author;
    writer.write(rec);
  }

  let tasksWithResult = 0;
  for (const t of tasks) {
    const deal = t.deal_id ? dealById.get(t.deal_id) : undefined;
    const assignee = member(t.assignee_id) ?? member(deal?.assignee_id) ?? member(t.created_by_id) ?? member(fallbackId);
    if (!assignee) {
      report.skip("задача без исполнителя (нет --fallback-member)");
      continue;
    }
    if (!t.assignee_id || !members.has(t.assignee_id)) report.add("задачи: исполнитель подставлен (ответственный сделки, автор или запасной)");
    if (t.result) tasksWithResult += 1;
    const rec: BundleRecord = { kind: "task", externalRef: ref(t.id), createdAt: iso(t.created_at), updatedAt: iso(t.updated_at), title: clip(t.title) ?? "Задача", assignee };
    if (deal) {
      rec.deal = ref(deal.id);
      rec.contact = ref(dealContact.get(deal.id)!);
    } else if (book.has(t.client_id)) rec.contact = ref(t.client_id);
    if (t.due_at) rec.dueAt = iso(t.due_at);
    if (t.done_at) rec.doneAt = iso(t.done_at);
    writer.write(rec);
  }
  report.add("задачи: с результатом (результат не переносится)", tasksWithResult);

  // ─── диалоги и сообщения ──────────────────────────────────────────────────

  for (const group of convGroups.values()) {
    const c = group[0];
    const updatedAt = new Date(Math.max(...group.map((x) => x.updatedAt.getTime())));
    const latestDeal = [...group].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).find((x) => x.deal && dealById.has(x.deal))?.deal;
    const rec: BundleRecord = { kind: "conversation", externalRef: ref(c.id), createdAt: iso(c.createdAt), updatedAt: iso(updatedAt), contact: ref(c.contact), phone: c.phone };
    if (latestDeal) rec.deal = ref(latestDeal);
    if (c.channelPhone) rec.channelPhone = c.channelPhone;
    writer.write(rec);
  }

  // Какие файлы хранилища есть в бакете: подписываем ссылку только на существующий объект (иначе строка упадёт в импорте).
  const s3 = s3cfg ? createS3(s3cfg) : null;
  const existing = new Map<string, boolean>();
  const checkKeys = async (keys: string[]) => {
    if (!s3) return;
    const todo = [...new Set(keys)].filter((k) => !existing.has(k));
    for (let i = 0; i < todo.length; i += 16) {
      const batch = todo.slice(i, i + 16);
      const found = await Promise.all(batch.map((k) => s3.exists(k).catch(() => false)));
      batch.forEach((k, j) => existing.set(k, found[j]));
    }
  };
  const fileOf = (key: string): { url: string } | null => (s3cfg && existing.get(key) ? { url: presignKey(s3cfg, key, NOW, PRESIGN_TTL) } : null);

  const convIds = [...convOut.keys()];
  const convIdSet = new Set(convIds);
  const [{ n: msgTotal }] = await q("select count(*)::int n from crm_messages");
  // Ключ страницы — время строкой из базы: в Postgres микросекунды, Date в JS их теряет и повторил бы строки на границе.
  let lastAt: string | null = null;
  let lastId = "";
  let msgSeen = 0;
  for (;;) {
    const page = await q(
      `select id, conversation_id, direction, author_id, type, text, media_url, transcript, internal, deleted_at, created_at, created_at::text as page_at
       from crm_messages where conversation_id = any($1::uuid[]) and ($2::timestamptz is null or (created_at, id) > ($2, $3::uuid))
       order by created_at, id limit 5000`,
      [convIds, lastAt, lastId || "00000000-0000-0000-0000-000000000000"],
    );
    if (page.length === 0) break;
    lastAt = page[page.length - 1].page_at;
    lastId = page[page.length - 1].id;
    msgSeen += page.length;
    await checkKeys(page.map((m) => mediaSource(m.media_url)).flatMap((s) => (s.kind === "store" ? [s.key] : [])));
    for (const m of page) {
      if (!convIdSet.has(m.conversation_id)) continue;
      const conv = convOut.get(m.conversation_id)!;
      if (m.internal) {
        const deal = conv.deal && dealById.has(conv.deal) ? conv.deal : null;
        const text = clip(`[заметка в чате] ${m.text}`, 20000);
        if (!text) continue;
        const rec: BundleRecord = { kind: "note", externalRef: ref(m.id), createdAt: iso(m.created_at), target: deal ? "deal" : "contact", record: ref(deal ?? conv.contact), text };
        const author = member(m.author_id);
        if (author) rec.author = author;
        writer.write(rec);
        report.add("внутренние заметки чата → заметки");
        continue;
      }
      const src = mediaSource(m.media_url);
      let attachment: { url: string } | null = null;
      if (!m.deleted_at) {
        if (src.kind === "store") attachment = fileOf(src.key);
        else if (src.kind === "gowa" && opt["gowa-media-url"]) attachment = { url: opt["gowa-media-url"].replace("{path}", encodeURIComponent(src.path)) };
        else if (src.kind === "url") attachment = { url: src.url };
        if (src.kind !== "none") report.add(attachment ? `вложения: перенесены (${src.kind})` : `вложения: не перенесены (${src.kind === "store" ? (s3cfg ? "нет объекта в бакете" : "без --attachments presign") : "файл шлюза WhatsApp, нет HTTPS"})`);
      }
      const text = messageText({ type: m.type, text: m.text ?? "", transcript: m.transcript, deletedAt: m.deleted_at }, !!attachment);
      if (!text && !attachment) {
        report.skip("сообщение без текста и файла");
        continue;
      }
      const rec: BundleRecord = { kind: "message", externalRef: ref(m.id), createdAt: iso(m.created_at), conversation: convRef(m.conversation_id), direction: m.direction };
      if (text) rec.text = text;
      if (attachment) rec.attachments = [attachment];
      writer.write(rec);
    }
  }
  if (msgTotal - msgSeen > 0) report.skip("сообщение диалога, который не перенесён", msgTotal - msgSeen);

  // ─── звонки ────────────────────────────────────────────────────────────────

  for (const c of calls) {
    const conv = callConv.get(c.id);
    if (!conv) continue;
    const rec: BundleRecord = { kind: "call", externalRef: ref(c.id), createdAt: iso(c.started_at), conversation: convRef(conv), direction: c.direction, durationSec: Math.min(Math.max(0, c.duration_sec ?? 0), 86400) };
    const m = member(c.staff_id);
    if (m) rec.member = m;
    writer.write(rec);
    report.add(`звонки: ${c.status}`);
  }

  // ─── заказы ────────────────────────────────────────────────────────────────

  const eventsByOrder = new Map<string, Row[]>();
  for (const e of orderEvents) {
    if (!eventsByOrder.has(e.order_id)) eventsByOrder.set(e.order_id, []);
    eventsByOrder.get(e.order_id)!.push(e);
  }
  const dealOfOrder = new Map<string, string>();
  for (const d of deals) if (d.order_id && !dealOfOrder.has(d.order_id)) dealOfOrder.set(d.order_id, d.id);
  const statuses = new Set<string>();
  for (const o of orders) {
    const history = orderHistory(o.created_at, (eventsByOrder.get(o.id) ?? []).map((e) => ({ status: e.status && orderStatusCode(e.status), at: e.created_at })), orderStatusCode(o.status), o.updated_at);
    const rec: BundleRecord = {
      kind: "order",
      externalRef: ref(o.id),
      createdAt: iso(o.created_at),
      updatedAt: iso(o.updated_at),
      contact: ref(orderContact.get(o.id)!),
      number: o.number,
      total: tiyn(Math.max(0, o.amount + o.prepaid_amount)),
      status: orderStatusCode(o.status),
    };
    const deal = dealOfOrder.get(o.id);
    if (deal) rec.deal = ref(deal);
    const owner = member(o.assignee_id);
    if (owner) rec.owner = owner;
    if (history) rec.history = history;
    const delivery = custom("order", {
      recipient_name: clip(o.contact_name),
      recipient_phone: toE164(o.contact_phone),
      delivery_method: deliveryIds.includes(o.delivery_method) ? o.delivery_method : undefined,
      city: clip(o.city),
      address: o.address,
      postal_code: o.postal_code,
      delivery_country: o.delivery_country,
      desired_date: o.desired_date,
      track: o.tracking_number,
      gift_note: o.gift_note,
      customer_comment: o.customer_comment,
    });
    if (delivery) rec.custom = delivery;
    for (const h of history ?? []) statuses.add(h.status);
    statuses.add(orderStatusCode(o.status));
    writer.write(rec);
  }
  report.info.set("заказы: коды статусов (завести в Sauda до импорта)", [...statuses].sort().join(", "));

  // ─── платежи и возвраты ────────────────────────────────────────────────────

  await checkKeys([...receipts.map((r) => r.storage_key), ...orderPayments.filter((p) => p.receipt_storage_key).map((p) => p.receipt_storage_key)]);
  const receiptOf = new Map<string, string>();
  for (const r of receipts) if (!receiptOf.has(r.payment_id)) receiptOf.set(r.payment_id, r.storage_key);
  report.add("чеки сделок: всего", receiptsTotal[0].n);
  report.add("чеки сделок: без платежа (не переносятся)", receiptsTotal[0].n - receiptsTotal[0].linked);

  type Paid = { id: string; amount: number; paidAt: Date };
  const paidRows = new Map<string, Paid>();
  const payment = (o: { id: string; target: "deal" | "order"; record: string; amount: number; paidAt: Date; createdAt: Date; form: string | null; method: string; receiptKey?: string | null }): Paid | null => {
    if (o.amount <= 0) {
      report.skip("платёж с нулевой суммой");
      return null;
    }
    if (o.paidAt.getTime() > NOW.getTime()) {
      report.skip("платёж с датой в будущем");
      return null;
    }
    const payForm = payFormOf(o.form, o.method);
    const rec: BundleRecord = { kind: "payment", externalRef: ref(o.id), createdAt: iso(o.createdAt), amount: tiyn(o.amount), target: o.target, record: ref(o.record), paidAt: iso(o.paidAt), payForm };
    if (o.receiptKey) {
      const f = fileOf(o.receiptKey);
      if (f) rec.receipt = f;
      report.add(f ? "чеки: перенесены" : "чеки: не перенесены (нет файла или без --attachments presign)");
    }
    writer.write(rec);
    report.payment(o.paidAt, o.amount, o.form, payForm);
    report.add(`платежи: ${o.target} / ${o.method}`);
    const p = { id: o.id, amount: o.amount, paidAt: o.paidAt };
    paidRows.set(o.id, p);
    return p;
  };
  const refund = (part: { id: string; paymentId: string; amount: number }, at: Date, note: string | null, receiptKey?: string | null) => {
    const rec: BundleRecord = { kind: "refund", externalRef: ref(part.id), createdAt: iso(at.getTime() > NOW.getTime() ? NOW : at), amount: tiyn(part.amount), payment: ref(part.paymentId), reason: clip(note) ?? "Возврат" };
    const f = receiptKey ? fileOf(receiptKey) : null;
    if (f) rec.receipt = f;
    writer.write(rec);
    report.refund(paidRows.get(part.paymentId)!.paidAt, part.amount);
  };

  // Деньги сделок (crm_payments): форма — платежа, пусто — своё поле сделки «Форма оплаты».
  const dealPaid = new Map<string, Paid[]>();
  for (const p of dealPayments.filter((x) => x.kind !== "refund")) {
    const deal = dealById.get(p.deal_id);
    const paid = payment({ id: p.id, target: "deal", record: p.deal_id, amount: p.amount, paidAt: p.paid_at, createdAt: p.created_at, form: p.pay_form ?? deal?.custom_fields?.pay_form ?? null, method: p.method, receiptKey: receiptOf.get(p.id) });
    if (paid) dealPaid.set(p.deal_id, [...(dealPaid.get(p.deal_id) ?? []), paid]);
  }
  // Деньги заказов (order_payments): отменённые руководителем не переносим.
  const orderPaid = new Map<string, Paid[]>();
  for (const p of orderPayments.filter((x) => x.kind === "payment")) {
    if (p.voided_at) {
      report.skip("платёж заказа отменён руководителем");
      continue;
    }
    const paid = payment({ id: p.id, target: "order", record: p.order_id, amount: p.amount, paidAt: p.paid_at, createdAt: p.created_at, form: p.pay_form, method: p.method, receiptKey: p.receipt_storage_key });
    if (paid) orderPaid.set(p.order_id, [...(orderPaid.get(p.order_id) ?? []), paid]);
  }
  // Оплаченный заказ, деньги которого не записаны в журнал (оплаты до order_payments): поступление на недостающую сумму
  // в день оплаты заказа, id — id заказа.
  for (const o of orders) {
    if (!o.paid_at || o.status === "cancelled" || o.amount <= 0) continue;
    const got = (orderPaid.get(o.id) ?? []).reduce((s, p) => s + p.amount, 0);
    if (got >= o.amount) continue;
    const paid = payment({ id: o.id, target: "order", record: o.id, amount: o.amount - got, paidAt: o.paid_at, createdAt: o.paid_at, form: null, method: o.payment_provider === "kaspi" ? "kaspi" : o.payment_provider === "cloudpayments" ? "cloudpayments" : "manual" });
    if (paid) {
      orderPaid.set(o.id, [...(orderPaid.get(o.id) ?? []), paid]);
      report.add("платежи: досчитаны по оплаченным заказам без журнала");
      report.add("платежи: досчитано, ₸", paid.amount);
    }
  }
  // Почему деньги пакета расходятся с выручкой MyBooks: выручка заказа — orders.amount в день оплаты заказа, а пакет несёт
  // поступления журнала. Разница — оплата частями неоплаченных заказов, переплата сверх суммы, деньги отменённых заказов.
  for (const o of orders) {
    const got = (orderPaid.get(o.id) ?? []).reduce((s, p) => s + p.amount, 0);
    if (!got) continue;
    if (o.status === "cancelled") report.add("сверка: поступления по отменённым заказам, ₸ (в выручке MyBooks нет)", got);
    else if (!o.paid_at) report.add("сверка: поступления по ещё не оплаченным заказам, ₸ (в выручке MyBooks нет)", got);
    else if (got > o.amount) report.add("сверка: получено сверх суммы заказа, ₸ (в выручке MyBooks нет)", got - o.amount);
  }
  // Возвраты: к платежам той же сделки / того же заказа.
  const refundGroups: { kind: string; rows: Row[]; paid: Map<string, Paid[]>; key: string }[] = [
    { kind: "deal", rows: dealPayments.filter((x) => x.kind === "refund"), paid: dealPaid, key: "deal_id" },
    { kind: "order", rows: orderPayments.filter((x) => x.kind === "refund"), paid: orderPaid, key: "order_id" },
  ];
  for (const g of refundGroups) {
    const byRecord = new Map<string, Row[]>();
    for (const r of g.rows) {
      if (r.voided_at) {
        report.skip("возврат заказа отменён руководителем");
        continue;
      }
      byRecord.set(r[g.key], [...(byRecord.get(r[g.key]) ?? []), r]);
    }
    for (const [recordId, rows] of byRecord) {
      const { parts, unallocated } = allocateRefunds(g.paid.get(recordId) ?? [], rows.map((r) => ({ id: r.id, amount: r.amount, at: r.paid_at })));
      for (const part of parts) {
        const row = rows.find((r) => r.id === part.refundId)!;
        refund(part, row.paid_at, row.note, row.receipt_storage_key);
      }
      for (const u of unallocated) {
        report.skip(`возврат больше оплаченного (${g.kind}), ₸`, u.amount);
        report.skip(`возврат больше оплаченного (${g.kind}), строк`);
      }
    }
  }

  // Выручка MyBooks по дням — для справки рядом с ожидаемой в Sauda.
  for (const r of await q("select at, amount from revenue_events where at is not null")) report.revenue(dayKey(r.at, OFFSET), Number(r.amount));

  writer.flush();

  // ─── вручную: автоматизации, шаблоны, ссылки, стоп-лист, товары, роли ─────

  const autos = await q("select * from crm_automations order by created_at, id");
  const boards = await q("select id, name from crm_boards");
  const columns = await q("select id, name from crm_board_columns");
  const names = {
    stages: new Map(stages.map((s) => [s.id, s.name] as [string, string])),
    users: staffNames,
    boards: new Map(boards.map((b) => [b.id, b.name] as [string, string])),
    columns: new Map(columns.map((c) => [c.id, c.name] as [string, string])),
  };
  writeFileSync(
    path.join(OUT, "manual", "automations.md"),
    describeAutomations(autos.map((a): AutomationRow => ({ id: a.id, name: a.name, trigger: a.trigger, conditions: a.conditions, actions: a.actions, active: a.active, runs: a.runs, lastRunAt: a.last_run_at })), names),
  );
  const templates = await q("select title, text, owner_id from crm_templates order by owner_id nulls first, position, created_at");
  writeFileSync(
    path.join(OUT, "manual", "templates.md"),
    ["# Шаблоны ответов MyBooks", "", ...templates.map((t) => `## ${t.title}${t.owner_id ? ` (личный: ${staffNames.get(t.owner_id) ?? "сотрудник"})` : ""}\n\n${t.text}\n`)].join("\n"),
  );
  const links = await q("select slug, name, kind, target_path, wa_text, utm_source, utm_medium, utm_campaign, utm_content, clicks, archived from crm_links order by created_at");
  writeFileSync(path.join(OUT, "manual", "links.json"), JSON.stringify(links, null, 2) + "\n");
  const blocklist = await q("select value, reason, note, created_at from crm_blocklist order by created_at");
  writeFileSync(path.join(OUT, "manual", "blocklist.json"), JSON.stringify(blocklist, null, 2) + "\n");
  const products = await q("select id, name, description, price, currency, retailer_id, url, hidden from wa_catalog_products order by position");
  writeFileSync(path.join(OUT, "manual", "products.json"), JSON.stringify(products, null, 2) + "\n");
  const roles = await q("select r.key, r.name, r.scope, r.permissions, r.pipelines, array_remove(array_agg(u.email order by u.email), null) as staff from crm_roles r left join users u on u.crm_role_id = r.id and u.role = 'admin' group by r.id order by r.name");
  const owners = staff.filter((s) => !s.role_key && !s.role_name).map((s) => s.email);
  writeFileSync(path.join(OUT, "manual", "roles.json"), JSON.stringify({ fullAccessWithoutRole: owners, roles }, null, 2) + "\n");

  // ─── отчёт и опись ────────────────────────────────────────────────────────

  const gaps = [
    `Форма оплаты: в формате 4 формы (cash, card, bank_transfer, other); формы MyBooks Kaspi Gold → card, Kaspi Рассрочка и Kaspi Red → other, Перевод → bank_transfer, Наличные → cash. Нет метки способа (Kaspi Gold/Red/Рассрочка, онлайн Kaspi/CloudPayments), комиссии банка с платежа и отметки «проверено руководителем» — запрос: справочник способов оплаты организации и комиссия у поступления.`,
    "Теги, источник и UTM контакта и сделки — в формате нет; перенесены своими полями tags, source, utm, first_touch. Запрос: теги и источник в строках contact/deal.",
    `История ответственных сделки (${assigneeHist[0].n} смен) — в формате только текущий owner. Запрос: журнал смен ответственного как у этапов.`,
    `Задачи: тип (звонок/написать/встреча), описание, результат (${tasksWithResult} задач), кто выполнил, приоритет, доска — нет полей.`,
    "Сообщения: нет автора (сотрудник, бот, правило), статуса доставки, цитаты-ответа, правок; внутренние заметки чата перенесены заметками сделки/контакта.",
    "Звонки: нет статуса (пропущен, занято, ошибка) и записи разговора — только направление и длительность.",
    "Заказы: только сумма, статус и история; состав (тариф, количество, допы, доставка, адрес, трек) и комментарии order_events без статуса не переносятся.",
    "Шаблоны ответов, рекламные ссылки, стоп-лист «не писать», товары каталога WhatsApp, роли и права — видов строк нет; выгружены в manual/ для ручного заведения.",
    "Вложения: формат принимает fileId (загрузка через files сейчас только из кабинета) или HTTPS-адрес. Файлы бакета (store:, чеки) идут подписанными ссылками на 7 дней; файлы шлюза WhatsApp лежат только на диске сервера и по решению владельца (17.12) не переносятся — сообщения идут текстом или меткой. Запрос: загрузка файлов пакета по ключу API.",
    "Этапы: нет цвета, порядка и подсказки/задачи этапа; чат с сайта ложится только диалогом по телефону; счета (deal_invoices, payment_invoices) — видов нет, оплаченные пришли поступлениями.",
    "Чек: один на поступление; дополнительные чеки платежа и чеки без платежа не переносятся.",
    "Возврат в Sauda вычитается в день исходной оплаты, в MyBooks — в день возврата: суммы по дням с возвратами расходятся с MyBooks на сумму возврата (колонка «Sauda ожидается» уже учитывает правило Sauda).",
  ];
  const json = report.toJSON(writer.counts, writer.parts, gaps);
  writeFileSync(path.join(OUT, "report.json"), JSON.stringify(json, null, 2) + "\n");
  writeFileSync(path.join(OUT, "report.md"), renderMarkdown(json, { generatedAt: iso(NOW), snapshot: `${snap.db}, миграций ${snap.migrations}, снимок ${iso(snap.at)}` }));
  writeFileSync(path.join(OUT, "money-by-day.csv"), renderCsv(json));
  const manifest = {
    format: "sauda import-bundle API-011",
    source: "mybooks",
    generatedAt: iso(NOW),
    options: { attachments: opt.attachments, presignTtlSec: s3cfg ? PRESIGN_TTL : null, gowaMediaUrl: !!opt["gowa-media-url"], utcOffset: OFFSET, skipSystemNotes: opt["skip-system-notes"] },
    parts: writer.parts.map((p) => ({ ...p, sha256: createHash("sha256").update(readFileSync(path.join(OUT, p.file))).digest("hex") })),
    counts: json.counts,
  };
  writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  console.log(`Готово: ${OUT}`);
  console.log(Object.entries(json.counts).map(([k, v]) => `${k} ${v}`).join(", "));
  console.log(`Частей: ${writer.parts.length}. Отчёт: report.md, деньги по дням: money-by-day.csv, вручную: manual/`);
} finally {
  await client.query("ROLLBACK").catch(() => undefined);
  await client.end();
}
