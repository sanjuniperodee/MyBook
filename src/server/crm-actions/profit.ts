import { z } from "zod";
import { assertStaff, audit } from "@/server/access";
import { getSetting, saveSettings } from "@/modules/workspace";
import { parseSalesPlan } from "@/shared/domain/salesPlan";

const ratesSchema = z
  .array(z.object({ form: z.string().trim().min(1).max(60), rate: z.coerce.number().min(0, "Процент — от 0 до 100").max(100, "Процент — от 0 до 100") }))
  .max(30);

/**
 * Проценты комиссий банка по формам оплаты сделки (Kaspi Рассрочка, Red…): по ним «Прибыль» и «Реестр продаж» считают
 * комиссию с денег сделки. И налог с выручки, % — «Прибыль» считает его строкой «Налоги». Право «Вести расходы», изменение — в журнал действий.
 */
export async function saveFeeRatesAction(input: z.input<typeof ratesSchema>, taxRate: string | number = ""): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = await assertStaff("finance.manage");
  const parsed = ratesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message === "Invalid input" ? "Проверьте проценты: число от 0 до 100" : parsed.error.issues[0].message };
  const tax = Number(String(taxRate).replace(",", ".") || "0");
  if (!Number.isFinite(tax) || tax < 0 || tax > 50) return { ok: false, error: "Налог — число от 0 до 50" };
  const next = Object.fromEntries(parsed.data.map((r) => [r.form, Math.round(r.rate * 100) / 100]));
  const before = { fees: await getSetting("finance.fees"), tax: await getSetting("finance.taxRate") };
  // Ноль — «не считать»: пустое значение удаляет ключ настройки.
  await saveSettings({ "finance.fees": JSON.stringify(next), "finance.taxRate": tax ? String(Math.round(tax * 100) / 100) : "" }, staff.user.id);
  await audit(staff, "settings.update", "settings", "finance.fees", { from: before, to: { fees: next, tax } });
  return { ok: true };
}

const payoutSchema = z.object({
  dividend: z.coerce.number().min(0, "Дивиденд — от 0 до 100%").max(100, "Дивиденд — от 0 до 100%"),
  reserve: z.coerce.number().int("Заморозка — целое число тенге").min(0, "Заморозка не может быть меньше нуля").max(1_000_000_000),
  partners: z.coerce.number().int("Число человек — целое").min(1, "Делим минимум на одного").max(20, "Не больше 20 человек"),
});

/** Распределение прибыли («Прибыль и вывод» из таблицы ФИН): дивиденд, заморозка, на сколько человек делим. */
export async function savePayoutAction(input: z.input<typeof payoutSchema>): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = await assertStaff("finance.manage");
  const parsed = payoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const next = { dividend: Math.round(parsed.data.dividend * 100) / 100, reserve: parsed.data.reserve, partners: parsed.data.partners };
  const before = await getSetting("finance.payout");
  await saveSettings({ "finance.payout": JSON.stringify(next) }, staff.user.id);
  await audit(staff, "settings.update", "settings", "finance.payout", { from: before, to: next });
  return { ok: true };
}

const targetSchema = z.object({ leads: z.coerce.number().int().min(0).max(1_000_000), sales: z.coerce.number().int().min(0).max(1_000_000), amount: z.coerce.number().int().min(0).max(1_000_000_000) });
const planSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Месяц — в виде 2026-12"),
  targets: z.record(z.string().max(64), targetSchema),
});

/**
 * План продаж месяца (РНП): цели отдела («*») и менеджеров — заявки, продажи, сумма договоров. Пустые цели удаляются;
 * другие месяцы не трогаются. Право «Интеграции, воронка…» (настройки отдела продаж), изменение — в журнал действий.
 */
export async function saveSalesPlanAction(input: z.input<typeof planSchema>): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = await assertStaff("settings.manage");
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message === "Invalid input" ? "Проверьте цифры плана: целые числа от нуля" : parsed.error.issues[0].message };
  const raw = await getSetting("sales.plan");
  const plan = parseSalesPlan(raw);
  const month = Object.fromEntries(Object.entries(parsed.data.targets).filter(([, t]) => t.leads || t.sales || t.amount));
  if (Object.keys(month).length) plan[parsed.data.month] = month;
  else delete plan[parsed.data.month];
  await saveSettings({ "sales.plan": Object.keys(plan).length ? JSON.stringify(plan) : "" }, staff.user.id);
  await audit(staff, "settings.update", "settings", "sales.plan", { month: parsed.data.month, from: parseSalesPlan(raw)[parsed.data.month] ?? null, to: month });
  return { ok: true };
}
