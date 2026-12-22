import { PODAROK_DEFAULTS, type PodarokConfig } from "@/lib/content/podarok";
import { fromZonedTime, zonedDay } from "@/shared/domain/time";
import { isTestVisit, type LandingMatch, type LandingVisit } from "./landing";

/**
 * Отчёт «Лендинг» (страница CRM «Ссылки и каналы»): заходы на рекламный лендинг, нажатия «Написать в WhatsApp» и
 * заявки (диалог, связанный с нажатием) — по дням, креативу, объявлению Meta и площадке; список заявок. Тестовые
 * заходы сотрудников (isTestVisit) не считаются. Заход, нажатие и заявка относятся к дню захода — так считали и в
 * поддержке (28.11: 89 заходов, 15 нажатий, 8 заявок).
 */

/** Переход с тем, что CRM знает о заявке по нему: диалог, сделка, оплата, первое сообщение клиента. */
export interface LandingReportRow extends Pick<LandingVisit, "id" | "utmSource" | "utmCampaign" | "utmContent" | "adId" | "inApp" | "createdAt" | "clickedAt" | "conversationId"> {
  creative: string;
  match: LandingMatch | null;
  contactName: string;
  phone: string;
  dealId: string | null;
  dealNumber: number | null;
  /** По сделке есть оплата (платёж за вычетом возвратов или оплаченный заказ). */
  paid: boolean;
  firstMessage: string;
  firstMessageAt: Date | null;
}

export interface LandingFunnel {
  visits: number;
  clicks: number;
  leads: number;
  paid: number;
}

export const LANDING_PRESETS = ["today", "yesterday", "7d"] as const;
export type LandingPreset = (typeof LANDING_PRESETS)[number] | "custom";

/** Свой период — не длиннее 90 дней. */
export const LANDING_MAX_DAYS = 90;

export interface LandingPeriod {
  preset: LandingPreset;
  first: string;
  last: string;
  from: Date;
  to: Date;
  days: string[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
const validDay = (v: string | undefined): v is string => !!v && DAY.test(v) && !Number.isNaN(utc(v)) && addDays(v, 0) === v;

/** Период отчёта по дням CRM: сегодня, вчера, 7 дней (по сегодня), свои даты (не из будущего, до 90 дней). Неверные даты — сегодня. */
export function landingPeriod(input: { preset?: string; from?: string; to?: string; now: Date; tz: string }): LandingPeriod & { bad: boolean } {
  const today = zonedDay(input.now, input.tz);
  let preset: LandingPreset = input.preset === "custom" || (LANDING_PRESETS as readonly string[]).includes(input.preset ?? "") ? (input.preset as LandingPreset) : "today";
  let first = today;
  let last = today;
  let bad = false;
  if (preset === "custom") {
    const { from: a, to: b } = input;
    if (validDay(a) && validDay(b) && a <= b && a <= today && (utc(b) - utc(a)) / 86_400_000 < LANDING_MAX_DAYS) {
      first = a;
      last = b > today ? today : b;
    } else {
      preset = "today";
      bad = true;
    }
  }
  if (preset === "yesterday") first = last = addDays(today, -1);
  if (preset === "7d") first = addDays(today, -6);
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  return { preset, first, last, from: fromZonedTime(`${first}T00:00:00`, input.tz), to: fromZonedTime(`${addDays(last, 1)}T00:00:00`, input.tz), days, bad };
}

/**
 * С этого момента креатив (?c=) хранится и при метках Meta (a0cd96fd). У более ранних заходов с рекламы Meta креатива
 * нет — какую фразу видел человек, неизвестно.
 */
export const LANDING_CREATIVE_SAVED_SINCE = new Date("2026-11-28T20:00:00Z");

const isMetaId = (v: string) => /^\d{6,}$/.test(v.trim());

/** Фразы лендинга для отчёта: креатив (?c=) → фраза WhatsApp и фраза без креатива — из настроек лендинга (CRM). */
export interface LandingPhrases {
  creatives: Record<string, string>;
  defaultText: string;
}
export const landingPhrases = (c: Pick<PodarokConfig, "creatives" | "defaultText">): LandingPhrases => ({ creatives: Object.fromEntries(c.creatives.map((x) => [x.key, x.ru])), defaultText: c.defaultText.ru });
const DEFAULT_PHRASES = landingPhrases(PODAROK_DEFAULTS);

/**
 * Креатив захода: свой столбец; у старых — кампания из ?c= (не номер кампании Meta); у старых с рекламы Meta — по
 * фразе, если клиент её отправил, иначе «?» (неизвестен); "" — без креатива (фраза по умолчанию).
 */
export function visitCreative(v: Pick<LandingReportRow, "creative" | "utmCampaign" | "createdAt"> & Partial<Pick<LandingReportRow, "firstMessage">>, phrases: LandingPhrases = DEFAULT_PHRASES): string {
  if (v.creative) return v.creative.toLowerCase();
  const campaign = v.utmCampaign.trim();
  if (campaign && !isMetaId(campaign)) return campaign.toLowerCase();
  if (campaign && v.createdAt < LANDING_CREATIVE_SAVED_SINCE) return phraseCreative(v.firstMessage ?? "", phrases) ?? "?";
  return "";
}

/**
 * Креатив по отправленной фразе: самая длинная фраза лендинга, с которой начинается сообщение; по умолчанию — ""; своё —
 * null. Сначала — фраза как есть (с регистром и знаками), потом — без них: фразы разных креативов могут отличаться
 * только знаками («Добрый день! Хочу…» у c=2 и «Добрый день, хочу…» у «смм стоя»).
 */
export function phraseCreative(message: string, phrases: LandingPhrases = DEFAULT_PHRASES): string | null {
  for (const form of [exact, norm]) {
    const msg = form(message);
    if (!msg) return null;
    const hit = Object.entries(phrases.creatives)
      .map(([key, p]) => [key, form(p)] as const)
      .filter(([, p]) => p)
      .sort((a, b) => b[1].length - a[1].length)
      .find(([, p]) => msg.startsWith(p));
    if (hit) return hit[0];
    if (form(phrases.defaultText) && msg.startsWith(form(phrases.defaultText))) return "";
  }
  return null;
}

/** Фраза, которую кнопка подставляла в WhatsApp для креатива (неизвестное слово — фраза по умолчанию); «?» — null. */
export function creativePhrase(creative: string, phrases: LandingPhrases = DEFAULT_PHRASES): string | null {
  if (creative === "?") return null;
  return Object.prototype.hasOwnProperty.call(phrases.creatives, creative) ? phrases.creatives[creative] : phrases.defaultText;
}

/** Креатив есть в настройках лендинга (иначе страница подставляла фразу по умолчанию). */
export const isKnownCreative = (creative: string, phrases: LandingPhrases = DEFAULT_PHRASES) => Object.prototype.hasOwnProperty.call(phrases.creatives, creative);
export const LANDING_DEFAULT_PHRASE = DEFAULT_PHRASES.defaultText;

/** Площадка: utm_source Meta (ig, fb, an, wa, th); без меток — встроенный браузер приложения или прямой заход. */
export function visitPlatform(v: Pick<LandingReportRow, "utmSource" | "inApp">): string {
  const source = v.utmSource.trim().toLowerCase();
  if (source) return source;
  return v.inApp ? `app:${v.inApp}` : "direct";
}

/** Объявление Meta: utm_content или ad_id; "" — заход не с объявления. */
export function visitAd(v: Pick<LandingReportRow, "utmContent" | "adId">): string {
  const ad = (v.utmContent || v.adId).trim();
  // Незаполненный шаблон Meta («{{ad.id}}», обрезанный «{{ad.id}») — не объявление.
  return /[{}]/.test(ad) ? "" : ad;
}

const exact = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Клиент отправил готовую фразу (своего креатива, любого из лендинга или по умолчанию), а не своё. */
export function keptPhrase(firstMessage: string, phrase: string | null, phrases: LandingPhrases = DEFAULT_PHRASES): boolean {
  if (!firstMessage) return false;
  const msg = norm(firstMessage);
  return [phrase ?? "", ...Object.values(phrases.creatives), phrases.defaultText].some((p) => !!norm(p) && msg.startsWith(norm(p)));
}

/** Доля в процентах с одним знаком («53,3%»); нет основы — «—». */
export function rateLabel(part: number, whole: number): string {
  if (!whole) return "—";
  return `${(Math.round((part / whole) * 1000) / 10).toString().replace(".", ",")}%`;
}

export interface LandingLead {
  visitId: string;
  /** Первое сообщение клиента (нет — время нажатия). */
  at: string;
  clickedAt: string | null;
  name: string;
  phone: string;
  dealId: string | null;
  dealNumber: number | null;
  paid: boolean;
  creative: string;
  phrase: string | null;
  /** Клиент отправил готовую фразу, а не своё. */
  keptPhrase: boolean;
  ad: string;
  campaign: string;
  platform: string;
  match: LandingMatch | null;
  firstMessage: string;
}

export interface LandingReport {
  totals: LandingFunnel;
  days: (LandingFunnel & { day: string })[];
  creatives: (LandingFunnel & { key: string; phrase: string | null; known: boolean })[];
  ads: (LandingFunnel & { key: string; campaign: string; label: string })[];
  platforms: (LandingFunnel & { key: string })[];
  leads: LandingLead[];
}

const empty = (): LandingFunnel => ({ visits: 0, clicks: 0, leads: 0, paid: 0 });
const add = (f: LandingFunnel, r: LandingReportRow) => {
  f.visits++;
  if (r.clickedAt) f.clicks++;
  if (r.conversationId) {
    f.leads++;
    if (r.paid) f.paid++;
  }
};
const byFunnel = <T extends LandingFunnel>(a: T, b: T) => b.leads - a.leads || b.clicks - a.clicks || b.visits - a.visits;

/** Отчёт за период из переходов периода (по дню захода); labels — подписи объявлений Meta (id → название). */
export function buildLandingReport(rows: LandingReportRow[], period: Pick<LandingPeriod, "days">, tz: string, labels: Record<string, string> = {}, phrases: LandingPhrases = DEFAULT_PHRASES): LandingReport {
  const real = rows.filter((r) => !isTestVisit(r));
  const totals = empty();
  const days = new Map(period.days.map((d) => [d, { day: d, ...empty() }]));
  const creatives = new Map<string, LandingFunnel & { key: string; phrase: string | null; known: boolean }>();
  const ads = new Map<string, LandingFunnel & { key: string; campaign: string; label: string }>();
  const platforms = new Map<string, LandingFunnel & { key: string }>();
  const leads: LandingLead[] = [];
  for (const r of real) {
    add(totals, r);
    const day = days.get(zonedDay(r.createdAt, tz));
    if (day) add(day, r);
    const creative = visitCreative(r, phrases);
    const phrase = creativePhrase(creative, phrases);
    const c = creatives.get(creative) ?? { key: creative, phrase, known: isKnownCreative(creative, phrases), ...empty() };
    creatives.set(creative, c);
    add(c, r);
    const ad = visitAd(r);
    if (ad) {
      const a = ads.get(ad) ?? { key: ad, campaign: isMetaId(r.utmCampaign) ? r.utmCampaign : "", label: labels[ad] ?? "", ...empty() };
      ads.set(ad, a);
      add(a, r);
    }
    const platform = visitPlatform(r);
    const p = platforms.get(platform) ?? { key: platform, ...empty() };
    platforms.set(platform, p);
    add(p, r);
    if (r.conversationId) {
      leads.push({
        visitId: r.id,
        at: (r.firstMessageAt ?? r.clickedAt ?? r.createdAt).toISOString(),
        clickedAt: r.clickedAt?.toISOString() ?? null,
        name: r.contactName,
        phone: r.phone,
        dealId: r.dealId,
        dealNumber: r.dealNumber,
        paid: r.paid,
        creative,
        phrase,
        keptPhrase: keptPhrase(r.firstMessage, phrase, phrases),
        ad,
        campaign: isMetaId(r.utmCampaign) ? r.utmCampaign : "",
        platform,
        match: r.match,
        firstMessage: r.firstMessage,
      });
    }
  }
  leads.sort((a, b) => b.at.localeCompare(a.at));
  return {
    totals,
    days: [...days.values()].reverse(),
    creatives: [...creatives.values()].sort(byFunnel),
    ads: [...ads.values()].sort(byFunnel),
    platforms: [...platforms.values()].sort(byFunnel),
    leads,
  };
}

/** Подписи объявлений Meta из настройки (JSON { id объявления: название }); мусор — пусто. */
export function parseAdLabels(raw: string | null | undefined): Record<string, string> {
  try {
    const v = JSON.parse(raw || "{}") as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => isAdId(e[0]) && typeof e[1] === "string" && e[1].trim() !== "").map(([k, s]) => [k, s.trim().slice(0, AD_LABEL_MAX)]));
  } catch {
    return {};
  }
}

export const AD_LABEL_MAX = 80;
/** Номер объявления Meta (или своя метка utm_content): латиница, цифры, «-», «_», «.». */
export const isAdId = (v: string) => /^[\w.-]{1,64}$/.test(v);

/** Подпись объявления: пустое название — подпись снимается. */
export function withAdLabel(labels: Record<string, string>, adId: string, name: string): Record<string, string> {
  const next = { ...labels };
  const label = name.trim().slice(0, AD_LABEL_MAX);
  if (label) next[adId] = label;
  else delete next[adId];
  return next;
}
