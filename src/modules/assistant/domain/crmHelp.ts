/**
 * Помощник сотрудника в ⌘K (как «Амма» в amoCRM, но только читает): отвечает по-русски, где в CRM что сделать, и даёт
 * ссылки — на страницы, которые сотрудник видит (их присылает палитра из карты меню), и на сделки с фильтром («без
 * задачи у Индиры»). Ничего не меняет. Ссылку вне присланных страниц сервер выбрасывает.
 */
export interface CrmHelpPage {
  href: string;
  label: string;
  keywords?: string;
}

export interface CrmHelpAnswer {
  answer: string;
  links: { label: string; href: string }[];
}

export const CRM_HELP_LIMITS = { question: 300, pages: 80, links: 3 } as const;

/** Как устроена CRM — то, чего нет в названиях страниц. Коротко: модель отвечает по этому, не выдумывая. */
const HOW_TO = [
  "Сделка: карточка /admin/deals/<id>. Слева — сумма, «Принять оплату», следующий шаг, этапы, вкладки «Основное / Оплата / Детали»; справа — переписка с событиями сделки, задачи, история.",
  "Оплата и договорённость (цена, тариф, тираж N экз., что бесплатно) — вкладка «Оплата» карточки сделки; там же счёт Kaspi из чата и приём платежа.",
  "Следующий шаг — задача в сделке; «Следующего шага нет» в шапке сделки ставит задачу одной кнопкой срока.",
  "Этап сделки меняют в линейке этапов в шапке карточки или перетаскиванием на доске «Сделки». Многое двигается само: «Порядок в воронке» и ИИ.",
  "Задача и подсказка при входе в этап, порядок этапов, свёрнутые колонки — «Настройки» → «Этапы воронки» → «Работа на этапе».",
  "Ожидаемая сумма «≈» — цена, которую назвали клиенту в переписке (ИИ); бюджет сделки задают во вкладке «Детали».",
  "Неразобранные заявки (новые номера) принимают или отклоняют на доске сделок, фильтр «Неразобранные».",
  "Шаблоны ответов — в поле ввода чата через «/»; свои и общие — «Шаблоны ответов» в настройках.",
  "Дубли сделок — меню «…» на странице «Сделки» → «Дубли сделок».",
];

/** Справочники фильтров сделок — те же, что у страницы «Сделки» (их передаёт вызывающий: модуль не знает отчётов). */
export interface CrmHelpFilters {
  sorts: Record<string, string>;
  lists: Record<string, { label: string }>;
}

/** Параметры адреса /admin/deals. */
function dealParams(staff: { id: string; name: string }[], stages: { id: string; name: string }[], f: CrmHelpFilters) {
  return [
    "Ссылки на сделки с фильтром: /admin/deals?… (view=list — списком, без него — доской). Параметры:",
    "mine=1 — мои; a=<id сотрудника> — сотрудника; a=none — неразобранные;",
    "task=none — без задачи; task=overdue — просрочена задача; stale=7 — стоят на этапе больше 7 дней;",
    `st=<id этапа> — этап; paid=yes|no — есть ли оплата; tag=<тег>; q=<имя, телефон или номер>;`,
    `sort=${Object.entries(f.sorts).map(([k, v]) => `${k} (${v.toLowerCase()})`).join(", ")};`,
    `list=${Object.entries(f.lists).map(([k, v]) => `${k} («${v.label}»)`).join(", ")};`,
    `from=ГГГГ-ММ-ДД и to=ГГГГ-ММ-ДД — период по дате создания (df=closed — закрытия, df=stage — смены этапа).`,
    staff.length ? `Сотрудники: ${staff.map((s) => `${s.name} — ${s.id}`).join("; ")}.` : "",
    stages.length ? `Этапы основной воронки: ${stages.map((s) => `${s.name} — ${s.id}`).join("; ")}.` : "",
  ].filter(Boolean);
}

export function crmHelpPrompt(input: { pages: CrmHelpPage[]; staff: { id: string; name: string }[]; stages: { id: string; name: string }[]; filters: CrmHelpFilters; today: string }): string {
  return [
    "Ты — помощник сотрудника в CRM магазина персональных книг-подарков MyBooks. Сегодня " + input.today + ". Отвечай только JSON по схеме.",
    "answer — по-русски, 1–4 коротких предложения: где в CRM это сделать или какой список открыть. Только по фактам ниже; не знаешь — так и скажи.",
    "Ты ничего не меняешь в CRM и не отправляешь клиентам — только подсказываешь и даёшь ссылки.",
    `links — до ${CRM_HELP_LIMITS.links} ссылок: { label — короткая подпись, href — путь, начинающийся с /admin }. Только страницы из списка ниже (можно с параметрами).`,
    "Страницы, которые видит сотрудник:",
    ...input.pages.map((p) => `- ${p.label}: ${p.href}${p.keywords ? ` (${p.keywords})` : ""}`),
    "Как устроена CRM:",
    ...HOW_TO.map((x) => `- ${x}`),
    ...dealParams(input.staff, input.stages, input.filters),
  ].join("\n");
}

export const crmHelpSchema = {
  type: "object",
  properties: {
    answer: { type: "string" },
    links: { type: "array", items: { type: "object", properties: { label: { type: "string" }, href: { type: "string" } }, required: ["label", "href"], additionalProperties: false } },
  },
  required: ["answer", "links"],
  additionalProperties: false,
} as const;

const pathOf = (href: string) => href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";

/** Ответ модели → текст и ссылки: только пути страниц из списка (и карточки сделок), без чужих адресов и протоколов. */
export function normalizeCrmHelp(raw: unknown, pages: CrmHelpPage[]): CrmHelpAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const answer = typeof r.answer === "string" ? r.answer.replace(/\s+/g, " ").trim().slice(0, 600) : "";
  if (!answer) return null;
  const allowed = new Set(pages.map((p) => pathOf(p.href)));
  const links = (Array.isArray(r.links) ? r.links : [])
    .map((l) => (l && typeof l === "object" ? (l as Record<string, unknown>) : {}))
    .map((l) => ({ label: typeof l.label === "string" ? l.label.trim().slice(0, 60) : "", href: typeof l.href === "string" ? l.href.trim() : "" }))
    .filter((l) => l.label && /^\/admin(\/|\?|$)/.test(l.href) && !l.href.includes("//") && (allowed.has(pathOf(l.href)) || /^\/admin\/deals\/[0-9a-f-]{36}$/.test(pathOf(l.href))))
    .slice(0, CRM_HELP_LIMITS.links);
  return { answer, links };
}
