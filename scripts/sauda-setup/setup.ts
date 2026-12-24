// Настройка организации MyBooks в Sauda: воронки и этапы, свои поля, статусы заказов, товары-тарифы, шаблоны, черновики
// сценариев, подписка вебхука моста. Повторный запуск ничего не дублирует: сравнивает и доводит недостающее.
// MyBooks читается одной транзакцией READ ONLY, Sauda — API по сессии владельца (переменные окружения). Подробно — README.md.
//
//   SAUDA_API_URL=… SAUDA_ORG_ID=… SAUDA_SESSION=… npm run sauda:setup -- --bundle <папка пакета> --out <папка отчёта> [--dry-run]
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import pg from "pg";
import { applyCatalog, getPlans, type CatalogOverrides } from "@/config/site";
import { common as kkCommon } from "@/i18n/messages/kk/common";
import { common as ruCommon } from "@/i18n/messages/ru/common";
import { planNameIn } from "@/i18n/plan-texts-core";
import { ORDER_STATUSES } from "../sauda-export/map";
import { insideGit } from "../sauda-export/paths";
import { configFromEnv, SaudaApi, SaudaError } from "./api";
import {
  BRIDGE_DEAL_KEYS,
  CABINET_TAG,
  CABINET_TEMPLATE,
  dealCustomMapping,
  desiredFields,
  desiredOrderStatuses,
  desiredPipelines,
  desiredProducts,
  desiredTemplates,
  withLiveOptions,
  type LiveListField,
  LOST_REASON,
  PROVISION_PATH,
  TRACK_TEMPLATE,
  WEBHOOK_PATH,
  webhookEventTypes,
  type BundleDict,
  type DeliveryOption,
  type StageDetail,
  type Tariff,
  type TemplateRow,
} from "./desired";
import { byName, mergedOptions, planFields, planOrderStatuses, planPipelines, planProducts, type CurrentField, type CurrentOrderStatus, type CurrentPipeline, type CurrentProduct } from "./reconcile";
import { BUILT_IN, replacements, type RuleRow } from "./replacements";
import { scenarios } from "./scenarios";
import { SetupReport } from "./report";

const { values: opt } = parseArgs({
  options: {
    bundle: { type: "string" },
    out: { type: "string" },
    "database-url": { type: "string" },
    "mybooks-url": { type: "string", default: "https://api.mybooks.kz" },
    "dry-run": { type: "boolean", default: false },
    "skip-webhook": { type: "boolean", default: false },
  },
});

const expand = (p: string) => path.resolve(p.replace(/^~(?=$|\/)/, os.homedir()));
if (!opt.bundle || !opt.out) throw new Error("Нужны --bundle <папка пакета выгрузки> и --out <папка отчёта>");
const BUNDLE = expand(opt.bundle);
const OUT = expand(opt.out);
if (insideGit(OUT)) throw new Error("Папка отчёта — вне репозиториев (в отчёте названия шаблонов сотрудников, а при создании вебхука — его секрет)");
const MYBOOKS = opt["mybooks-url"]!.replace(/\/$/, "");
if (!/^https:\/\//.test(MYBOOKS)) throw new Error("--mybooks-url: https-адрес API MyBooks");
const DB = opt["database-url"] ?? process.env.DATABASE_URL;
if (!DB) throw new Error("Нет DATABASE_URL (или --database-url)");
const DRY = !!opt["dry-run"];
const api = new SaudaApi(configFromEnv(process.env, DRY));
const report = new SetupReport(DRY);

// ─── пакет выгрузки ──────────────────────────────────────────────────────────

function readBundle(dir: string): BundleDict {
  const parts = readdirSync(dir).filter((f) => /^part-\d+\.ndjson$/.test(f)).sort();
  if (!parts.length) throw new Error(`В ${dir} нет частей пакета part-*.ndjson`);
  const out: BundleDict = { pipelines: [], stages: [], fields: [] };
  for (const f of parts) {
    for (const line of readFileSync(path.join(dir, f), "utf8").split("\n")) {
      if (line.startsWith('{"kind":"pipeline"')) {
        const r = JSON.parse(line);
        out.pipelines.push({ id: r.externalRef.id, name: r.name });
      } else if (line.startsWith('{"kind":"stage"')) {
        const r = JSON.parse(line);
        out.stages.push({ id: r.externalRef.id, pipelineId: r.pipeline.id, name: r.name, type: r.type });
      } else if (line.startsWith('{"kind":"field"')) {
        const r = JSON.parse(line);
        out.fields.push({ entity: r.entity, key: r.key, labelRu: r.labelRu, labelKk: r.labelKk, type: r.type, options: r.options, service: r.externalRef?.id === `${r.entity}.${r.key}` });
      }
    }
  }
  if (!out.pipelines.length) throw new Error("В пакете нет воронок — это точно пакет scripts/sauda-export?");
  return out;
}
const bundle = readBundle(BUNDLE);

// ─── MyBooks (только чтение) ─────────────────────────────────────────────────

const db = new pg.Client({ connectionString: DB, application_name: "sauda-setup" });
await db.connect();
let details: StageDetail[];
let templateRows: TemplateRow[];
let rules: RuleRow[];
let catalogRaw: string | null;
let liveLists: LiveListField[];
try {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  details = (await db.query("select id, color, hint, task_title, task_days, milestone from crm_stages")).rows.map((r) => ({ id: r.id, color: r.color, hint: r.hint, taskTitle: r.task_title, taskDays: r.task_days, milestone: r.milestone }));
  templateRows = (await db.query("select title, text, owner_id is null as shared from crm_templates order by position, created_at, id")).rows;
  rules = (await db.query("select trigger, actions, active from crm_automations order by active desc, created_at, id")).rows;
  catalogRaw = (await db.query("select value from crm_settings where key = 'catalog.overrides'")).rows[0]?.value ?? null;
  liveLists = (await db.query("select entity, key, coalesce(options, '{}') as options from crm_fields where type = 'select'")).rows;
} finally {
  await db.query("ROLLBACK").catch(() => {});
  await db.end();
}

// Тарифы — действующий каталог MyBooks: заводские значения + цены владельца из «Цен и тарифов» (catalog.overrides).
applyCatalog(catalogRaw ? (JSON.parse(catalogRaw) as CatalogOverrides) : null);
const tariffs: Tariff[] = getPlans().map((p) => ({
  id: p.id,
  nameRu: planNameIn({ common: ruCommon }, p.id, "ru"),
  nameKk: planNameIn({ common: kkCommon }, p.id, "kk"),
  price: p.price,
  hidden: !!p.hidden,
}));
const delivery: DeliveryOption[] = (["courier", "post", "postomat", "pickup", "abroad"] as const).map((id) => ({ id, nameRu: ruCommon.delivery[id].name, nameKk: kkCommon.delivery[id].name }));

// ─── как должно быть ─────────────────────────────────────────────────────────

const wantPipelines = desiredPipelines(bundle, details);
const wantFields = withLiveOptions(desiredFields(bundle, tariffs, delivery), liveLists);
const wantStatuses = desiredOrderStatuses();
const wantProducts = desiredProducts(tariffs);
const wantTemplates = desiredTemplates(templateRows);

/** Шаг: запись в Sauda с отметкой в отчёте; ошибка записывается и не останавливает остальные шаги. */
async function step<T>(section: string, what: string, action: string, fn: () => Promise<T>): Promise<T | null> {
  if (DRY) {
    report.add(section, `будет: ${action}`, what);
    return null;
  }
  try {
    const r = await fn();
    report.add(section, action, what);
    return r;
  } catch (e) {
    if (e instanceof SaudaError && e.code.startsWith("plan.")) {
      const d = (e.details ?? {}) as { key?: string; upgradeTo?: string; plan?: string };
      planNeeds.add(`${d.key ?? e.code}${d.upgradeTo ? ` → тариф не ниже «${d.upgradeTo}»` : ""}${d.plan ? ` (сейчас «${d.plan}»)` : ""}`);
    }
    report.add(section, "ошибка", what, e instanceof SaudaError ? `${e.status} ${e.code}${e.details ? " " + JSON.stringify(e.details) : ""}` : String(e));
    return null;
  }
}
/** Упоры в тариф организации: что именно не дал тариф и какой нужен. */
const planNeeds = new Set<string>();

// ─── 1. свои поля (до шаблонов: шаблон трека ссылается на поле заказа) ─────

const fieldsNow = await api.list<CurrentField>("/custom-fields?includeArchived=true");
const fieldIds = new Map<string, string>();
for (const p of planFields(wantFields, fieldsNow)) {
  const what = `${p.desired.entity}.${p.desired.key} — «${p.desired.labelRu}» (${p.desired.type})`;
  if (p.id) fieldIds.set(`${p.desired.entity}.${p.desired.key}`, p.id);
  if (p.action === "exists") report.add("Свои поля", "уже есть", what);
  else if (p.action === "conflict") report.add("Свои поля", "конфликт", what, p.reason);
  else if (p.action === "add_options") {
    await step("Свои поля", what, `дописаны варианты: ${p.addOptions!.map((o) => o.value).join(", ")}`, () =>
      api.patch(`/custom-fields/${p.id}`, { options: mergedOptions(p.current!.options, p.addOptions!) }, p.current!.version),
    );
  } else {
    const d = p.desired;
    const r = await step("Свои поля", what, "создано", () =>
      api.post<{ id: string }>("/custom-fields", { entity: d.entity, key: d.key, labelRu: d.labelRu, ...(d.labelKk ? { labelKk: d.labelKk } : {}), type: d.type, ...(d.options ? { options: d.options } : {}) }),
    );
    if (r) fieldIds.set(`${d.entity}.${d.key}`, r.id);
  }
}

// ─── 2. воронки и этапы ──────────────────────────────────────────────────────

const pipelinesNow = await api.list<CurrentPipeline>("/pipelines");
const stageIds = new Map<string, string>(); // этап MyBooks → этап Sauda
const pipelineIds = new Map<string, string>(); // воронка MyBooks → воронка Sauda
const stageInput = (s: (typeof wantPipelines)[number]["stages"][number]) => ({
  name: s.name,
  kind: s.kind,
  ...(s.color ? { color: s.color } : {}),
  ...(s.hint ? { hint: s.hint } : {}),
  ...(s.taskTitle ? { taskTitle: s.taskTitle, ...(s.taskDueValue ? { taskDueValue: s.taskDueValue, taskDueUnit: "days", taskDueMode: "calendar" } : {}) } : {}),
});
for (const p of planPipelines(wantPipelines, pipelinesNow)) {
  const what = `«${p.desired.name}»`;
  if (p.action === "conflict") {
    report.add("Воронки", "конфликт", what, p.reason);
    continue;
  }
  if (p.action === "create") {
    const r = await step("Воронки", `${what}, этапов ${p.desired.stages.length}`, "создана", () =>
      api.post<CurrentPipeline>("/pipelines", { name: p.desired.name, kind: "sales", stages: p.desired.stages.map(stageInput) }),
    );
    if (r) {
      pipelineIds.set(p.desired.ref, r.id);
      for (const s of p.desired.stages) {
        const hit = r.stages.find((c) => c.name.trim().toLowerCase() === s.name.trim().toLowerCase());
        if (hit) stageIds.set(s.ref, hit.id);
      }
    }
    continue;
  }
  pipelineIds.set(p.desired.ref, p.id!);
  report.add("Воронки", "уже есть", what);
  for (const s of p.stages) {
    const sw = `${what} → «${s.desired.name}» (${s.desired.kind})`;
    if (s.id) stageIds.set(s.desired.ref, s.id);
    if (s.action === "exists") report.add("Этапы", "уже есть", sw);
    else if (s.action === "conflict") report.add("Этапы", "конфликт", sw, s.reason);
    else {
      const r = await step("Этапы", sw, "создан", () => api.post<{ id: string }>(`/pipelines/${p.id}/stages`, stageInput(s.desired)));
      if (r) stageIds.set(s.desired.ref, r.id);
    }
  }
}

// ─── 3. причина отказа для сделок, закрытых в MyBooks ───────────────────────

const reasonsNow = await api.list<{ id: string; name: string; archivedAt?: string | null }>("/lost-reasons?includeArchived=true");
let lostReasonId = byName(reasonsNow).get(LOST_REASON.toLowerCase())?.id ?? null;
if (lostReasonId) report.add("Причины отказа", "уже есть", `«${LOST_REASON}»`);
else lostReasonId = (await step("Причины отказа", `«${LOST_REASON}»`, "создана", () => api.post<{ id: string }>("/lost-reasons", { name: LOST_REASON })))?.id ?? null;

// ─── 3а. тег «завести кабинет» (по нему мост вызывает provision) ────────────

const tagsNow = await api.list<{ id: string; name: string }>("/tags?entityType=deal");
let cabinetTagId = byName(tagsNow).get(CABINET_TAG.toLowerCase())?.id ?? null;
if (cabinetTagId) report.add("Теги", "уже есть", `«${CABINET_TAG}»`);
else cabinetTagId = (await step("Теги", `«${CABINET_TAG}»`, "создан", () => api.post<{ id: string }>("/tags", { name: CABINET_TAG, entityTypes: ["deal"] })))?.id ?? null;

// ─── 4. статусы заказов ──────────────────────────────────────────────────────

const statusesNow = await api.list<CurrentOrderStatus>("/order-statuses?includeArchived=true");
for (const s of planOrderStatuses(wantStatuses, statusesNow)) {
  const what = `${s.desired.code} — «${s.desired.name}» (${s.desired.kind})`;
  if (s.action === "exists") report.add("Статусы заказов", "уже есть", what);
  else if (s.action === "conflict") report.add("Статусы заказов", "конфликт", what, s.reason);
  else await step("Статусы заказов", what, "создан", () => api.post("/order-statuses", s.desired));
}

// ─── 5. товары-тарифы ────────────────────────────────────────────────────────

const productsNow = await api.list<CurrentProduct>("/products?includeArchived=true");
const productIds = new Map<string, string>();
for (const p of planProducts(wantProducts, productsNow)) {
  const what = `${p.desired.sku} — «${p.desired.name}», ${(p.desired.price / 100).toLocaleString("ru-RU")} ₸${p.desired.isActive ? "" : ", скрыт"}`;
  if (p.id) productIds.set(p.desired.planId, p.id);
  if (p.action === "exists") report.add("Товары-тарифы", "уже есть", what);
  else if (p.action === "update") await step("Товары-тарифы", what, `обновлено: ${Object.keys(p.patch!).join(", ")}`, () => api.patch(`/products/${p.id}`, p.patch, p.current!.version));
  else {
    const d = p.desired;
    const r = await step("Товары-тарифы", what, "создан", () => api.post<{ id: string }>("/products", { name: d.name, sku: d.sku, description: d.description, price: d.price, unit: "pcs", isActive: d.isActive }));
    if (r) productIds.set(d.planId, r.id);
  }
}

// ─── 6. шаблоны сообщений ────────────────────────────────────────────────────

const templatesNow = byName(await api.list<{ id: string; name: string }>("/message-templates"));
const templateIds = new Map<string, string>();
for (const t of wantTemplates) {
  const what = `«${t.name}» (${t.versions.map((v) => v.language).join("+")})`;
  const have = templatesNow.get(t.name.toLowerCase());
  if (have) {
    templateIds.set(t.name, have.id);
    report.add("Шаблоны", "уже есть", what);
    continue;
  }
  const r = await step("Шаблоны", what, "создан", () => api.post<{ id: string }>("/message-templates", { name: t.name, group: t.group, versions: t.versions, shared: true }));
  if (r) templateIds.set(t.name, r.id);
  for (const n of t.notes) report.note("Шаблоны", `«${t.name}»: ${n}`);
}

// ─── 7. сценарии — только черновики ─────────────────────────────────────────

const ownPipelineIds = bundle.pipelines.map((p) => pipelineIds.get(p.id)).filter((x): x is string => !!x);
const orderCreatedStages = wantPipelines
  .map((p) => ({ pipelineId: pipelineIds.get(p.ref), stage: p.stages.find((s) => s.milestone === "order_created") }))
  .filter((x) => x.pipelineId && x.stage && stageIds.get(x.stage.ref))
  .map((x) => ({ pipelineId: x.pipelineId!, stageId: stageIds.get(x.stage!.ref)! }));
const wantScenarios = scenarios({ cabinetTagId, pipelineIds: ownPipelineIds, orderCreatedStages, trackTemplateId: templateIds.get(TRACK_TEMPLATE) ?? null });
/** Шаблон Sauda, из которого делается черновик: «О-1» (без привязок к объектам организации), иначе любой доступный без них. */
let baseTemplate: { id: string; version: number } | null = null;
async function draftBase() {
  if (baseTemplate) return baseTemplate;
  const list = await api.list<{ id: string; code: string; version: number; availableOnPlan?: boolean }>("/automation-templates");
  const pick = list.find((t) => t.code === "О-1" && t.availableOnPlan !== false) ?? list.find((t) => t.availableOnPlan !== false);
  if (!pick) throw new Error("нет доступного шаблона Sauda для черновика");
  return (baseTemplate = { id: pick.id, version: pick.version });
}
const automationsNow = byName(await api.list<{ id: string; title: string; state: string }>("/automations"));
for (const s of wantScenarios) {
  const have = automationsNow.get(s.title.toLowerCase());
  if (have) {
    report.add("Сценарии (черновики)", "уже есть", `«${s.title}» — состояние ${have.state}`);
    continue;
  }
  if (DRY) {
    report.add("Сценарии (черновики)", "будет: создан черновик", `«${s.title}»`);
    continue;
  }
  await step("Сценарии (черновики)", `«${s.title}»`, "создан черновик", async () => {
    // Пустой сценарий API Sauda не создаёт (маршрута createAutomation нет): черновик — из шаблона Sauda без привязок,
    // затем его название и граф заменяются нашими. Ключ повтора включает название — у сценариев разные черновики.
    const base = await draftBase();
    const draft = await api.post<{ id: string }>(`/automation-templates/${base.id}/drafts`, { templateVersion: base.version, bindings: [] }, s.title);
    const a = await api.get<{ id: string; version: number }>(`/automations/${draft.id}`);
    return api.patch<{ id: string; version: number; validation?: unknown }>(`/automations/${a.id}`, { title: s.title, graph: s.graph }, a.version);
  });
  for (const n of s.notes) report.note("Сценарии (черновики)", `«${s.title}»: ${n}`);
}

// Проверка Sauda (как перед публикацией) и чужие включённые сценарии, которые могут мешать логике MyBooks.
if (!DRY) {
  const ours = new Set(wantScenarios.map((x) => x.title.toLowerCase()));
  for (const a of await api.list<{ id: string; title: string; state: string }>("/automations")) {
    if (ours.has(a.title.toLowerCase())) {
      try {
        const v = await api.get<{ ok: boolean; errors?: { code: string; nodeId?: string }[] }>(`/automations/${a.id}/validation`);
        report.note("Сценарии (черновики)", `«${a.title}»: проверка Sauda — ${v.ok ? "можно публиковать" : (v.errors ?? []).map((e) => e.code + (e.nodeId ? ` (узел ${e.nodeId})` : "")).join(", ")}`);
      } catch (e) {
        report.note("Сценарии (черновики)", `«${a.title}»: проверка не прошла — ${e instanceof SaudaError ? e.code : String(e)}`);
      }
    } else if (a.state === "enabled") {
      report.note("Сценарии (черновики)", `в организации включён не MyBooks-сценарий «${a.title}» — проверить, не спорит ли он с MyBooks и мостом`);
    }
  }
}

// ─── 8. вебхук моста ─────────────────────────────────────────────────────────

const webhookUrl = MYBOOKS + WEBHOOK_PATH;
if (opt["skip-webhook"]) report.add("Вебхук", "пропущен (--skip-webhook)", webhookUrl);
else {
  try {
    const endpoints = await api.list<{ id: string; url: string; events?: { type: string }[] }>("/webhook-endpoints");
    const have = endpoints.find((e) => e.url === webhookUrl);
    const available = (await api.list<{ type: string }>("/webhook-events")).map((e) => e.type);
    const { types, missing } = webhookEventTypes(available);
    for (const m of missing) report.note("Вебхук", `события ${m} в этой Sauda нет — мост его не получит`);
    if (have) {
      const lacking = types.filter((t) => !(have.events ?? []).some((e) => e.type === t));
      if (lacking.length) report.add("Вебхук", "конфликт", webhookUrl, `в подписке нет событий: ${lacking.join(", ")} — добавить в настройках вебхука`);
      else report.add("Вебхук", "уже есть", webhookUrl);
    } else {
      const r = await step("Вебхук", `${webhookUrl}, событий ${types.length}`, "создан", () => api.post<Record<string, unknown>>("/webhook-endpoints", { url: webhookUrl, description: "Мост MyBooks", events: types.map((type) => ({ type })) }));
      const secret = r && findSecret(r);
      if (secret) {
        const dir = path.join(OUT, "secrets");
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        const file = path.join(dir, "webhook-secret.txt");
        writeFileSync(file, secret + "\n", { mode: 0o600 });
        chmodSync(file, 0o600);
        report.note("Вебхук", `секрет показан Sauda один раз и сохранён в ${file} (права 600): внести в MyBooks как sauda.webhookSecret и удалить файл`);
      }
    }
  } catch (e) {
    if (e instanceof SaudaError && e.code.startsWith("plan.")) planNeeds.add(`${e.code} (вебхук)`);
    report.add("Вебхук", "ошибка", webhookUrl, e instanceof SaudaError ? `${e.status} ${e.code} — подписку завести вручную (см. «Что сделать руками»)` : String(e));
  }
}

function findSecret(o: Record<string, unknown>): string | null {
  for (const [k, v] of Object.entries(o)) {
    if (/secret/i.test(k) && typeof v === "string" && v.length >= 16) return v;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const inner = findSecret(v as Record<string, unknown>);
      if (inner) return inner;
    }
  }
  return null;
}

// ─── отчёт ───────────────────────────────────────────────────────────────────

const mapping = {
  pipelineId: pipelineIds.get(bundle.pipelines[0]!.id) ?? null,
  stages: Object.fromEntries(bundle.stages.filter((s) => stageIds.has(s.id)).map((s) => [s.id, stageIds.get(s.id)!])),
  products: Object.fromEntries([...productIds]),
  lostReasonId,
  orderCustomFields: true,
  dealCustom: dealCustomMapping(bundle, BRIDGE_DEAL_KEYS),
  orderStatuses: Object.fromEntries(Object.entries(ORDER_STATUSES).map(([mybooks, s]) => [mybooks, s.code])),
  /** id тега «завести кабинет» — мост читает только этот ключ (parseMapping отбрасывает неизвестные). */
  provisionTagId: cabinetTagId,
  /** Для людей: название тега; мост его не читает. */
  provisionTagName: CABINET_TAG,
};
const manual = [
  ...(planNeeds.size ? [`Тариф организации не пустил часть настройки: ${[...planNeeds].join("; ")}. Поднять тариф (организации MyBooks нужен «business»: исходящие вебхуки моста, 33 своих поля, 3 воронки) и запустить скрипт ещё раз — он доделает недостающее.`] : []),
  `Ключ API для моста: Настройки → API → «Создать ключ» (Sauda спросит пароль — подтверждение действия). Название «Мост MyBooks», права: contacts.view, contacts.create, contacts.edit, deals.view, deals.create, deals.edit (в т. ч. снять тег), conversations.note (заметка «Кабинет MyBooks не заведён»), tasks.view, tasks.create, tasks.edit, tasks.complete_any, orders.view, orders.manage, payments.view, payments.create, invoices.create. Ключ → MyBooks sauda.apiKey, его id → sauda.apiKeyId.`,
  `Кабинет клиента: сценарии «MyBooks: первая оплата → кабинет» и «MyBooks: завести кабинет без оплаты» ставят сделке тег «${CABINET_TAG}»; мост по вебхуку deal.updated вызывает ${MYBOOKS + PROVISION_PATH} у себя, пишет поля «Кабинет клиента» и «Ссылка входа в кабинет» и снимает тег. Шаг «вызвать вебхук» в сценарий Sauda сейчас не ставится (зарезервирован редактором).`,
  `Сопоставление для моста: sauda.mapping = mapping.json из этой папки (воронка, пары этапов, статусы заказов, товары-тарифы, причина отказа, свои поля заказа, dealCustom, provisionTagId — тег кабинета). Трек мост пишет в поле заказа «track» (mapping.orderFields.track) — его подставляет шаблон «${TRACK_TEMPLATE}».`,
  `Шаблон «${CABINET_TEMPLATE}»: ссылку вставляет менеджер из поля «Кабинет клиента» — сценарий ставит ему задачу.`,
  `Сценарии — черновики: проверить и опубликовать в разделе «Сценарии» после включения моста (порядок включения — README моста).`,
];
mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, "mapping.json"), JSON.stringify(mapping, null, 2) + "\n");
const rep = report.render({ manual, replacements: replacements(rules), builtIn: BUILT_IN, writes: api.writes.length });
writeFileSync(path.join(OUT, "setup-report.md"), rep.markdown);
writeFileSync(path.join(OUT, "setup-report.json"), JSON.stringify(rep.json, null, 2) + "\n");
console.log(rep.summary);
console.log(`Отчёт: ${path.join(OUT, "setup-report.md")}; сопоставление для моста: ${path.join(OUT, "mapping.json")}`);
