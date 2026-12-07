import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { admin } from "@/i18n/admin";
import { messagesFor } from "@/i18n/messages";
import { alternates } from "@/i18n/seo";
import { localizePath, splitLocale } from "@/i18n/config";
import { landings } from "@/lib/content/landings";

/** Форма словаря: ключи, типы значений и длины массивов, без самих текстов. */
function shape(v: unknown, at = "", out: string[] = []): string[] {
  if (Array.isArray(v)) {
    out.push(`${at}[${v.length}]`);
    v.forEach((x, i) => shape(x, `${at}[${i}]`, out));
  } else if (v && typeof v === "object") {
    for (const k of Object.keys(v).sort()) shape((v as Record<string, unknown>)[k], `${at}.${k}`, out);
  } else out.push(`${at}:${typeof v}`);
  return out;
}

function emptyStrings(v: unknown, at = "", out: string[] = []): string[] {
  if (typeof v === "string" && !v.trim()) out.push(at);
  else if (Array.isArray(v)) v.forEach((x, i) => emptyStrings(x, `${at}[${i}]`, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) emptyStrings(x, `${at}.${k}`, out);
  return out;
}

describe("словари", () => {
  const ru = messagesFor("ru");
  const kk = messagesFor("kk");

  it("казахский словарь повторяет русский ключ в ключ (включая длины списков)", () => {
    // Типы TypeScript ловят пропуски на этапе сборки, этот тест — ещё и Record<string, …> и массивы.
    expect(shape(kk)).toEqual(shape(ru));
  });

  it("нет пустых строк", () => {
    expect(emptyStrings(ru)).toEqual([]);
    expect(emptyStrings(kk)).toEqual([]);
    expect(emptyStrings(admin)).toEqual([]);
  });

  it("тексты ошибок для CRM (admin, только русский) не пересекаются по ключам с api: HttpError однозначен", () => {
    expect(Object.keys(admin).filter((key) => key in ru.api)).toEqual([]);
  });

  it("функции словаря возвращают строки на обоих языках", () => {
    const d = new Date(2027, 1, 14);
    for (const m of [ru, kk]) {
      expect(m.common.date(d)).toMatch(/14/);
      expect(m.common.until(d)).toMatch(/14/);
      expect(m.common.inDays(3)).toMatch(/3/);
      expect(m.book.chapter(2)).toMatch(/2/);
    }
    // Казахский: дательный падеж месяца в «до …» и отсутствие окончаний множественного числа после числа.
    expect(kk.common.until(d)).toBe("14 ақпанға дейін");
    expect(kk.common.count.answers(5)).toBe("5 жауап");
    expect(ru.common.count.answers(5)).toBe("5 ответов");
  });

  it("в казахском словаре нет недопереведённых строк", () => {
    // Буквы ё/щ/ъ в казахском почти не встречаются (э — бывает в заимствованиях: эпиграф, электрондық).
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (typeof v === "function") {
        try {
          const r = (v as (...a: unknown[]) => unknown)(1, 1, 1, 1);
          if (typeof r === "string") strings.push(r);
        } catch {}
      } else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(kk);
    expect(strings.filter((s) => /[ёщъ]/i.test(s))).toEqual([]);
  });
});

describe("адреса", () => {
  it("localizePath и splitLocale — взаимно обратны", () => {
    for (const p of ["/", "/books", "/books/1/questions?q=2", "/gift#faq"]) {
      const kk = localizePath(p, "kk");
      expect(kk.startsWith("/kk")).toBe(true);
      expect(splitLocale(kk.split(/[?#]/)[0]).path).toBe(p.split(/[?#]/)[0]);
      expect(localizePath(p, "ru")).toBe(p);
    }
  });
  it("турецкие ссылки сохраняют редактор, но не рекламируют непереведённые статьи", () => {
    expect(localizePath("/books/abc?step=design#spread", "tr")).toBe("/tr/books/abc?step=design#spread");
    expect(splitLocale("/tr/books/abc")).toEqual({ locale: "tr", path: "/books/abc" });
    expect(alternates("/blog/test", "ru").languages).not.toHaveProperty("tr");
    expect(localizePath("/love", "tr")).toBe("/love");
  });
  it("служебные адреса не получают префикс", () => {
    for (const p of ["/api/books", "/admin", "/print/orders/1", "/mark.png", "https://wa.me/1", "#faq"]) expect(localizePath(p, "kk")).toBe(p);
    expect(localizePath("/kk/books", "kk")).toBe("/kk/books");
  });
  it("hreflang: все версии ссылаются друг на друга", () => {
    expect(alternates("/gift", "kk")).toEqual({ canonical: "/kk/gift", languages: { ru: "/gift", kk: "/kk/gift", ky: "/ky/gift", uz: "/uz/gift", en: "/en/gift", tr: "/tr/gift", "x-default": "/gift" } });
    expect(alternates("/gift", "uz").canonical).toBe("/uz/gift");
  });
  it("у каждой посадочной страницы есть тексты на всех трёх языках", () => {
    for (const l of landings) for (const c of [l.content.ru, l.content.kk, l.content.uz, l.content.en]) expect(c.label && c.h1 && c.metaTitle && c.faq.length).toBeTruthy();
  });
});

/**
 * Страж: в клиентском коде не должно быть русских строк вне словарей — иначе на казахской версии «дырка».
 * Исключения: CRM и служебные страницы (внутренний инструмент на русском), словари и банк вопросов,
 * а также строки для команды (журнал заказа, письма менеджеру, техзадание типографии) — они помечены ниже.
 */
describe("нет русских строк вне словарей", () => {
  const root = path.join(__dirname, "..", "src");
  // CRM и вебхуки интеграций — внутренние инструменты команды, они на русском.
  const skipDirs = [/^i18n\//, /^app\/admin\//, /^app\/admin-denied\//, /^app\/crm\//, /^app\/api\/admin\//, /^app\/api\/integrations\//, /^app\/print\//, /^components\/admin\//, /^lib\/content\//, /^lib\/tools\//, /^modules\/access\//, /^modules\/sales\//, /^modules\/automation\//, /^modules\/messaging\//, /^modules\/telephony\//, /^modules\/marketing\//, /^modules\/assistant\//, /^lib\/book\/design-ai\//, /^lib\/book\/studies\//, /^lib\/book\/art\//, /^modules\/clients\//, /^modules\/reporting\//, /^modules\/workspace\//, /^server\/access\.ts$/, /^modules\/support\//, /^app\/api\/support\//, /^modules\/boards\//, /^modules\/monitoring\//, /^modules\/integrations\//, /^server\/boards-api\.ts$/, /^server\/crm-actions\//, /^server\/crm-ops\//, /^lib\/crm\//, /^server\/settings-form-kit\.ts$/, /^web\/(access|catalog)\.ts$/, /^server\/site-handlers\/(admin|integrations|support)\//];
  // Опытные образцы оформления (lib/book/studies, hidden: true): только оттиски для проверки, в выборе клиента их нет.
  // Мост Sauda (modules/integrations): ошибки и заметки — сотрудникам CRM и в «Мониторинг», клиенту не показываются.
  // Обращения (modules/support и выкатка /api/support/release) — внутренний инструмент команды, по-русски, как CRM.
  // Файлы, где кириллица допустима целиком: внутренние инструменты и сам механизм языков.
  const skipFiles = new Set([
    "shared/domain/support.ts", // статусы и типы обращений — подписи формы поддержки и CRM, по-русски
    "server/pay-form.ts", // ошибка формы оплаты для сотрудника CRM — на русском
    "server/sales-analytics.ts", // аналитика продаж — только CRM (страница и API v1 для сотрудников), подписи по-русски
    "modules/production/infrastructure/pdf/render.tsx", // техзадание для типографии — на русском
    "modules/ordering/ui/labels.ts", // подписи тарифов и доставки для CRM — на русском
    "modules/ordering/domain/productionStage.ts", // этапы производства на доске заказов CRM: отказы переноса — сотруднику
    "modules/ordering/ui/status.ts", // подписи статусов (из словаря) и этапов производства доски CRM
    "shared/domain/links.ts", // рекламные ссылки: «(код: …)» в первом сообщении WhatsApp — метка, которую разбирает CRM (linkCodeFromText), как в modules/marketing
    "shared/domain/boards.ts", // доски задач — только CRM: шаблоны, подписи правил и приоритетов по-русски
    "modules/ordering/ui/notice.ts", // подпись под формой статуса в карточке заказа (CRM): что уйдёт клиенту
    "components/LanguageSwitch.tsx", // двуязычная подпись «Тіл / Язык»
    "shared/domain/channels.ts", // подписи каналов привлечения для CRM — на русском
    "shared/domain/slug.ts", // таблица транслитерации кода ссылки
    "shared/domain/dealSources.ts", // подписи источников сделки для CRM — на русском
    "shared/domain/templates.ts", // переменные шаблонов CRM: {имя}, {заказ}…
    "shared/domain/staff.ts", // подпись сотрудника в CRM: имя учётки по умолчанию «Администратор»
    "shared/domain/permissions.ts", // названия прав сотрудников для редактора ролей в CRM — на русском
    "shared/domain/expenses.ts", // категории расходов и правила их распознавания по названию для CRM — на русском
    "shared/domain/salesPlan.ts", // подписи плана продаж (РНП) для CRM — на русском
    "shared/domain/stageOrder.ts", // «Порядок в воронке»: причина отказа и пояснения к переводу сделки для ленты CRM
    "server/stage-order.ts", // заметки в ленту сделки CRM о переводе на этап — на русском
    "server/ai-stages.ts", // «ИИ ведёт этапы»: что значит этап для модели и причины в ленту сделки CRM — на русском
    "shared/domain/aiStages.ts", // «ИИ ведёт этапы»: правило и пороги, строки только в пояснениях для CRM
    "shared/domain/aiProposals.ts", // предложения ИИ по сделке: подписи кнопок и ленты CRM — на русском
    "shared/domain/aiCrm.ts", // «ИИ в CRM»: подписи выключателей на странице настроек CRM — на русском
    "shared/domain/dealTasks.ts", // служебная задача сделки «Получить остаток …» и итог её закрытия — для CRM, по-русски
    "shared/domain/segments.ts", // названия сегментов клиентов для CRM — на русском
    "shared/domain/customFields.ts", // переменные своих полей для шаблонов CRM: флажок — «да»/«нет»
    "shared/domain/opsHealth.ts", // «Фон и очереди»: потоки, задания и сигналы — только CRM, по-русски
    "modules/production/infrastructure/coverPreview.ts", // образец текста для осмотра страниц ИИ-дизайнером: на экран клиенту не попадает
    "lib/book/hyphen-kk.ts", // алфавит для слоговых правил
    "lib/book/word-fit-chars.ts", // знаки таблицы ширин шрифтов (подбор кегля длинного слова)
    "lib/proofread/rules.ts", // слова и сокращения для правил проверки текста
    "lib/proofread/spelling.ts", // алфавит для отбора слов на проверку словарём
    "modules/referrals/domain/translit.ts", // таблица транслитерации имени в код-приглашение
    "modules/ordering/application/OrderPaymentsService.ts", // приём денег по заказу — только сотрудник CRM
    "modules/ordering/infrastructure/persistence/DrizzleOrderPaymentRepository.ts", // журнал оплат заказа для CRM
    "shared/domain/receipt.ts", // имя файла чека по умолчанию — в CRM
    "modules/ordering/domain/DealInvoice.ts", // причина закрытия счёта из чата — для CRM
    "modules/ordering/application/DealInvoicesService.ts", // счёт из чата: ошибки формы и заметки — сотруднику CRM
    "modules/ordering/application/DealInvoiceLifecycle.ts", // счета в жизни сделки: причины отмены и запись в ленту сделки — для CRM
    "modules/ordering/application/KaspiWatchService.ts", // «кассир Kaspi отключён»: уведомления руководителям и плашка менеджеру — в CRM
    "server/invoice-access.ts", // после оплаты счёта: заметки, задачи и уведомления команде (клиенту — словарь access)
    "server/deal-invoices.ts", // счёт из чата и от бота: ошибки для менеджера (клиенту — словарь pay)
    "server/api-v1/crm-money.ts", // маршруты CRM API v1 (деньги заказа, финансы, счета): тексты — сотрудникам CRM
    "shared/infrastructure/http/request-scope.ts", // контекст запроса бэкенда: ошибка «вызов вне запроса» — разработчику
    "shared/infrastructure/http/request.ts", // заголовки и cookie запроса бэкенда: то же
    "server/whatsapp-calls.ts", // звонки WhatsApp из CRM: ошибки шлюза — сотруднику
    "server/repeat-sale.ts", // ручная добивка из CRM: названия задач и текст-черновик, который менеджер правит сам
    "server/ai-autofill.ts", // автозаполнение полей сделки: запись в ленту сделки — сотрудникам CRM
    "server/morning-digest.ts", // утренняя сводка — уведомление сотрудникам CRM
    "server/helpBook.ts", // книга клиента для помощника в кабинете — инструкция модели, клиент её не видит
    "components/help/pick.ts", // «где клиент» для помощника: что это за элемент — модели и менеджеру в CRM
    "modules/authoring/application/entitlements.ts", // права на книгу (тарифы v2): ответы и ошибки — сотруднику CRM
    "modules/authoring/application/transfer.ts", // передача черновика книги другому клиенту: ответы — сотруднику CRM
    "server/subscriptions.ts", // связи контекстов: заметки и задачи в сделке — сотрудникам CRM
    "modules/production/application/clientFiles.ts", // заказ из готовых файлов: отказы и техзадание — сотруднику CRM и типографии
    "modules/authoring/domain/proofMessage.ts", // корректура книги из CRM: сообщение уходит от менеджера в его чат WhatsApp, как его обычные ответы
  ]);
  // Строки для команды, а не для клиента.
  const internalLine = /legalName:|Заказ создан|по договорённости с менеджером|учтена как аванс|книга почти готова \(|советы, как начать книгу|addOrderEvent\(|ordersNotifyEmail|crmNotes|console\.|logToCrm|return `напоминание|reason:|Автописьмо|Новая сделка Д|Отправлено напоминание дописать|Платёж |Оплата подтверждена|Отменён клиентом|Клиент сообщил|Неуспешная оплата|без причины|Подарочный сертификат №\$\{|this\.log\(|\.addNote\(|promoNote = |staffNotFound|Оплачен (заказ|сертификат)|Новый заказ|Открыть в админке|Проверьте (оплату|поступление)|Клиент оплатил|Клиент оформил заказ|засчитана оплата электронной|Сертификаты"|Тариф: \$\{planName|Сумма: \$\{format|Сертификат №\$\{gift\.number\} оплачен|оплачен\?|→ \$\{escapeHtml|note: `Спасибо за отзыв к заказу|note: `Приглашения от|note: `Награда за друга|title: `Отзыв \$\{r\.rating\}|this\.logger\.(warn|error)\(|new OrderingError\("kaspi(Unavailable|NotConnected)", |ORDER_MONEY_LABELS|new OrderingError\("paymentRule", |orderTask\(e\.payload|тариф \$\{input\.planName|`к оплате \$\{formatPrice|договорённая цена книги \$\{|"цена по прайсу тарифа"|согласовал макет заказа|Файлы для типографии можно скачать|new OrderingError\("notReady", "(Загрузка готовых файлов|У клиента другая открытая сделка|В сделке не выбран тариф|Тариф сделки — без печати)/;

  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name)) files.push(path.relative(root, full).split(path.sep).join("/"));
    }
  };
  walk(root);

  it("клиентские файлы используют словари", () => {
    const offenders: string[] = [];
    for (const f of files) {
      if (skipDirs.some((r) => r.test(f)) || skipFiles.has(f)) continue;
      const lines = readFileSync(path.join(root, f), "utf8").split(/\r?\n/);
      let inBlockComment = false;
      lines.forEach((raw, i) => {
        let line = raw;
        if (inBlockComment) {
          if (!line.includes("*/")) return;
          line = line.slice(line.indexOf("*/") + 2);
          inBlockComment = false;
        }
        line = line.replace(/\/\*.*?\*\//g, "").replace(/\{\/\*.*?\*\/\}/g, "");
        if (line.includes("/*")) {
          inBlockComment = !line.includes("*/");
          line = line.slice(0, line.indexOf("/*"));
        }
        line = line.replace(/(^|[^:"'`])\/\/.*$/, "$1");
        if (/^\s*\*/.test(line)) return;
        if (!/[А-Яа-яЁё]/.test(line) || internalLine.test(line)) return;
        offenders.push(`${f}:${i + 1}: ${raw.trim().slice(0, 100)}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
