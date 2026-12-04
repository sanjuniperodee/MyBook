import type { Plan } from "@/config/site";
import type { Locale } from "./config";
import { messagesFor } from "./messages";
import { planBadgeIn, planFeatureLinesIn, planIntroIn, planNameIn, planPickIn, planRowsIn, type PlanRow } from "./plan-texts-core";

/**
 * Тексты тарифа по языку — для сервера (письма, PDF, CRM, ИИ, страницы сайта). В браузере — plan-texts-core.ts со
 * словарём страницы (useMessages), чтобы не грузить все языки.
 */
export type { PlanRow };
export const planName = (id: string, locale: Locale = "ru") => planNameIn(messagesFor(locale), id, locale);
export const planBadge = (id: string, locale: Locale = "ru") => planBadgeIn(messagesFor(locale), id, locale);
export const planIntro = (id: string, locale: Locale = "ru") => planIntroIn(messagesFor(locale), id, locale);
export const planPick = (id: string, locale: Locale = "ru") => planPickIn(messagesFor(locale), id, locale);
export const planRows = (plan: Plan, locale: Locale = "ru") => planRowsIn(messagesFor(locale), plan);
export const planFeatureLines = (id: string, locale: Locale = "ru") => planFeatureLinesIn(messagesFor(locale), id);
