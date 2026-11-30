import { z } from "zod";
import { container } from "@/server/container";
import { assertStaff, audit } from "@/server/access";
import { getSetting, saveSettings } from "@/modules/workspace";
import { sanitizeSeller } from "@/config/site";
import { admin } from "@/i18n/admin";
import { BAD_FORM, textForm, uuid } from "@/server/input";
import { channels } from "@/shared/domain/channels";
import { zonedDay } from "@/shared/domain/time";
import { AD_LABEL_MAX, isAdId, parseAdLabels, withAdLabel } from "@/modules/marketing/domain";
import { badLandingMedia, landingConfigFrom } from "@/lib/content/podarok";

export type LinkState = { ok?: string; error?: string; slug?: string };

const spendSchema = z.object({
  channel: z.string().refine((c) => c in channels, "Выберите канал"),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Укажите день")
    // Настоящая дата (не 31 февраля) и не из будущего: расход наперёд исказил бы ROMI.
    .refine((d) => {
      const t = Date.parse(`${d}T00:00:00Z`);
      return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
    }, "Такой даты нет")
    .refine((d) => d <= zonedDay(new Date()), "Расход — за прошедший день или сегодня"),
  amount: z.coerce.number().int("Сумма — целым числом").min(1, "Сумма — больше нуля").max(100_000_000),
  note: z.string().trim().max(120).default(""),
});

/** Расход на рекламу канала (analytics-7) — для ROMI и стоимости заявки. Право «Промокоды и ссылки», в журнал. */
export async function addSpendAction(input: z.input<typeof spendSchema>): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = await assertStaff("promo.manage");
  const parsed = spendSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const id = await container().marketing.spend.add({ ...parsed.data, createdById: staff.user.id });
  await audit(staff, "marketing.spend", "marketing_spend", id, parsed.data);
  return { ok: true };
}

export async function removeSpendAction(id: string) {
  const staff = await assertStaff("promo.manage");
  const removed = await container().marketing.spend.remove(uuid.parse(id));
  if (removed) await audit(staff, "marketing.spend_delete", "marketing_spend", id, removed);
}

const utmPart = z
  .string()
  .trim()
  .max(60)
  .transform((v) => v.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_.-]/g, ""));

const schema = z.object({
  name: z.string().trim().min(2, "Назовите ссылку, например «Instagram — шапка профиля»").max(80),
  kind: z.enum(["site", "whatsapp"]),
  targetPath: z
    .string()
    .trim()
    .max(200)
    .default("/")
    .refine((p) => p.startsWith("/") && !p.startsWith("//") && !/\s/.test(p), "Адрес страницы начинается с «/», например /gift"),
  waText: z.string().trim().max(300).default(""),
  utmSource: utmPart.refine((v) => v.length > 0, "Укажите источник (utm_source), например instagram"),
  utmMedium: utmPart.default(""),
  utmCampaign: utmPart.default(""),
  utmContent: utmPart.default(""),
  slug: z.string().trim().max(40).default(""),
});

export async function createLinkAction(_: LinkState, form: FormData): Promise<LinkState> {
  const staff = await assertStaff("promo.manage");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const created = await container().marketing.service.createLink({ ...d, createdById: staff.user.id });
  if ("error" in created) return { error: created.error };
  const { slug } = created;
  await audit(staff, "link.create", "link", slug, { name: d.name, source: d.utmSource, campaign: d.utmCampaign });
  return { ok: "Ссылка создана", slug };
}

export async function archiveLinkAction(id: string, archived: boolean) {
  const staff = await assertStaff("promo.manage");
  await container().marketing.service.archiveLink(uuid.parse(id), archived);
  await audit(staff, archived ? "link.archive" : "link.restore", "link", id);
}

/**
 * WhatsApp магазина — общий для рекламных ссылок и реквизитов на сайте (футер, /gift, /pay, /love), поэтому те же правила,
 * что в «Сайт» → «Реквизиты»: право settings.manage, номер приводится к 77011234567 («8 701…» — тоже), заглушка не
 * принимается, изменение — в журнал.
 */
export async function saveWhatsappNumberAction(_: LinkState, form: FormData): Promise<LinkState> {
  const staff = await assertStaff("settings.manage");
  if (!textForm(form).success) return { error: BAD_FORM };
  const raw = String(form.get("number") ?? "").trim();
  const number = sanitizeSeller({ whatsapp: raw }).whatsapp ?? "";
  if (raw && !number) return { error: admin.sellerWhatsappInvalid };
  const before = await getSetting("crm.whatsappNumber");
  await saveSettings({ "crm.whatsappNumber": number }, staff.user.id);
  await audit(staff, "settings.update", "settings", "crm.whatsappNumber", { from: before, to: number });
  return { ok: "Сохранено" };
}

const adLabelSchema = z.object({ adId: z.string().trim().refine(isAdId, admin.adIdInvalid), name: z.string().trim().max(AD_LABEL_MAX, admin.adLabelTooLong(AD_LABEL_MAX)) });

/**
 * Подпись объявления Meta в отчёте «Лендинг»: Meta передаёт в адрес только номер объявления, название сотрудник пишет
 * сам. Пустое название снимает подпись. Право «Промокоды и ссылки» (как у рекламных ссылок), изменение — в журнал.
 */
export async function saveAdLabelAction(input: z.input<typeof adLabelSchema>): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = await assertStaff("promo.manage");
  const parsed = adLabelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { adId, name } = parsed.data;
  const before = parseAdLabels(await getSetting("marketing.adLabels"));
  await saveSettings({ "marketing.adLabels": JSON.stringify(withAdLabel(before, adId, name)) }, staff.user.id);
  await audit(staff, "settings.update", "settings", "marketing.adLabels", { adId, from: before[adId] ?? "", to: name });
  return { ok: true };
}

/** Предел настроек лендинга в JSON: тексты двух языков, креативы и списки файлов — с большим запасом. */
const LANDING_CONFIG_MAX = 200_000;

/**
 * Настройки лендинга «Книга о тех, кого любишь» (главная и /podarok) из CRM: всё приводится к виду значений по
 * умолчанию (лишнее отбрасывается), файлы — только загруженные в хранилище. Сайт подхватит их в течение минуты.
 * Право «Промокоды и ссылки», изменение — в журнал.
 */
const landingConfigSchema = z.record(z.string(), z.unknown());

export async function saveLandingConfigAction(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = await assertStaff("promo.manage");
  const parsed = landingConfigSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: BAD_FORM };
  const config = landingConfigFrom(parsed.data);
  const bad = badLandingMedia(config.media);
  if (bad.length) return { ok: false, error: admin.landingMediaInvalid(bad.join(", ")) };
  const keys = config.creatives.map((c) => c.key);
  if (new Set(keys).size !== keys.length) return { ok: false, error: admin.landingCreativeDuplicate };
  const json = JSON.stringify(config);
  if (json.length > LANDING_CONFIG_MAX) return { ok: false, error: admin.landingConfigTooBig };
  await saveSettings({ "landing.podarok": json }, staff.user.id);
  await audit(staff, "settings.update", "settings", "landing.podarok", { size: json.length });
  return { ok: true };
}

/** Вернуть лендинг к значениям по умолчанию (как в коде). */
export async function resetLandingConfigAction(): Promise<{ ok: true }> {
  const staff = await assertStaff("promo.manage");
  await saveSettings({ "landing.podarok": "" }, staff.user.id);
  await audit(staff, "settings.update", "settings", "landing.podarok", { reset: true });
  return { ok: true };
}
