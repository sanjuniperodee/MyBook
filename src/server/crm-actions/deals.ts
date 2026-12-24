import { getPlans } from "@/config/site";
import { planLabel } from "@/modules/ordering/ui/labels";
import { bookEntitlements } from "@/shared/domain/entitlements";
import { locales, localizePath } from "@/i18n/config";
import { STAGE_HINT_MAX, STAGE_TASK_DAYS_MAX, STAGE_TASK_TITLE_MAX } from "@/shared/domain/stageWork";
import { container } from "@/server/container";
import { readGifts } from "@/shared/domain/agreementGifts";
import { giftsForPlan } from "@/config/site";
import { inCrmOrder, MAX_COPIES } from "@/shared/domain/pricing";
import { agreementLabels } from "@/i18n/crm-agreement";
import { getSetting, listFields, readFieldValues, saveSettings } from "@/modules/workspace";
import { entryGroups } from "@/modules/sales/domain/meta";
import { STAGE_ORDER_DEFAULTS, STAGE_ORDER_LIMITS } from "@/shared/domain/stageOrder";
import { redirect } from "@/shared/infrastructure/http/request";
import { z } from "zod";
import { aiFlagValue, isAiCrmFlag, parseStaffChatNames } from "@/shared/domain/aiCrm";
import { uuid } from "@/server/input";
import { assertStaff, assertWorkable, audit, can, canAssignOthers, canSeeAssigned, canSeeDeal, ForbiddenError, seesStage, type Staff } from "@/server/access";
import { notify, staffNotifier } from "@/modules/workspace";
import { staffLabel } from "@/shared/domain/staff";
import { normalizePhone } from "@/shared/domain/phone";
import { getPlan } from "@/config/site";
import { getTheme, getThemes } from "@/lib/content/themes";
import { AuthoringError } from "@/modules/authoring/domain";
import { STAGE_MILESTONES } from "@/shared/domain/stageMilestones";
import { dealSources } from "@/shared/domain/dealSources";
import { DEAL_NOTE_MAX, dealPrice, MAX_PAYMENT, normalizeDealNote, SalesError } from "@/modules/sales/domain";
import type { DealView } from "@/modules/sales";
import { staffActionError } from "@/server/errors";
import { auditDiscount, discountLimit } from "@/server/discount";
import { DiscountError } from "@/shared/domain/discount";
import { env } from "@/config/env";
import { generateAccessPassword } from "@/lib/access-password";
import { accessMessage, staffLogin } from "@/lib/crm/access-message";
import { IdentityError } from "@/modules/identity/domain";
import { isManualChannel, type ManualChannel } from "@/shared/domain/channels";
import { admin } from "@/i18n/admin";
import { misspelled } from "@/server/spell";
import { clientOrderUrl } from "@/server/order-layout";
import { bookSpellWords, proofreadBook, PROOF_ITEMS_MAX, type ProofItem, type ProofSection } from "@/lib/proofread/book";
import { proofClientMessage } from "@/modules/authoring/domain";
import { chapterTitle } from "@/lib/content/themes";
import { hasOutline } from "@/lib/content/kinds";
import { isLocale } from "@/i18n/config";

export interface DealFormState {
  error?: string;
  ok?: string;
}

/** Итог действия по кнопке: отказ — текстом для сотрудника (тост), а не исключением (в проде от него остаётся только digest). */
export type DealActionResult = { ok: true; message?: string } | { ok: false; message: string };

/**
 * Текст отказа для сотрудника: нет прав или запись чужая/ничья (ForbiddenError), ошибка домена продаж, своё сообщение
 * действия по-русски (как ловит mobile()). null — неожиданная ошибка: её пробрасываем.
 */
function refusalText(err: unknown): string | null {
  if (ForbiddenError.is(err)) return err.message;
  if (err instanceof Error && err.constructor === Error && /[\u0400-\u04FF]/.test(err.message)) return err.message;
  return staffActionError(err, SalesError);
}

/** Действие по кнопке: отказ — { ok: false, message }, редирект и технические ошибки — дальше. */
async function refusable(run: () => Promise<DealActionResult>): Promise<DealActionResult> {
  try {
    return await run();
  } catch (err) {
    const message = refusalText(err);
    if (message === null) throw err;
    return { ok: false, message };
  }
}

/** Клиент сайта (не сотрудник), которого видит сотрудник: роль «только свои» — своего или неразобранного. */
async function visibleClient(staff: Staff, id: string) {
  const client = await container().reporting.clientById(id);
  return client && client.role === "user" && canSeeAssigned(staff, client.managerId) ? client : null;
}


/** Сделка, с которой сотрудник может работать: своя или любая у роли «все записи» (неразобранные себе не берут). */
async function loadDeal(staff: Staff, id: string) {
  const deal = await container().sales.deals.findById(uuid.parse(id));
  if (!deal) throw new Error("Сделка не найдена");
  assertWorkable(staff, deal.assigneeId);
  // Воронки роли: сделка чужой воронки — как будто её нет.
  if (!(await seesStage(staff, deal.stageId))) throw new ForbiddenError();
  return deal;
}


const dealSchema = z.object({
  title: z.string().trim().min(2, "Назовите сделку").max(200),
  contactName: z.string().trim().max(120).default(""),
  contactPhone: z.string().trim().max(40).default(""),
  contactEmail: z.union([z.literal(""), z.string().trim().email("Некорректный e-mail").max(200)]).default(""),
  amount: z.coerce.number().int().min(0).max(MAX_PAYMENT).default(0),
  source: z.enum(dealSources).default("manual"),
  stageId: z.union([z.literal(""), uuid]).default(""),
  assigneeId: z.union([z.literal(""), uuid]).default(""),
  clientId: z.union([z.literal(""), uuid]).default(""),
});

export async function createDealAction(_: DealFormState, form: FormData): Promise<DealFormState> {
  const staff = await assertStaff("deals.edit");
  const parsed = dealSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  // Сделка на клиента — только на видимого клиента сайта (не сотрудника, не чужого у роли «только свои»).
  const client = d.clientId ? await visibleClient(staff, d.clientId) : null;
  if (d.clientId && !client) return { error: "Клиент не найден" };
  // Номер клиента скрыт ролью — поля телефона в форме нет: номер сервер берёт у клиента сам.
  const phone = client && !form.has("contactPhone") ? normalizePhone(client.phone ?? "") : d.contactPhone ? normalizePhone(d.contactPhone) : "";
  if (d.contactPhone && phone.length < 10) return { error: "Проверьте номер телефона" };
  // Тариф договорённости — необязательный: с ним бюджет сравнивается с прайсом этого тарифа, а не самого дорогого.
  const plan = String(form.get("plan") ?? "") || null;
  if (plan && !getPlan(plan)) return { error: "Выберите тариф из списка" };
  let assigneeId = d.assigneeId || staff.user.id;
  if (assigneeId !== staff.user.id && !canAssignOthers(staff)) assigneeId = staff.user.id;
  // Сделка «вручную» или с тарифом договорённости и бюджетом — договорённость: клиент купит по этой цене (лимит скидки).
  // Воронки роли: новая сделка — только на этап своей воронки (без этапа сделка встаёт в первую воронку — её роль может не видеть).
  if (staff.context.pipelines && !(await seesStage(staff, d.stageId || null))) return { error: "Выберите этап своей воронки" };
  const limit = await discountLimit(staff);
  let deal;
  try {
    deal = await container().sales.deals.create({
      title: d.title,
      source: d.source,
      clientId: d.clientId || null,
      contactName: d.contactName,
      contactPhone: phone || null,
      contactEmail: d.contactEmail || null,
      amount: d.amount,
      assigneeId,
      createdById: staff.user.id,
      stageId: d.stageId || undefined,
      maxDiscountPercent: limit,
      agreedPlan: plan,
    });
  } catch (err) {
    // Без тарифа — подсказать выбрать его здесь же, в форме: блока «Оплата» у сделки ещё нет.
    if (DiscountError.is(err)) return { error: admin.discountOverLimit(...(err.params as [number, number, boolean]), "newDeal") };
    throw err;
  }
  await auditDiscount(staff, { entity: "deal", id: deal.id }, dealPrice(plan, d.source, d.amount), limit, "deal", { number: deal.number });
  // У клиента уже была «пустая» заявка (из чата, звонка, сайта) — она вливается в эту сделку, а не остаётся дублем.
  if (d.amount > 0 || plan) await container().sales.deals.absorbRequests(deal.id, staff.user.id).catch((err) => console.error("[deals] absorb", err));
  redirect(`/admin/deals/${deal.id}`);
}

/** Правка полей карточки сделки (без этапа и ответственного — для них отдельные действия с историей). */
export async function updateDealAction(_: DealFormState, form: FormData): Promise<DealFormState> {
  const staff = await assertStaff("deals.edit");
  let deal;
  try {
    deal = await loadDeal(staff, String(form.get("id") ?? ""));
  } catch (err) {
    // Чужая или ничья сделка — текстом под формой, а не экраном ошибки.
    const error = refusalText(err);
    if (error === null) throw err;
    return { error };
  }
  const parsed = dealSchema.pick({ title: true, contactName: true, contactPhone: true, contactEmail: true, amount: true, source: true }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  // Сотрудник без права видеть контакты не получает поля телефона/e-mail — сохраняем прежние значения.
  const editContacts = form.has("contactPhone") && can(staff, "clients.contacts");
  const phone = d.contactPhone ? normalizePhone(d.contactPhone) : "";
  if (editContacts && d.contactPhone && phone.length < 10) return { error: "Проверьте номер телефона" };
  const extraPhones = editContacts
    ? [...new Set(String(form.get("extraPhones") ?? "").split(/[,;\n]/).map((p) => normalizePhone(p)).filter((p) => p.length >= 10 && p !== phone))].slice(0, 5)
    : deal.extraPhones;
  const customFields = readFieldValues(await listFields("deal"), form, deal.customFields);
  const tags = [...new Set(String(form.get("tags") ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12).map((t) => t.slice(0, 30));
  // Бюджет сделки с тарифом договорённости (или «вручную») — цена продажи: лимит скидки сотрудника.
  const limit = await discountLimit(staff);
  let price;
  try {
    price = await container().sales.deals.edit(
      deal.id,
      { title: d.title, contactName: d.contactName, amount: d.amount, source: d.source, tags, customFields, contacts: editContacts ? { phone: phone || null, email: d.contactEmail || null, extraPhones } : undefined },
      staff.user.id,
      limit,
    );
  } catch (err) {
    const message = staffActionError(err, DiscountError);
    if (message) return { error: message };
    throw err;
  }
  await auditDiscount(staff, { entity: "deal", id: deal.id }, price, limit, "budget", { number: deal.number, from: deal.amount });
  return { ok: "Сохранено" };
}

/**
 * Тариф договорённости. Клиент оформляет заказ по договорённости только на него. Пока по сделке нет заказа, тариф можно сменить;
 * пустое значение снимает фиксацию (клиент выберет тариф сам). amount — новая сумма договорённости вместе с тарифом (перешёл
 * на дорогой тариф и доплатил): без неё сумма прежняя, и разница с прайсом считается скидкой, а доплата — переплатой.
 */
export async function setDealAgreedPlanAction(dealId: string, plan: string | null, amount?: number | null): Promise<{ ok: boolean; message?: string }> {
  const staff = await assertStaff("deals.edit");
  const deal = await loadDeal(staff, dealId);
  if (deal.orderId) return { ok: false, message: "По сделке уже оформлен заказ: тариф не изменить" };
  const value = plan || null;
  if (value && !getPlan(value)) return { ok: false, message: "Выберите тариф из списка" };
  if (amount != null && (!Number.isInteger(amount) || amount < 1 || amount > 10_000_000)) return { ok: false, message: "Проверьте сумму договорённости" };
  // Сумма сделки (новая, если передана) сравнивается с прайсом нового тарифа: дорогой тариф по старой цене — та же скидка (лимит).
  const limit = await discountLimit(staff);
  let changed;
  try {
    changed = await container().sales.deals.changeAgreedPlan(deal.id, value, limit, amount != null ? { value: amount, actorId: staff.user.id } : undefined);
  } catch (err) {
    const message = staffActionError(err, DiscountError);
    if (message) return { ok: false, message };
    throw err;
  }
  if (!changed) return { ok: false, message: "Не удалось сохранить тариф" };
  const { before, amountBefore } = changed;
  const repriced = amount != null && amount !== amountBefore;
  await container().sales.deals.note(deal, `Тариф договорённости: ${before ?? "не указан"} → ${value ?? "не указан"}`, staff.user.id, "system");
  await audit(staff, "deal.plan", "deal", deal.id, repriced ? { from: before, to: value, amountFrom: amountBefore, amount } : { from: before, to: value });
  if (before !== value || repriced) await auditDiscount(staff, { entity: "deal", id: deal.id }, changed.price, limit, "plan", { number: deal.number, from: before });
  return { ok: true };
}

/**
 * Тираж договорённости: сколько экземпляров одной книги покрывает сумма сделки (1 — обычная книга). Пока по сделке нет заказа.
 * Сумма сравнивается с прайсом тиража (первый экземпляр по цене тарифа, остальные — допэкземпляры): сверх лимита скидки — отказ.
 */
export async function setDealAgreedCopiesAction(dealId: string, copies: number): Promise<{ ok: boolean; message?: string }> {
  const staff = await assertStaff("deals.edit");
  const deal = await loadDeal(staff, dealId);
  if (deal.orderId) return { ok: false, message: "По сделке уже оформлен заказ: условия не изменить" };
  const value = Math.floor(Number(copies));
  if (!Number.isInteger(value) || value < 1 || value > MAX_COPIES) return { ok: false, message: `Экземпляров — от 1 до ${MAX_COPIES}` };
  const limit = await discountLimit(staff);
  let changed;
  try {
    changed = await container().sales.deals.changeAgreedCopies(deal.id, value, limit);
  } catch (err) {
    const message = staffActionError(err, DiscountError);
    if (message) return { ok: false, message };
    throw err;
  }
  if (!changed) return { ok: false, message: "Не удалось сохранить тираж" };
  if (changed.before !== value) {
    await container().sales.deals.note(deal, agreementLabels.changed(changed.before, value), staff.user.id, "system");
    await audit(staff, "deal.copies", "deal", deal.id, { from: changed.before, to: value });
    await auditDiscount(staff, { entity: "deal", id: deal.id }, changed.price, limit, "copies", { number: deal.number, from: changed.before });
  }
  return { ok: true };
}

/** Что по договорённости бесплатно (упаковка, доставка). Пока по сделке нет заказа; недоступное тарифу не сохраняется. */
export async function setDealAgreedGiftsAction(dealId: string, gifts: string[]): Promise<{ ok: boolean; message?: string }> {
  const staff = await assertStaff("deals.edit");
  const deal = await loadDeal(staff, dealId);
  if (deal.orderId) return { ok: false, message: "По сделке уже оформлен заказ: условия не изменить" };
  const plan = await container().sales.agreedPlan.get(deal.id);
  const value = plan ? giftsForPlan(plan, readGifts(gifts)) : readGifts(gifts);
  if (!(await container().sales.changeAgreedGifts(deal.id, value, staff.user.id))) return { ok: false, message: "Не удалось сохранить" };
  await audit(staff, "deal.gifts", "deal", deal.id, { gifts: value });
  return { ok: true };
}

/**
 * Примечание к сделке (свободный текст в карточке). before — текст, от которого сотрудник начинал правку: если его за это
 * время сменил другой, ничего не затираем и просим обновить карточку.
 */
export async function setDealNoteAction(dealId: string, note: string, before: string): Promise<{ ok: boolean; message?: string; note?: string }> {
  const staff = await assertStaff("deals.edit");
  const input = z.object({ note: z.string().max(DEAL_NOTE_MAX * 2), before: z.string().max(DEAL_NOTE_MAX * 4) }).safeParse({ note, before });
  if (!input.success) return { ok: false, message: `Примечание — до ${DEAL_NOTE_MAX} знаков` };
  let deal;
  try {
    deal = await loadDeal(staff, dealId);
  } catch (err) {
    const message = refusalText(err);
    if (message === null) throw err;
    return { ok: false, message };
  }
  const value = normalizeDealNote(input.data.note);
  const saved = await container().sales.dealNote.set(deal.id, value, input.data.before);
  if (saved === "missing") return { ok: false, message: "Сделка не найдена" };
  if (saved === "changed") return { ok: false, message: "Примечание уже изменил другой сотрудник — обновите страницу и проверьте текст" };
  await audit(staff, "deal.note", "deal", deal.id, { length: value.length });
  return { ok: true, note: value };
}

/** Неразобранная заявка в работу (кнопка «Принять» и перенос на её же этап): её диалоги — тому же ответственному. */
async function acceptDeal(staff: Staff, deal: { id: string; clientId: string | null }) {
  const accepted = await container().sales.deals.acceptByStaff(deal.id, staff.user.id);
  if (!accepted) return;
  await container().messaging.chats.assignDealConversations(deal.id, accepted.assigneeId ?? staff.user.id);
}

export async function moveDealAction(dealId: string, stageId: string, lostReason?: string): Promise<DealActionResult> {
  const staff = await assertStaff("deals.edit");
  return refusable(async () => {
    const deal = await loadDeal(staff, dealId);
    const stage = await container().sales.deals.stage(uuid.parse(stageId));
    if (!stage || !(await seesStage(staff, stage.id))) return { ok: false, message: "Этап не найден" };
    if (stage.kind === "lost" && !lostReason?.trim()) return { ok: false, message: "Укажите причину отказа" };
    // Неразобранную заявку бросили на её же этап — это «Принять»: move() на том же этапе ничего не меняет.
    if (deal.unsorted && stage.id === deal.stageId) {
      await acceptDeal(staff, deal);
      return { ok: true };
    }
    await container().sales.deals.move(deal.id, stage.id, staff.user.id, lostReason?.trim().slice(0, 200));
    // Ничью сделку двигает только руководитель — она становится его (менеджеры ничьи себе не берут).
    if (!deal.assigneeId) await container().sales.deals.assign(deal.id, staff.user.id, { actorId: staff.user.id });
    return { ok: true };
  });
}

export async function assignDealAction(dealId: string, assigneeId: string | null): Promise<DealActionResult> {
  const staff = await assertStaff("deals.edit");
  return refusable(async () => {
    const deal = await loadDeal(staff, dealId);
    const next = assigneeId ? uuid.parse(assigneeId) : null;
    if (!canAssignOthers(staff) && next !== staff.user.id) throw new ForbiddenError();
    if (next) {
      const u = await container().access.queries.activeStaff(next);
      if (!u) return { ok: false, message: "Сотрудник не найден" };
      await container().sales.deals.note(deal, `Ответственный: ${u.name || u.email}`, staff.user.id);
      if (next !== staff.user.id) await notify([next], { kind: "deal", title: `Вам передали сделку Д${deal.number}`, body: deal.title, link: `/admin/deals/${deal.id}` });
    }
    await container().sales.deals.assign(deal.id, next, { actorId: staff.user.id });
    if (next !== deal.assigneeId) await audit(staff, "deal.assign", "deal", deal.id, { number: deal.number, from: deal.assigneeId, to: next });
    return { ok: true };
  });
}

/**
 * Передать купившего клиента отделу сервиса: продавец (нынешний ответственный) запоминается как sellerId — продажа
 * в отчётах остаётся за ним, сделка и клиент переходят к сотруднику сервиса с наименьшей загрузкой. Причина смены
 * ответственного — «manual» (автоматика после оплаты зовёт handToService сама, с причиной «paid»).
 */
export async function handToServiceAction(dealId: string): Promise<DealActionResult> {
  const staff = await assertStaff("deals.edit");
  return refusable(async () => {
    const deal = await loadDeal(staff, dealId);
    if (!deal.assigneeId) return { ok: false, message: "Сделка без ответственного — сначала назначьте, тогда он останется продавцом" };
    const agent = await container().sales.funnel.serviceAgent();
    if (!agent) return { ok: false, message: "Нет активных сотрудников отдела сервиса" };
    if (deal.assigneeId === agent.id) return { ok: false, message: "Сделку уже ведёт отдел сервиса" };
    await container().sales.deals.note(deal, `Ответственный — отдел сервиса: ${agent.name}. Продажа остаётся за продавцом.`, staff.user.id);
    await container().sales.deals.handToService(deal.id, agent.id, staff.user.id, "manual");
    await notify([agent.id], { kind: "deal", title: `Вам передали сделку Д${deal.number}`, body: deal.title, link: `/admin/deals/${deal.id}` });
    await audit(staff, "deal.hand_to_service", "deal", deal.id, { number: deal.number, agent: agent.id });
    return { ok: true };
  });
}

/**
 * Вернуть сделку продавцу: отдел сервиса больше не ведёт клиента (продавец вернулся к своему заказу или заказ отменён).
 * Может и сам продавец — нить «кто продал» остаётся за ним, — и роль «все записи». Продавец (sellerId) не стирается:
 * выручка и планы — по-прежнему за ним.
 */
export async function returnToSellerAction(dealId: string): Promise<DealActionResult> {
  const staff = await assertStaff("deals.edit");
  return refusable(async () => {
    const deal = await container().sales.deals.findById(uuid.parse(dealId));
    if (!deal) return { ok: false, message: "Сделка не найдена" };
    // Карточку видит продавец даже после передачи в сервис; «все записи» — любую. Others — отказ.
    if (!(await canSeeDeal(staff, deal)) || (!canAssignOthers(staff) && deal.sellerId !== staff.user.id)) throw new ForbiddenError();
    const out = await container().sales.deals.returnToSeller(deal.id, staff.user.id, "manual");
    if (!out) return { ok: false, message: "Возвращать некому: продавец не записан или уже ведёт сделку" };
    await audit(staff, "deal.return_to_seller", "deal", deal.id, { number: deal.number, seller: deal.sellerId });
    return { ok: true };
  });
}

/** Сделку не удалить: по ней приняты деньги или есть счёт из чата, по которому заплатили или ещё могут заплатить. */
const holdsMoney = (err: unknown): err is Error => SalesError.is(err) && (err.code === "dealHasPayments" || err.code === "dealHasInvoice");

export async function deleteDealAction(dealId: string): Promise<{ error: string } | void> {
  const staff = await assertStaff("deals.delete");
  const deal = await loadDeal(staff, dealId);
  try {
    await container().sales.deals.delete(deal.id);
  } catch (err) {
    // Деньги или счёт клиента (ждёт оплаты, оплачен) — сделку не удаляем: понятный текст вместо 500 (409).
    if (holdsMoney(err)) return { error: err.message };
    throw err;
  }
  await audit(staff, "deal.delete", "deal", deal.id, { number: deal.number, title: deal.title, amount: deal.amount });
  redirect("/admin/deals");
}

/** Колонка этапа на доске свёрнута по умолчанию: у каждого сотрудника, пока он сам её не развернёт (выбор помнит браузер). */
export async function setStageCollapsedAction(stageId: string, collapsed: boolean): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("settings.manage");
  const id = uuid.parse(stageId);
  await container().sales.pipelines.setCollapsed(id, collapsed === true);
  await audit(staff, "settings.update", "stage", id, { collapsed: collapsed === true });
  return { ok: true };
}

/** Привязать сделку к клиенту (например, по номеру из чата нашёлся аккаунт на сайте). */
export async function linkDealClientAction(dealId: string, clientId: string | null): Promise<DealActionResult> {
  const staff = await assertStaff("deals.edit", "clients.view");
  return refusable(async () => {
    const deal = await loadDeal(staff, dealId);
    // Привязать можно только клиента сайта, которого сотрудник видит: не сотрудника и не чужого клиента у роли «только свои».
    const client = clientId ? await visibleClient(staff, uuid.parse(clientId)) : null;
    if (clientId && !client) return { ok: false, message: "Клиент не найден" };
    await container().sales.deals.linkClient(deal.id, client?.id ?? null);
    return { ok: true };
  });
}

// ─── этапы воронки ─────────────────────────────────────────────────────────

const stageSchema = z.object({
  id: z.union([z.literal(""), uuid]).default(""),
  name: z.string().trim().min(1, "Название этапа").max(40),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#9a8f86"),
  milestone: z.union([z.enum(STAGE_MILESTONES), z.literal("")]).default(""),
  pipelineId: z.union([z.literal(""), uuid]).default(""),
  // Задача при входе и подсказка — только из формы этапа; другие формы их не шлют, и тогда они не меняются.
  taskTitle: z.string().max(STAGE_TASK_TITLE_MAX * 2).optional(),
  taskDays: z.coerce.number().int().min(0).max(STAGE_TASK_DAYS_MAX).optional(),
  hint: z.string().max(STAGE_HINT_MAX * 2).optional(),
});

export async function saveStageAction(_: DealFormState, form: FormData): Promise<DealFormState> {
  const staff = await assertStaff("settings.manage");
  const parsed = stageSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, name, color, taskTitle, taskDays, hint } = parsed.data;
  await container().sales.pipelines.saveStage({ id: id || null, pipelineId: parsed.data.pipelineId || null, name, color, milestone: parsed.data.milestone || null, taskTitle, taskDays, hint });
  await audit(staff, "settings.update", "stage", id || null, { name });
  return { ok: "Сохранено" };
}

/**
 * Куда падает новая заявка из этого источника (мессенджер, звонок, сайт, повторная продажа): этап «в работе» основной
 * воронки; пустой — первый этап. Настройка «crm.entryStages».
 */
export async function saveEntryStageAction(group: string, stageId: string): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("settings.manage");
  if (!(group in entryGroups)) return { error: "Неизвестный источник заявок" };
  if (stageId) {
    const first = (await container().sales.queries.listPipelines())[0];
    const stage = (await container().sales.queries.listStages(first.id)).find((s) => s.id === stageId);
    if (!stage || stage.kind !== "open") return { error: "Заявка может падать только на этап «в работе» основной воронки" };
  }
  let map: Record<string, string> = {};
  try {
    map = JSON.parse((await getSetting("crm.entryStages")) || "{}") as Record<string, string>;
  } catch {
    map = {};
  }
  if (stageId) map[group] = stageId;
  else delete map[group];
  await saveSettings({ "crm.entryStages": JSON.stringify(map) }, staff.user.id);
  await audit(staff, "settings.update", "settings", "crm.entryStages", { group, stageId });
  return { ok: true };
}

export async function moveStageAction(id: string, dir: -1 | 1) {
  await assertStaff("settings.manage");
  await container().sales.pipelines.moveStage(uuid.parse(id), dir);
}

export async function deleteStageAction(id: string) {
  const staff = await assertStaff("settings.manage");
  const stage = await container().sales.pipelines.deleteStage(uuid.parse(id));
  if (!stage) return;
  await audit(staff, "settings.update", "stage", stage.id, { deleted: stage.name });
}

// ─── неразобранное и дубли ─────────────────────────────────────────────────

/** Принять заявку из «Неразобранного»: в работу, ответственный — тот, кто принял (если не был назначен). */
export async function acceptDealAction(dealId: string): Promise<DealActionResult> {
  const staff = await assertStaff("deals.edit");
  return refusable(async () => {
    await acceptDeal(staff, await loadDeal(staff, dealId));
    return { ok: true };
  });
}

/**
 * Отклонить заявку (spam — номер больше не создаёт заявок). Руководитель (право удалять сделки) — сразу: сделка удаляется,
 * переписка и звонки остаются. Менеджер только предлагает: сделка остаётся с отметкой, руководителям — уведомление.
 */
export async function rejectDealAction(dealId: string, spam: boolean, reason = ""): Promise<{ requested: boolean; message: string; deleted?: boolean }> {
  const staff = await assertStaff("deals.edit");
  const deal = await loadDeal(staff, dealId);
  if (!deal.unsorted) throw new Error("Отклонить можно только неразобранную заявку — закройте сделку как «Отказ»");
  const why = z.string().trim().max(200).parse(reason);
  if (!can(staff, "deals.delete")) {
    await container().sales.deals.requestRejection(deal.id, spam ? "spam" : "reject", staff.user.id, why);
    await audit(staff, spam ? "deal.spam_request" : "deal.reject_request", "deal", deal.id, { number: deal.number, title: deal.title, reason: why });
    await staffNotifier.notifyAllWith("deals.delete", { kind: "deal", title: `${spam ? "Спам?" : "Отклонить?"} Заявка Д${deal.number}`, body: `${staffLabel(staff.user)} предлагает ${spam ? "отметить спамом" : "отклонить"}: ${deal.title}${why ? ` — ${why}` : ""}`, link: `/admin/deals/${deal.id}` });
    return { requested: true, message: "Отправлено руководителю — заявка останется у вас, пока он не решит" };
  }
  if (spam) await container().messaging.chats.blockDealContacts(deal.id, deal.contactPhone, staff.user.id);
  // Те же правила, что у удаления: деньги или счёт клиента — заявка не удаляется, а закрывается «отказом» (открытый счёт отменится).
  const result = await container().sales.deals.reject(deal.id, { kind: spam ? "spam" : "reject", reason: why, actorId: staff.user.id });
  const kept = result?.deleted === false ? result.kept : null;
  await audit(staff, spam ? "deal.spam" : "deal.reject", "deal", deal.id, { number: deal.number, title: deal.title, phone: deal.contactPhone, reason: why, ...(kept ? { kept } : {}) });
  if (kept) return { requested: false, deleted: false, message: `${spam ? "Номер в спаме. " : ""}Заявка не удалена (${kept}) — закрыта «отказом»` };
  return { requested: false, deleted: true, message: spam ? "Номер в спаме, заявка удалена" : "Заявка отклонена" };
}

/** Руководитель не согласился отклонять: заявка остаётся в работе у менеджера. */
export async function declineRejectionAction(dealId: string) {
  const staff = await assertStaff("deals.edit", "deals.delete");
  const deal = await loadDeal(staff, dealId);
  await container().sales.deals.declineRejection(deal.id, staff.user.id);
  await audit(staff, "deal.request_declined", "deal", deal.id, { number: deal.number });
  if (deal.assigneeId) await notify([deal.assigneeId], { kind: "deal", title: `Заявка Д${deal.number} остаётся в работе`, body: "Руководитель не стал её отклонять — ответьте клиенту", link: `/admin/deals/${deal.id}` });
}

/** Снимок сделки для журнала — без контактов: журнал могут видеть роли, которым номера клиентов скрыты (номер дубля и так становится доп. номером целевой). */
const CONTACT_KEYS = new Set(["contactPhone", "contactEmail", "extraPhones"]);
const mergeSnapshot = (deal: DealView) => Object.fromEntries(Object.entries(deal).filter(([key]) => !CONTACT_KEYS.has(key)));

/**
 * Слить дубль source в target. Закрытую source (успех или отказ) не сливаем — текст сотруднику вместо ошибки сервера.
 * В журнал — снимки обеих сделок «до»: слитую сделку можно восстановить вручную.
 */
export async function mergeDealAction(targetId: string, sourceId: string): Promise<{ error: string } | void> {
  const staff = await assertStaff("deals.edit", "deals.delete");
  const target = await loadDeal(staff, targetId);
  const source = await loadDeal(staff, sourceId);
  let before: { target: DealView; source: DealView };
  try {
    before = await container().sales.deals.merge(target.id, source.id, staff.user.id);
  } catch (err) {
    const error = staffActionError(err, SalesError);
    if (error === null) throw err;
    return { error };
  }
  await audit(staff, "deal.merge", "deal", target.id, { merged: source.number, title: source.title, before: { target: mergeSnapshot(before.target), source: mergeSnapshot(before.source) } });
}

/** Убрать номер из стоп-листа (ошибочно отклонили как спам или клиент снова согласен на сообщения). */
export async function unblockAction(value: string) {
  const staff = await assertStaff("settings.manage");
  await container().messaging.chats.unblock(z.string().min(1).max(100).parse(value));
  await audit(staff, "settings.update", "blocklist", value, { removed: true });
}

const blocklistInput = z.object({ phone: z.string().max(40), reason: z.enum(["spam", "no_marketing"]), note: z.string().trim().max(300).default("") });

/** Номер в стоп-лист вручную («Интеграции» → CRM): спам или «не писать первым», с причиной. */
export async function addBlocklistAction(input: z.input<typeof blocklistInput>): Promise<{ ok: boolean; message: string }> {
  const staff = await assertStaff("settings.manage");
  const parsed = blocklistInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: admin.badForm };
  const { reason, note } = parsed.data;
  const phone = normalizePhone(parsed.data.phone);
  if (phone.length < 10 || phone.length > 15) return { ok: false, message: admin.blocklistPhoneInvalid };
  await container().messaging.chats.blockPhone(phone, reason, staff.user.id, note || null);
  await audit(staff, "settings.update", "blocklist", phone, { added: reason, ...(note ? { note } : {}) });
  return { ok: true, message: reason === "spam" ? "Номер в спаме" : "Номер в стоп-листе: первыми не пишем" };
}

// ─── воронки ───────────────────────────────────────────────────────────────

/** Новая воронка сразу с минимальным набором этапов: в работе, успех, отказ. */
export async function createPipelineAction(_: DealFormState, form: FormData): Promise<DealFormState> {
  const staff = await assertStaff("settings.manage");
  const name = z.string().trim().min(2, "Название воронки").max(40).safeParse(form.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };
  const p = await container().sales.pipelines.createPipeline(name.data);
  await audit(staff, "settings.update", "pipeline", p.id, { created: p.name });
  redirect(`/admin/deals/stages?p=${p.id}`);
}

export async function renamePipelineAction(id: string, name: string) {
  const staff = await assertStaff("settings.manage");
  const clean = z.string().trim().min(2).max(40).parse(name);
  await container().sales.pipelines.renamePipeline(uuid.parse(id), clean);
  await audit(staff, "settings.update", "pipeline", id, { name: clean });
}

export async function deletePipelineAction(id: string) {
  const staff = await assertStaff("settings.manage");
  const pid = uuid.parse(id);
  await container().sales.pipelines.deletePipeline(pid);
  await audit(staff, "settings.update", "pipeline", pid, { deleted: true });
  redirect("/admin/deals/stages");
}

/** Перенести сделку в другую воронку — на её первый этап «в работе». */
export async function movePipelineAction(dealId: string, pipelineId: string) {
  const staff = await assertStaff("deals.edit");
  const deal = await loadDeal(staff, dealId);
  const first = await container().sales.deals.stageOfKind("open", uuid.parse(pipelineId));
  if (!first) throw new Error("В воронке нет этапов «в работе»");
  await container().sales.deals.move(deal.id, first.id, staff.user.id);
}

// ─── массовые действия и сохранённые фильтры ───────────────────────────────

const bulkSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("stage"), stageId: uuid, reason: z.string().trim().max(200).optional() }),
  z.object({ op: z.literal("assign"), userId: z.union([uuid, z.null()]) }),
  z.object({ op: z.literal("tag"), tag: z.string().trim().toLowerCase().min(1).max(30) }),
  z.object({ op: z.literal("delete") }),
]);

/** Массовое действие над выбранными сделками. Недоступные роли сделки молча пропускаются. */
export async function bulkDealsAction(ids: string[], input: z.input<typeof bulkSchema>): Promise<{ done: number; skipped: number; error?: string }> {
  const req = bulkSchema.parse(input);
  const staff = await assertStaff(req.op === "delete" ? "deals.delete" : "deals.edit");
  const list = z.array(uuid).max(500).parse(ids);
  // Отказ до начала — текстом (тост), а не исключением: в проде от исключения остаётся только digest.
  const refuse = (error: string) => ({ done: 0, skipped: list.length, error });
  if (req.op === "assign" && req.userId !== staff.user.id && !canAssignOthers(staff)) return refuse(new ForbiddenError().message);
  if (req.op === "stage") {
    const stage = await container().sales.deals.stage(req.stageId);
    if (!stage || !(await seesStage(staff, stage.id))) return refuse("Этап не найден");
    if (stage.kind === "lost" && !req.reason) return refuse("Укажите причину отказа");
  }
  // Новый ответственный — действующий сотрудник (как у одиночного назначения), проверяем один раз на всю пачку.
  const target = req.op === "assign" && req.userId ? await container().access.queries.activeStaff(req.userId) : null;
  if (req.op === "assign" && req.userId && !target) return refuse("Сотрудник не найден");
  let done = 0;
  let skipped = 0;
  const handed: { id: string; number: number }[] = [];
  const deals = new Map((await container().sales.deals.findByIds(list)).map((d) => [d.id, d]));
  for (const id of list) {
    const deal = deals.get(id);
    if (!deal || (staff.scope !== "all" && deal.assigneeId !== staff.user.id) || !(await seesStage(staff, deal.stageId))) {
      skipped++;
      continue;
    }
    if (req.op === "stage") await container().sales.deals.move(deal.id, req.stageId, staff.user.id, req.reason);
    else if (req.op === "assign") {
      // История сделки — как у одиночного назначения; уже его сделка — без записи и уведомления.
      if (target && deal.assigneeId !== target.id) {
        await container().sales.deals.note(deal, `Ответственный: ${target.name || target.email}`, staff.user.id);
        handed.push({ id: deal.id, number: deal.number });
      }
      await container().sales.deals.assign(deal.id, req.userId, { actorId: staff.user.id });
    } else if (req.op === "tag") await container().sales.deals.addTag(deal.id, req.tag);
    else {
      try {
        await container().sales.deals.delete(deal.id);
      } catch (err) {
        // Сделку с деньгами или со счётом, который ждёт оплаты или оплачен, не удаляем — она в «пропущено».
        if (!holdsMoney(err)) throw err;
        skipped++;
        continue;
      }
    }
    done++;
  }
  if (req.op === "delete" || req.op === "assign") await audit(staff, `deal.bulk_${req.op}`, "deal", null, { count: done, ...(req.op === "assign" ? { to: req.userId } : {}) });
  // Одно уведомление на пачку, а не по сделке: «Вам передали 12 сделок».
  if (target && target.id !== staff.user.id && handed.length)
    await notify([target.id], {
      kind: "deal",
      title: handed.length === 1 ? `Вам передали сделку Д${handed[0].number}` : `Вам передали сделки: ${handed.length}`,
      body: `Д${handed.slice(0, 10).map((d) => d.number).join(", Д")}${handed.length > 10 ? " и другие" : ""} — передал(а) ${staffLabel(staff.user)}`,
      link: handed.length === 1 ? `/admin/deals/${handed[0].id}` : "/admin/deals?mine=1&view=list",
    });
  return { done, skipped };
}

export async function saveViewAction(name: string, query: string, shared: boolean) {
  const staff = await assertStaff("deals.view");
  const clean = z.string().trim().min(1, "Название фильтра").max(40).parse(name);
  // Сохраняем только параметры фильтра, без страницы и мусора.
  const params = new URLSearchParams(query);
  const allowed = new URLSearchParams();
  for (const [k, v] of params) if (/^(mine|a|src|q|view|p|task|stale|cf_[a-z0-9_]+)$/.test(k) && v) allowed.set(k, v.slice(0, 100));
  await container().sales.savedViews.add({ userId: staff.user.id, name: clean, query: allowed.toString(), shared: shared && staff.scope === "all" });
}

export async function deleteViewAction(id: string) {
  const staff = await assertStaff("deals.view");
  const view = await container().sales.savedViews.find(uuid.parse(id));
  if (!view) return;
  if (view.userId !== staff.user.id && !can(staff, "settings.manage")) throw new ForbiddenError();
  await container().sales.savedViews.delete(view.id);
}

// ─── клиент из сделки ──────────────────────────────────────────────────────

const fromDealSchema = z.object({
  name: z.string().trim().min(1, "Укажите имя клиента").max(100),
  email: z.union([z.literal(""), z.string().trim().email("Проверьте адрес почты").max(200)]).default(""),
  locale: z.enum(locales).default("ru"),
  channel: z.string().refine(isManualChannel, "Укажите, откуда пришёл клиент (канал продаж)"),
});

export type ClientFromDealState = { error?: string; existingId?: string; done?: { clientId: string; loginText: string; password: string; message: string } };

/**
 * Завести аккаунт клиента прямо из сделки: телефон — из сделки (сервер берёт его сам, менеджер мог его и не видеть),
 * ответственный — ответственный сделки. Сделка и её переписка привязываются к клиенту. Пароль показывается один раз.
 */
export async function createClientFromDealAction(dealId: string, _: ClientFromDealState, form: FormData): Promise<ClientFromDealState> {
  const staff = await assertStaff("clients.create", "deals.edit");
  const deal = await loadDeal(staff, dealId);
  if (deal.clientId) return { error: "Сделка уже привязана к клиенту", existingId: deal.clientId };
  const phone = normalizePhone(deal.contactPhone);
  if (phone.length < 10) return { error: "В сделке нет номера телефона клиента — добавьте его в контакт сделки" };
  const parsed = fromDealSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const password = generateAccessPassword();
  let account: { clientId: string; login: string };
  try {
    account = await container().clients.onboarding.onboardFromDeal(
      { dealId: deal.id, name: d.name, phone, email: d.email, locale: d.locale, password, channel: d.channel as ManualChannel, assigneeId: deal.assigneeId ?? staff.user.id },
      { userId: staff.user.id, name: staff.user.name || staff.user.email, seesAll: staff.scope === "all", allTasks: can(staff, "tasks.all") },
    );
  } catch (err) {
    if (IdentityError.is(err)) {
      if (err.code === "exists") return { error: "Клиент с таким телефоном или почтой уже есть — привяжите сделку к нему", existingId: (err as unknown as { existingId?: string }).existingId };
      if (err.code === "phone") return { error: "Проверьте номер телефона в сделке" };
      if (err.code === "email") return { error: "Проверьте адрес почты" };
    }
    throw err;
  }
  await audit(staff, "client.create", "client", account.clientId, { deal: deal.number, channel: d.channel, fromDeal: true });
  const loginUrl = `${env.appUrl}${localizePath("/login", d.locale)}`;
  return { done: { clientId: account.clientId, loginText: staffLogin(account.login, can(staff, "clients.contacts")), password, message: accessMessage({ name: d.name, login: account.login, password, loginUrl, locale: d.locale, hideLogin: !can(staff, "clients.contacts") }) } };
}

const stageOrderSchema = z.object({
  on: z.boolean(),
  workStageId: z.string().max(40),
  silentStageId: z.string().max(40),
  paidStageId: z.string().max(40),
  pushStageId: z.string().max(40).default(""),
  laterStageId: z.string().max(40).default(""),
  mailingStageId: z.string().max(40).default(""),
  silentDays: z.coerce.number().int().min(1, "Дней — от 1").max(STAGE_ORDER_LIMITS.silentDays, `Дней — не больше ${STAGE_ORDER_LIMITS.silentDays}`),
  lostDays: z.coerce.number().int().min(2, "Дней — от 2").max(STAGE_ORDER_LIMITS.lostDays, `Дней — не больше ${STAGE_ORDER_LIMITS.lostDays}`),
});

/**
 * «Порядок в воронке» (настройка crm.stageOrder): сделки основной воронки сами идут по этапам вслед за перепиской и
 * оплатой. Этапы — только «в работе» основной воронки; «не отвечает» и «в работе» — разные; отказ позже, чем «не отвечает».
 */
export async function saveStageOrderAction(input: z.input<typeof stageOrderSchema>): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("settings.manage");
  const parsed = stageOrderSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const first = (await container().sales.queries.listPipelines())[0];
  const open = (await container().sales.queries.listStages(first.id)).filter((s) => s.kind === "open").map((s) => s.id);
  if (d.on) {
    if (!open.includes(d.workStageId) || !open.includes(d.silentStageId)) return { error: "Выберите этапы «в работе» и «не отвечает»" };
    if (d.workStageId === d.silentStageId) return { error: "«В работе» и «не отвечает» — разные этапы" };
    if (d.lostDays <= d.silentDays) return { error: "Отказ — позже, чем «не отвечает»" };
  }
  if (d.paidStageId && !open.includes(d.paidStageId)) return { error: "Этап для оплаченных — из этапов «в работе» основной воронки" };
  const warm = [d.pushStageId, d.laterStageId, d.mailingStageId].filter(Boolean);
  if (warm.some((id) => !open.includes(id))) return { error: "«Дожим», «напомнить позже» и «рассылки» — из этапов «в работе» основной воронки" };
  if (new Set([d.workStageId, d.silentStageId, ...warm]).size !== warm.length + 2) return { error: "Каждому шагу — свой этап: «в работе», «не отвечает», «дожим», «напомнить позже» и «рассылки» не должны совпадать" };
  const next = { on: d.on, workStageId: d.workStageId, silentStageId: d.silentStageId, paidStageId: d.paidStageId, pushStageId: d.pushStageId, laterStageId: d.laterStageId, mailingStageId: d.mailingStageId, silentDays: d.silentDays, lostDays: d.lostDays, lostReason: STAGE_ORDER_DEFAULTS.lostReason };
  const before = await getSetting("crm.stageOrder");
  await saveSettings({ "crm.stageOrder": JSON.stringify(next) }, staff.user.id);
  await audit(staff, "settings.update", "settings", "crm.stageOrder", { from: before, to: next });
  return { ok: true };
}

/**
 * «ИИ ведёт этапы» (настройка crm.aiStages): модель читает свежую переписку основной воронки — между этапами разговора и
 * в отказ двигает сама (с пометкой «ИИ», причиной и цитатой), остальное предлагает менеджеру кнопкой в карточке сделки.
 */
export async function saveAiStagesAction(on: boolean): Promise<{ ok?: true; error?: string }> {
  return saveAiFlagAction("crm.aiStages", on);
}

/** Выключатель «ИИ в CRM» (shared/domain/aiCrm): что ИИ делает за менеджеров — этапы, голосовые и т. д. */
export async function saveAiFlagAction(key: string, on: boolean): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("settings.manage");
  if (!isAiCrmFlag(key)) return { error: "Нет такой настройки" };
  const value = aiFlagValue(key, z.boolean().parse(on));
  const before = await getSetting(key);
  await saveSettings({ [key]: value }, staff.user.id);
  await audit(staff, "settings.update", "settings", key, { from: before, to: value });
  return { ok: true };
}

/** Как сотрудники называют себя в чатах (crm.staffChatNames): по этим именам ИИ узнаёт, кто ведёт переписку. */
export async function saveStaffChatNamesAction(names: Record<string, string>): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("settings.manage");
  const input = z.record(z.string().uuid(), z.string().max(200)).parse(names);
  const active = new Set((await container().access.queries.allStaff()).filter((x) => !x.disabled).map((x) => x.id));
  const next = parseStaffChatNames(JSON.stringify(Object.fromEntries(Object.entries(input).filter(([id]) => active.has(id)))));
  const before = await getSetting("crm.staffChatNames");
  await saveSettings({ "crm.staffChatNames": JSON.stringify(Object.fromEntries(Object.entries(next).map(([id, list]) => [id, list.join(", ")]))) }, staff.user.id);
  await audit(staff, "settings.update", "settings", "crm.staffChatNames", { from: before, to: next });
  return { ok: true };
}

// ─── Тарифы v2: права на книгу в карточке сделки ──────────────────────────────────────────────────────────
/*
 * Какие права выданы и по каким начаты книги, выдать вручную, отозвать неиспользованное, сменить тариф (повышение —
 * после оплаты разницы обычным счётом), привязать право к черновику клиента (docs/features/tariffs-v2.md §5, §7).
 * Каждое действие — заметка в сделке и журнал действий.
 */
/** amount — новая цена сделки после смены тарифа книги (апсейл), если изменилась. */
type EntitlementActionResult = { ok: true; amount?: number } | { ok: false; message: string };

const entitlementPlanName = (id: string) => planLabel(id) ?? id;

/** Право сделки (или клиента сделки) — только им сотрудник и управляет. */
async function loadEntitlement(staff: Staff, id: string) {
  const c = container();
  const e = await c.authoring.entitlements.findById(uuid.parse(id));
  if (!e) throw new Error("Право не найдено");
  if (e.dealId) await loadDeal(staff, e.dealId);
  return e;
}

export async function dealBooksAction(dealId: string) {
  const staff = await assertStaff("deals.view");
  const deal = await loadDeal(staff, dealId);
  const c = container();
  const rows = deal.clientId ? (await c.authoring.entitlements.listForUser(deal.clientId)).filter((e) => !e.dealId || e.dealId === deal.id) : [];
  const books = await Promise.all(
    rows.map(async (e) => {
      if (!e.bookId) return null;
      const book = await c.authoring.queries.book(e.bookId);
      if (!book) return null;
      const stats = await c.authoring.queries.stats(book);
      return { id: book.id, title: book.title, status: book.status, theme: book.theme, pages: stats.contentPages, photos: stats.photos };
    }),
  );
  const drafts = deal.clientId ? await c.authoring.entitlements.draftsWithoutPlan(deal.clientId) : [];
  const titles = await Promise.all(drafts.map(async (d) => ({ id: d.id, title: (await c.authoring.queries.book(d.id))?.title ?? "" })));
  return {
    clientId: deal.clientId,
    entitlements: rows.map((e, i) => {
      const limits = bookEntitlements(e.plan).limits;
      // Права, выданные до отдельного источника «payment», — invoice без счёта: это оплата по сделке.
      return { id: e.id, plan: e.plan, planName: entitlementPlanName(e.plan), source: e.source === "invoice" && !e.invoiceId ? ("payment" as const) : e.source, note: e.note, createdAt: e.createdAt.toISOString(), usedAt: e.usedAt?.toISOString() ?? null, revokedAt: e.revokedAt?.toISOString() ?? null, limits, book: books[i] };
    }),
    drafts: titles,
    plans: inCrmOrder(getPlans()).map((p) => ({ id: p.id, name: entitlementPlanName(p.id), legacy: !!p.legacy, hidden: !!p.hidden })),
    /** Темы, на которые сотрудник может перевести книгу (своя книга — если она в тарифе книги). */
    themes: getThemes("ru").map((t) => ({ id: t.id, name: t.name, kind: t.kind, recipient: t.recipient })),
  };
}

export async function issueDealBooksAction(dealId: string, input: { plan: string; count: number; note: string }): Promise<EntitlementActionResult> {
  const staff = await assertStaff("deals.edit");
  const deal = await loadDeal(staff, dealId);
  if (!deal.clientId) return { ok: false, message: "У сделки нет клиента: сначала оплата счёта или «Клиент из сделки» — тогда появится кабинет" };
  const r = await container().authoring.tariffs.issue({ userId: deal.clientId, dealId: deal.id, plan: input.plan, count: input.count, staffId: staff.user.id, note: input.note });
  if (!r.ok) return r;
  const text = `Выдано вручную прав на книгу: ${r.issued.length}, тариф «${entitlementPlanName(input.plan)}»${r.attached.length ? ` (привязано к начатым книгам: ${r.attached.length})` : ""}${input.note.trim() ? `. ${input.note.trim()}` : ""}`;
  await container().sales.deals.note(deal, text, staff.user.id, "system");
  await audit(staff, "entitlement.issue", "deal", deal.id, { plan: input.plan, count: r.issued.length, ids: r.issued.map((e) => e.id), attached: r.attached });
  return { ok: true };
}

export async function revokeEntitlementAction(id: string): Promise<EntitlementActionResult> {
  const staff = await assertStaff("deals.edit");
  const e = await loadEntitlement(staff, id);
  const r = await container().authoring.tariffs.revoke(e.id);
  if (!r.ok) return r;
  if (e.dealId) {
    const deal = await container().sales.deals.findById(e.dealId);
    if (deal) await container().sales.deals.note(deal, `Право на книгу (тариф «${entitlementPlanName(e.plan)}») отозвано`, staff.user.id, "system");
  }
  await audit(staff, "entitlement.revoke", "book_entitlement", e.id, { plan: e.plan, dealId: e.dealId });
  return { ok: true };
}

/**
 * Сменить тариф книги (апсейл): тариф договорённости сделки — вслед; цена сделки — price, если сотрудник её указал, иначе
 * сдвигается на разницу прайсов.
 */
export async function changeEntitlementPlanAction(id: string, plan: string, customPrice?: number | null): Promise<EntitlementActionResult> {
  const staff = await assertStaff("deals.edit");
  const newPrice = z.number().int().min(0).max(MAX_PAYMENT).nullish().parse(customPrice) ?? undefined;
  const e = await loadEntitlement(staff, id);
  if (!getPlan(plan)) return { ok: false, message: "Выберите тариф из списка" };
  const r = await container().authoring.tariffs.changePlan(e.id, plan);
  if (!r.ok) return r;
  let price: { before: number; after: number } | null = null;
  if (r.from !== r.to && e.dealId) {
    const deal = await container().sales.deals.findById(e.dealId);
    if (deal) {
      await container().sales.deals.note(deal, `Тариф книги: «${entitlementPlanName(r.from)}» → «${entitlementPlanName(r.to)}»`, staff.user.id, "system");
      // Апсейл: тариф договорённости и цена сделки — вслед за тарифом книги (пока по сделке нет заказа).
      price = await container().sales.deals.changePlanWithPrice(deal.id, r.from, r.to, staff.user.id, newPrice);
    }
  }
  await audit(staff, "entitlement.plan", "book_entitlement", e.id, { from: r.from, to: r.to, bookId: e.bookId, ...(price ? { amountFrom: price.before, amountTo: price.after } : {}) });
  return { ok: true, ...(price && price.after !== price.before ? { amount: price.after } : {}) };
}

const themeSwitchInput = z.object({ theme: z.string().min(1).max(40), recipientName: z.string().max(200).optional(), recipientGender: z.enum(["m", "f"]).optional() }).strict();

/**
 * Сменить тему книги, начатой по праву сделки (клиент выбрал не ту), в том числе в свою книгу и обратно: написанное и
 * фото остаются, пустые вопросы прежней темы заменяются вопросами новой. Только черновик.
 */
export async function changeBookThemeAction(entitlementId: string, raw: { theme: string; recipientName?: string; recipientGender?: "m" | "f" }): Promise<EntitlementActionResult> {
  const staff = await assertStaff("deals.edit");
  const input = themeSwitchInput.parse(raw);
  const e = await loadEntitlement(staff, entitlementId);
  if (!e.bookId) return { ok: false, message: "Клиент ещё не начал книгу по этому праву" };
  const c = container();
  const before = await c.authoring.queries.book(e.bookId);
  if (!before) return { ok: false, message: "Книга не найдена" };
  try {
    const r = await c.authoring.books.changeTheme(e.bookId, { userId: staff.user.id, isStaff: true, staffEdits: true }, input.theme, { name: input.recipientName, gender: input.recipientGender });
    const name = (id: string) => getTheme(id, "ru").name;
    if (before.theme !== input.theme && e.dealId) {
      const deal = await c.sales.deals.findById(e.dealId);
      if (deal) await c.sales.deals.note(deal, `Тема книги «${before.title || "Без названия"}»: «${name(before.theme)}» → «${name(input.theme)}». Написанное сохранено (${r.kept}), новых вопросов: ${r.added}`, staff.user.id, "system");
    }
    await audit(staff, "book.theme", "book", e.bookId, { from: before.theme, to: input.theme, kept: r.kept, added: r.added, removed: r.removed });
    return { ok: true };
  } catch (err) {
    const message = staffActionError(err, AuthoringError);
    if (message) return { ok: false, message };
    throw err;
  }
}

export async function assignEntitlementAction(id: string, bookId: string): Promise<EntitlementActionResult> {
  const staff = await assertStaff("deals.edit");
  const e = await loadEntitlement(staff, id);
  const r = await container().authoring.tariffs.assignToBook(e.id, uuid.parse(bookId));
  if (!r.ok) return r;
  await audit(staff, "entitlement.assign", "book_entitlement", e.id, { bookId, plan: e.plan });
  return { ok: true };
}

/**
 * Корректура книги перед печатью (отдел сервиса): CRM → сделка → «Книги» → «Проверить текст». Проверка всей книги
 * одной кнопкой, правки пачкой и сообщение клиенту со списком мест и PDF макета. Всё, что ушло клиенту, — в истории
 * сделки: клиент видел список и макет и согласовал книгу сам.
 */

/** Книга клиента сделки, с которой сотрудник может работать. */
async function loadDealBook(staff: Staff, dealId: string, bookId: string) {
  const c = container();
  const deal = await loadDeal(staff, dealId);
  const book = await c.authoring.queries.book(uuid.parse(bookId));
  if (!book || !deal.clientId || book.userId !== deal.clientId) throw new Error("Книга не найдена у клиента этой сделки");
  return { deal, book };
}

/** Заказ книги уже в печати или дальше — текст не трогаем: файлы ушли в типографию. */
const PRINTED_STATUSES = new Set(["in_production", "shipped", "delivered"]);

async function sectionsOf(book: { id: string; theme: string; language: string }): Promise<ProofSection[]> {
  const c = container();
  const lang = isLocale(book.language) ? book.language : "ru";
  const [questions, chapters] = await Promise.all([c.authoring.queries.questions(book.id), hasOutline(book.theme) ? c.authoring.queries.chapters(book.id) : []]);
  const theme = hasOutline(book.theme) ? null : getTheme(book.theme, lang);
  const chapterName = (key: string) => (theme ? chapterTitle(theme, key, lang) : (chapters.find((ch) => ch.key === key)?.title ?? ""));
  return questions.map((q) => ({
    id: q.id,
    chapter: chapterName(q.chapter),
    heading: (q.displayText || q.title || q.prompt || "").trim().slice(0, 80),
    answer: q.answer,
  }));
}

export interface ProofreadResult {
  items: ProofItem[];
  /** Больше PROOF_ITEMS_MAX — показаны первые. */
  truncated: boolean;
  checkedSections: number;
  /** Заказ в печати — исправлять уже нельзя. */
  locked: boolean;
  language: string;
}

/** «Проверить текст»: все места книги, похожие на ошибки. */
export async function proofreadBookAction(dealId: string, bookId: string): Promise<ProofreadResult> {
  const staff = await assertStaff("deals.view");
  const { book } = await loadDealBook(staff, dealId, bookId);
  const lang = isLocale(book.language) ? book.language : "ru";
  const sections = await sectionsOf(book);
  const words = bookSpellWords(sections, lang);
  const items = proofreadBook(sections, lang, words.length ? await misspelled(words) : {});
  const order = await container().ordering.queries.lastOrderOfBook(book.id);
  return {
    items,
    truncated: items.length >= PROOF_ITEMS_MAX,
    checkedSections: sections.filter((s) => s.answer.trim()).length,
    locked: !!order && PRINTED_STATUSES.has(order.status),
    language: lang,
  };
}

const fixSchema = z
  .array(z.object({ questionId: uuid, start: z.number().int().min(0), end: z.number().int().min(0), found: z.string().max(200), replacement: z.string().max(200) }))
  .min(1, "Не выбрано ни одной правки")
  .max(PROOF_ITEMS_MAX);

/** «Исправить выбранные»: правки разом. После правки согласие клиента с макетом не действует, пока он не согласует снова. */
export async function applyProofFixesAction(dealId: string, bookId: string, raw: unknown): Promise<{ ok: boolean; message: string }> {
  const staff = await assertStaff("deals.view", "orders.edit");
  const { deal, book } = await loadDealBook(staff, dealId, bookId);
  const parsed = fixSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Неверные правки" };
  const c = container();
  const order = await c.ordering.queries.lastOrderOfBook(book.id);
  if (order && PRINTED_STATUSES.has(order.status)) return { ok: false, message: "Заказ уже в печати — текст книги не меняем" };
  const r = await c.authoring.questions.staffFix(book.id, parsed.data);
  if (r.applied) {
    await audit(staff, "book.proofread_fix", "book", book.id, { applied: r.applied, skipped: r.skipped, deal: deal.number });
    await c.sales.deals.note(deal, `Корректура книги «${book.title || "Без названия"}»: исправлено мест — ${r.applied}. Согласие клиента с макетом нужно получить заново`, staff.user.id, "system");
  }
  const skipped = r.skipped ? ` Пропущено ${r.skipped}: текст там уже другой — проверьте ещё раз.` : "";
  return { ok: r.applied > 0, message: r.applied ? `Исправлено ${r.applied}.${skipped}` : `Ничего не исправлено.${skipped}` };
}

const sendSchema = z
  .array(z.object({ chapter: z.string().max(200), heading: z.string().max(200), found: z.string().max(200), replacement: z.string().max(200).nullable(), before: z.string().max(200), after: z.string().max(200) }))
  .max(PROOF_ITEMS_MAX);

/**
 * «Отправить клиенту»: в WhatsApp сделки — список мест и PDF макета книги. В истории сделки — запись: что отправлено,
 * сколько мест, кем. Клиент дальше согласует макет сам (или пишет, что исправить).
 */
export async function sendProofToClientAction(dealId: string, bookId: string, raw: unknown): Promise<{ ok: boolean; message: string }> {
  const staff = await assertStaff("deals.view", "chats.send");
  const { deal, book } = await loadDealBook(staff, dealId, bookId);
  const parsed = sendSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Неверный список" };
  const c = container();
  const card = await c.reporting.dealCard({ id: deal.id, clientId: deal.clientId, orderId: deal.orderId }, { calls: false, chats: true });
  const conv = card.convs[0];
  if (!conv) return { ok: false, message: "У сделки нет переписки WhatsApp — отправить некуда" };
  const order = await c.ordering.queries.lastOrderOfBook(book.id);
  const approveUrl = order && order.status !== "cancelled" ? clientOrderUrl({ id: order.id, user: { locale: book.language } }) : null;
  let pdf: Buffer | null;
  try {
    pdf = await c.previews.preview(book.id);
  } catch {
    pdf = null;
  }
  if (!pdf) return { ok: false, message: "PDF макета не собрался — попробуйте через минуту" };
  const text = proofClientMessage({ title: book.title, items: parsed.data, approveUrl });
  const msg = await c.messaging.chats.send(conv.id, text, staff.user.id);
  if ("error" in msg && msg.status === "error") return { ok: false, message: `Сообщение не ушло: ${msg.error ?? "ошибка канала"}` };
  const name = `${book.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Книга"} — макет.pdf`;
  const file = await c.messaging.sendUpload(conv.id, { data: new Uint8Array(pdf), name, mime: "application/pdf" }, "Макет книги — так она будет напечатана", staff.user.id);
  if (file.status === "error") return { ok: false, message: `Список ушёл, а PDF — нет: ${"error" in file ? file.error : "ошибка канала"}` };
  await audit(staff, "book.proofread_sent", "book", book.id, { items: parsed.data.length, deal: deal.number });
  await c.sales.deals.note(
    deal,
    `Клиенту отправлены PDF макета книги «${book.title || "Без названия"}» и список возможных ошибок в тексте (${parsed.data.length}), ${staffLabel(staff.user)}. Книга печатается как в макете; за текст после согласования отвечает автор`,
    staff.user.id,
    "system",
  );
  return { ok: true, message: parsed.data.length ? `Отправлено: список из ${parsed.data.length} мест и PDF макета` : "Отправлено: PDF макета без замечаний" };
}
