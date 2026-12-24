/**
 * Поводы для подарка и расчёт «успеть к дате».
 * Модуль общий для сервера и браузера: без server-only и без обращений к базе.
 */
import { getDeliveryOptions, productionWorkdays, type DeliveryId, type PlanId } from "@/config/site";

export type OccasionId = "anniversary" | "birthday" | "valentine" | "march8" | "newyear" | "wedding" | "parents" | "graduation" | "teachersday" | "other";

/** Названия поводов на обоих языках — в словаре: common.occasions[id]. */
interface Occasion {
  id: OccasionId;
  /** Фиксированная дата праздника (месяц 1–12, день). */
  fixed?: { month: number; day: number };
  /** Праздник без постоянного числа: дата в заданном году. */
  floating?: (year: number) => Date;
}

/** День учителя в Казахстане — первое воскресенье октября. */
function firstSundayOfOctober(year: number): Date {
  const d = new Date(year, 9, 1);
  d.setDate(1 + ((7 - d.getDay()) % 7));
  return d;
}

const occasions: Occasion[] = [
  { id: "anniversary" },
  { id: "birthday" },
  { id: "valentine", fixed: { month: 2, day: 14 } },
  { id: "march8", fixed: { month: 3, day: 8 } },
  { id: "newyear", fixed: { month: 12, day: 31 } },
  { id: "wedding" },
  { id: "parents" },
  { id: "graduation" },
  { id: "teachersday", floating: firstSundayOfOctober },
  { id: "other" },
];

export function getOccasion(id: string | null | undefined): Occasion | undefined {
  return occasions.find((o) => o.id === id);
}

/** Поводы, уместные для темы книги, — от самых частых. Маме не предлагаем «Годовщину» и «14 февраля». */
const themeOccasions: Record<string, OccasionId[]> = {
  love: ["anniversary", "valentine", "birthday", "wedding", "march8", "newyear", "other"],
  mom: ["birthday", "march8", "parents", "graduation", "wedding", "newyear", "other"],
  dad: ["birthday", "parents", "newyear", "graduation", "wedding", "other"],
  // Родителям вместе — семейный праздник («Юбилей родителей») и годовщина их свадьбы.
  parents: ["parents", "anniversary", "birthday", "wedding", "newyear", "other"],
  // Семье — семейный праздник, Новый год, юбилей кого-то из семьи; годовщина свадьбы родителей.
  family: ["parents", "newyear", "anniversary", "birthday", "other"],
  grandma: ["birthday", "march8", "parents", "newyear", "other"],
  grandpa: ["birthday", "parents", "newyear", "other"],
  // Снохе — свадьба, приём в семью, день рождения, 8 марта, Новый год.
  daughterinlaw: ["wedding", "birthday", "march8", "newyear", "other"],
  child: ["birthday", "graduation", "wedding", "newyear", "other"],
  sibling: ["birthday", "wedding", "graduation", "newyear", "march8", "other"],
  friend: ["birthday", "wedding", "graduation", "newyear", "march8", "other"],
  // Коллеге и руководителю — день рождения, юбилей, повод в команде.
  colleague: ["birthday", "anniversary", "march8", "newyear", "other"],
  boss: ["birthday", "anniversary", "newyear", "march8", "other"],
  teacher: ["teachersday", "graduation", "birthday", "march8", "newyear", "other"],
  // Автобиография — к юбилею рассказчика, к празднику семьи; своя книга (blank) — любой повод.
  autobiography: ["birthday", "parents", "newyear", "other"],
};

/** Праздник ближе этого — первым в списке: в феврале маме первым предлагаем «8 марта». */
const SOON_DAYS = 45;

/**
 * Поводы для выбора: подходящие теме, ближайшие праздники с фиксированной датой — первыми,
 * «Другой повод» — последним. Уже выбранный повод остаётся в списке, даже если теме он не типичен.
 */
export function occasionsFor(theme: string | null | undefined, now: Date, selected?: string | null): Occasion[] {
  const ids = themeOccasions[theme ?? ""] ?? occasions.map((o) => o.id);
  const soon = (id: OccasionId) => {
    const date = nextFixedDate(getOccasion(id)!, now);
    return date !== null && daysBetween(now, parseDay(date)) <= SOON_DAYS;
  };
  const ordered = [...ids.filter(soon), ...ids.filter((id) => !soon(id))];
  const chosen = getOccasion(selected)?.id;
  if (chosen && !ordered.includes(chosen)) ordered.splice(ordered.indexOf("other") >= 0 ? ordered.indexOf("other") : ordered.length, 0, chosen);
  return ordered.map((id) => getOccasion(id)!);
}

const DAY = 86_400_000;

/**
 * Перед Новым годом сроки зависят от города, а расчёт по общим цифрам пугал клиентов «не успеем». До 1 января (время
 * Алматы) про новогодние даты «успеет / не успеет» не говорим; дальше всё возвращается само.
 */
const NEW_YEAR_PAUSE = { from: Date.parse("2026-12-24T00:00:00+05:00"), until: Date.parse("2027-01-01T00:00:00+05:00"), lastTarget: "2027-01-10" };

export const deadlineHintsOff = (target: string, now: Date): boolean =>
  now.getTime() >= NEW_YEAR_PAUSE.from && now.getTime() < NEW_YEAR_PAUSE.until && target <= NEW_YEAR_PAUSE.lastTarget;

/** Дата в формате YYYY-MM-DD → полночь по местному времени. */
export function parseDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toIsoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Ближайшая дата праздника с известной датой — постоянной или по правилу (сегодня — ещё считается). */
export function nextFixedDate(o: Occasion, now: Date): string | null {
  const { fixed, floating } = o;
  const at = fixed ? (year: number) => new Date(year, fixed.month - 1, fixed.day) : floating;
  if (!at) return null;
  const today = startOfDay(now);
  let d = at(today.getFullYear());
  if (d < today) d = at(today.getFullYear() + 1);
  return toIsoDay(d);
}

function daysBetween(from: Date, to: Date) {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY);
}

/** Отнимает рабочие дни (пн–пт). */
export function subtractWorkdays(d: Date, n: number): Date {
  const r = startOfDay(d);
  let left = n;
  while (left > 0) {
    r.setDate(r.getDate() - 1);
    const wd = r.getDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return r;
}

/** Последний день, когда нужно оформить заказ, чтобы книга приехала к дате. */
export function orderByDate(target: string, plan: PlanId, delivery: DeliveryId): Date {
  const deliveryDays = getDeliveryOptions().find((d) => d.id === delivery)?.maxDays ?? 7;
  const production = plan === "premium" ? productionWorkdays.premium : productionWorkdays.standard;
  // День запаса на проверку макета и передачу в печать.
  const shipped = new Date(parseDay(target).getTime() - deliveryDays * DAY);
  return subtractWorkdays(shipped, production + 1);
}

type DeadlineState = "relaxed" | "soon" | "urgent" | "premium" | "digital" | "past";

interface Deadline {
  target: string;
  daysToTarget: number;
  /** Заказать до (обычная книга, курьер). */
  orderBy: Date;
  daysToOrder: number;
  /** Заказать до (Премиум — приоритетное производство, курьер). */
  orderByPremium: Date;
  state: DeadlineState;
}

/**
 * Состояние дедлайна:
 * relaxed — больше двух недель запаса; soon — до 14 дней; urgent — до 3 дней;
 * premium — обычная уже не успевает, но Премиум с приоритетом — да;
 * digital — печатная не успевает, остаётся электронная; past — дата прошла.
 */
export function deadlineFor(target: string, now: Date, delivery: DeliveryId = "courier"): Deadline {
  const today = startOfDay(now);
  const daysToTarget = daysBetween(today, parseDay(target));
  const orderBy = orderByDate(target, "hardcover", delivery);
  const orderByPremium = orderByDate(target, "premium", delivery);
  const daysToOrder = daysBetween(today, orderBy);
  let state: DeadlineState;
  if (daysToTarget < 0) state = "past";
  else if (daysToOrder >= 14) state = "relaxed";
  else if (daysToOrder > 3) state = "soon";
  else if (daysToOrder >= 0) state = "urgent";
  else if (daysBetween(today, orderByPremium) >= 0) state = "premium";
  else state = "digital";
  return { target, daysToTarget, orderBy, daysToOrder, orderByPremium, state };
}
