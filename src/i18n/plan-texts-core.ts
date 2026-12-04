import { getPlan, type Plan } from "@/config/site";
import type { Locale } from "./config";
import type { Messages } from "./messages";

/**
 * Тексты тарифа по словарю страницы (без загрузки всех языков — годится для браузера: словарь даёт useMessages()).
 * Обёртки по языку — plan-texts.ts. Тариф может быть создан в «Ценах и тарифах» (тексты — в нём самом) или заводским
 * (тексты — в нём, если владелец их поменял, иначе из словаря). Что входит — по составу тарифа (features, limits).
 */

type DictPlan = { name: string; badge?: string; features: string[] };
/** Части словаря, которые нужны текстам тарифа (есть и в словаре страницы в браузере). */
type CommonDict = Pick<Messages, "common">;
type PlanDict = Pick<Messages, "common" | "landing">;
const dictPlan = (m: CommonDict, id: string): DictPlan | undefined => (m.common.plans as Record<string, DictPlan | undefined>)[id];
const own = (plan: Pick<Plan, "texts"> | undefined, locale: Locale) => plan?.texts?.[locale];

/** Название тарифа: своё на языке → словарь заводского → своё по-русски → код. */
export function planNameIn(m: CommonDict, id: string, locale: Locale): string {
  const plan = getPlan(id);
  return own(plan, locale)?.name || dictPlan(m, id)?.name || plan?.texts?.ru?.name || id;
}

/** Метка на карточке («Популярный», «Топ»); нет — пусто. */
export function planBadgeIn(m: CommonDict, id: string, locale: Locale): string {
  return own(getPlan(id), locale)?.badge ?? dictPlan(m, id)?.badge ?? "";
}

/** Описание на карточке витрины: жирное начало и текст. */
export function planIntroIn(m: PlanDict, id: string, locale: Locale): { lead: string; text: string } {
  const t = m.landing.pricing.tariffs;
  const o = own(getPlan(id), locale);
  const builtinLead = id === "premium" ? t.intro.premiumLead : "";
  return { lead: o?.lead ?? (o?.intro ? "" : builtinLead), text: o?.intro || (t.intro as Record<string, string | undefined>)[id] || "" };
}

/** «Кому подходит» одной строкой (калькулятор, сертификат): своё описание → подсказка словаря → пусто. */
export function planPickIn(m: PlanDict, id: string, locale: Locale): string {
  return own(getPlan(id), locale)?.intro || (m.landing.pricing.pick as Record<string, string | undefined>)[id] || "";
}

export interface PlanRow {
  label: string;
  /** Входит в тариф (галочка) или нет (крестик). */
  on: boolean;
  /** Выделить жирным (главное отличие тарифа). */
  strong?: boolean;
}

/** Ряды карточки витрины: что входит и чего нет — по составу тарифа. */
export function planRowsIn(m: PlanDict, plan: Plan): PlanRow[] {
  const t = m.landing.pricing.tariffs.rows;
  const f = plan.features;
  const rows: PlanRow[] = [
    { label: t.ghostwriting, on: f.ghostwriting, strong: f.ghostwriting },
    { label: f.kinds.includes("blank") ? t.formatStory : t.formatQuestions, on: true },
    { label: plan.limits.pages === null ? t.unlimited(plan.limits.photos) : t.limits(plan.limits.pages, plan.limits.photos), on: true, strong: plan.limits.pages === null },
    { label: t.manager, on: f.personalManager },
    { label: t.chat, on: true },
    { label: t.writer, on: f.aiWriter },
    { label: t.spelling, on: true },
  ];
  if (plan.printed) rows.push({ label: t.box, on: f.giftBox });
  rows.push({ label: t.qr, on: f.qr });
  if (plan.printed) rows.push({ label: t.extraCopy, on: plan.includedCopies > 1 });
  return rows;
}

/** Что входит — короткими строками: у прежних тарифов-форматов — их словарь, у остальных — включённые ряды карточки. */
export function planFeatureLinesIn(m: PlanDict, id: string): string[] {
  const plan = getPlan(id);
  if (!plan) return [];
  if (plan.legacy) return dictPlan(m, id)?.features ?? [];
  return planRowsIn(m, plan)
    .filter((r) => r.on)
    .map((r) => r.label);
}
