import { container } from "@/server/container";
import { sourceFromChannel } from "@/modules/sales";
import { z } from "zod";
import { uuid } from "@/server/input";
import { assertStaff, assertVisible, assertWorkable, audit, can, canAssignOthers, canWork, contactView, ForbiddenError, type Staff } from "@/server/access";
import { channelLabel, MessageActionError, type BotTurnTrace } from "@/modules/messaging";
import { admin } from "@/i18n/admin";
import { sensitiveFor, sensitiveWhat } from "@/server/sensitive";
import type { OfferRequest } from "@/modules/marketing";
import { notifyMentions, readChatNotifications, staffNotifier } from "@/modules/workspace";
import { staffLabel } from "@/shared/domain/staff";
import { formatPhone, isPhoneLike, normalizePhone } from "@/shared/domain/phone";
import { notify } from "@/modules/workspace";


async function loadConv(staff: Staff, id: string) {
  const conv = await container().messaging.queries.conversation(uuid.parse(id));
  if (!conv) throw new Error("Диалог не найден");
  assertVisible(staff, conv.assigneeId);
  return conv;
}

/** Диалог, который сотрудник ведёт сам: свой или любой у роли «все записи». Ничей менеджер себе не берёт — его раздаёт круг. */
async function loadOwnConv(staff: Staff, id: string) {
  const conv = await loadConv(staff, id);
  assertWorkable(staff, conv.assigneeId);
  return conv;
}

/**
 * Сообщение клиенту. Чужой номер, карта, IBAN или ссылка на перевод Kaspi — не уходит: менеджеру объясняем, что оплата
 * только через счёт из CRM. Если это действительно нужно (например, номер курьера), override — причина: сообщение уходит,
 * руководителям — уведомление, в журнал — chat.sensitive.
 */
export async function sendMessageAction(conversationId: string, text: string, override?: string, replyToId?: string | null): Promise<{ id: string; status: string; error: string | null } | { blocked: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  const body = z.string().trim().min(1, "Пустое сообщение").max(4000).parse(text);
  const deal = conv.dealId ? await container().sales.deals.findById(conv.dealId) : null;
  const findings = await sensitiveFor(conv, body, deal);
  const reason = override?.trim().slice(0, 200) ?? "";
  if (findings.length && !reason) return { blocked: `В сообщении ${sensitiveWhat(findings)}. Оплата — только через счёт или ссылку из CRM, контакты клиента — через CRM.` };
  const reply = replyToId ? uuid.parse(replyToId) : null;
  const msg = await container().messaging.chats.send(conv.id, body, staff.user.id, undefined, { replyToId: reply });
  if (findings.length) {
    await audit(staff, "chat.sensitive", "conversation", conv.id, { findings, reason, deal: deal?.number ?? null });
    await staffNotifier.notifyAllWith("team.manage", {
      kind: "system",
      title: `В чат ушли ${sensitiveWhat(findings)}`,
      body: `${staffLabel(staff.user)} → ${conv.contactName || "клиент"}: ${findings.map((f) => f.value).join(", ")}. Причина: ${reason}`,
      link: `/admin/chats?c=${conv.id}`,
    });
  }
  return { id: msg.id, status: msg.status, error: "error" in msg ? (msg.error ?? null) : null };
}

/** Открыл диалог — прочитано. read — счётчик у этого сотрудника снят (или и не стоял): список в браузере может его спрятать. */
export async function markReadAction(conversationId: string): Promise<{ read: boolean }> {
  const staff = await assertStaff("chats.view");
  const conv = await loadConv(staff, conversationId);
  // Счётчик непрочитанного — у диалога, не у сотрудника: его снимает любой, кто может с диалогом работать, — ответственный
  // или роль «все записи». Ответы с телефона магазина записывают диалоги на того, у кого телефон; если бы «прочитано»
  // ставил только он, у остальных счётчики копились бы навсегда. Ничей диалог менеджер «только свои» только смотрит.
  const read = canWork(staff, conv.assigneeId);
  if (conv.unread && read) await container().messaging.chats.markRead(conv.id);
  // Уведомления этому сотруднику о диалоге — прочитаны: колокольчик, значок телефона и шторка больше не зовут в чат.
  await readChatNotifications(staff.user.id, conv.id).catch((err: unknown) => console.error("[notify:read]", err));
  return { read };
}

export async function assignConversationAction(conversationId: string, userId: string | null) {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  const next = userId ? uuid.parse(userId) : null;
  if (!canAssignOthers(staff) && next !== staff.user.id) throw new ForbiddenError();
  if (next) {
    if (!(await container().access.queries.activeStaff(next))) throw new Error("Сотрудник не найден");
    if (next !== staff.user.id)
      await notify([next], { kind: "message", title: `Вам передали чат: ${conv.contactName || formatPhone(conv.chatId) || conv.chatId}`, body: conv.lastMessageText, link: `/admin/chats?c=${conv.id}` });
  }
  await container().messaging.chats.assign(conv.id, next);
  if (next !== conv.assigneeId) await audit(staff, "chat.assign", "conversation", conv.id, { from: conv.assigneeId, to: next });
}

/**
 * «Взять в работу»: ничей диалог забирает себе нажавший. Ничаты видны всем, но менеджер «только свои» не может их
 * менять — их раздаёт круг; эта кнопка — сознательный подъём руки: кто нажал первый, тот и ведёт. Свой диалог — ok,
 * чужой — отказ текстом (тост), гонку выигрывает тот, чья запись успела.
 */
export async function takeConversationAction(conversationId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadConv(staff, conversationId).catch((err: unknown) => {
    // Чужой диалог у «только свои» (гонка: его успели взять) — отказ текстом, как у кнопок сделок, а не исключение.
    if (ForbiddenError.is(err)) return null;
    throw err;
  });
  if (!conv) return { ok: false, message: "Диалог уже ведёт другой сотрудник" };
  if (conv.assigneeId === staff.user.id) return { ok: true };
  if (conv.assigneeId) return { ok: false, message: "Диалог уже ведёт другой сотрудник" };
  await container().messaging.chats.assign(conv.id, staff.user.id);
  await audit(staff, "chat.take", "conversation", conv.id, { contact: conv.contactName || conv.chatId });
  return { ok: true };
}

/** Закрыть диалог (вопрос решён) — он уйдёт из «Открытых» и вернётся сам при новом сообщении клиента. */
export async function setConversationStatusAction(conversationId: string, status: "open" | "closed") {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  const next = z.enum(["open", "closed"]).parse(status);
  await container().messaging.chats.setStatus(conv.id, next);
  await audit(staff, next === "closed" ? "chat.close" : "chat.reopen", "conversation", conv.id, { contact: conv.contactName || conv.chatId });
}

/** «Остановить бота»: бот больше не пишет в этот диалог (менеджер ведёт сам). */
export async function stopBotAction(conversationId: string) {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  if (await container().messaging.bot.stopByHuman(conv.id, "button")) await audit(staff, "chat.bot_stop", "conversation", conv.id, { contact: conv.contactName || conv.chatId });
}

/** «Запустить бота» в диалоге, где он не работал или уже закончил: поздоровается и спросит недостающее. */
export async function startBotAction(conversationId: string) {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  await container().messaging.bot.startManually(conv.id);
  await audit(staff, "chat.bot_start", "conversation", conv.id, { contact: conv.contactName || conv.chatId });
}

export async function createDealFromChatAction(conversationId: string) {
  const staff = await assertStaff("chats.view", "deals.edit");
  const conv = await loadOwnConv(staff, conversationId);
  if (conv.dealId) return { id: conv.dealId };
  const phone = isPhoneLike(conv.chatId) ? normalizePhone(conv.chatId) : null;
  // У клиента уже есть открытая сделка — диалог привязывается к ней, а не заводится вторая.
  const open = await container().sales.deals.findOpen({ clientId: conv.clientId, phone });
  const deal =
    open ??
    (await container().sales.deals.create({
      title: `Заявка из ${channelLabel(conv.channel)}${conv.contactName ? `: ${conv.contactName}` : ""}`,
      source: sourceFromChannel(conv.channel),
      clientId: conv.clientId,
      contactName: conv.contactName,
      contactPhone: phone,
      assigneeId: conv.assigneeId ?? staff.user.id,
      createdById: staff.user.id,
    }));
  await container().messaging.chats.linkCreatedDeal(conv.id, deal);
  return { id: deal.id };
}

/** Внутренняя заметка в диалоге (клиент не видит); @упомянутые получают уведомление. */
export async function sendInternalNoteAction(conversationId: string, text: string) {
  const staff = await assertStaff("chats.view");
  const conv = await loadConv(staff, conversationId);
  const body = z.string().trim().min(1, "Пустая заметка").max(4000).parse(text);
  const msg = await container().messaging.chats.addInternalNote(conv.id, body, staff.user.id);
  await notifyMentions(body, staff.user.id, staffLabel(staff.user), `/admin/chats?c=${conv.id}`, `чат с ${conv.contactName || "клиентом"}`);
  return { id: msg.id };
}

const offerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("order") }),
  z.object({ kind: z.literal("book") }),
  z.object({ kind: z.literal("discount"), percent: z.number().int(), hours: z.number().int() }),
]);

/** Ссылка на оплату / на книгу / персональная скидка — одной кнопкой из чата. */
export async function sendOfferAction(conversationId: string, request: OfferRequest): Promise<{ ok: boolean; message: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  const req = offerSchema.parse(request);
  if (req.kind === "discount" && !can(staff, "promo.give")) throw new ForbiddenError();
  let offer: { text: string; promo?: string };
  try {
    offer = await container().marketing.service.buildOffer(conv.clientId, req, staffLabel(staff.user));
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
  const msg = await container().messaging.chats.send(conv.id, offer.text, staff.user.id);
  if (offer.promo) {
    await audit(staff, "promo.personal", "promo", offer.promo, { percent: req.kind === "discount" ? req.percent : null, conversation: conv.id });
    if (conv.dealId) await container().sales.deals.note({ id: conv.dealId, clientId: conv.clientId }, `Персональная скидка ${req.kind === "discount" ? req.percent : ""}%: промокод ${offer.promo}`, staff.user.id);
  }
  return msg.status === "error" ? { ok: false, message: ("error" in msg && msg.error) || "Не удалось отправить" } : { ok: true, message: offer.promo ? `Отправлено, промокод ${offer.promo}` : "Отправлено" };
}

// ─── действия с сообщениями: ответ, правка, удаление, пересылка, расшифровка ─────────────────

/** Ошибка, понятная сотруднику (окно правки, чужое сообщение, канал не умеет) — текстом, а не исключением. */
async function messageAction<T>(run: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await run();
  } catch (err) {
    if (MessageActionError.is(err)) return { error: err.message };
    throw err;
  }
}

/** Изменить своё сообщение (у клиента тоже — в первые 15 минут) или свою заметку. */
export async function editMessageAction(conversationId: string, messageId: string, text: string): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  const body = z.string().trim().min(1, "Пустое сообщение").max(4000).parse(text);
  // Тот же список разрешённых номеров, что у отправки: номер клиента и магазина в правке — не находка.
  if ((await sensitiveFor(conv, body)).length) return { error: "В тексте номер, карта или реквизиты — так менять нельзя" };
  const r = await messageAction(() => container().messaging.chats.editMessage(conv.id, uuid.parse(messageId), body, staff.user.id));
  return r && typeof r === "object" && "error" in r ? r : { ok: true };
}

/** «Повторить» неотправленное сообщение (chats-22): тот же текст в тот же диалог. */
export async function resendMessageAction(conversationId: string, messageId: string): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  const r = await messageAction(() => container().messaging.chats.resend(conv.id, uuid.parse(messageId)));
  return "error" in r ? { error: r.error } : { ok: true };
}

/** Удалить своё сообщение (у клиента — «удалить для всех») или свою заметку. */
export async function deleteMessageAction(conversationId: string, messageId: string): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const conv = await loadOwnConv(staff, conversationId);
  const r = await messageAction(() => container().messaging.chats.deleteMessage(conv.id, uuid.parse(messageId), staff.user.id));
  if (!(r && typeof r === "object" && "error" in r)) await audit(staff, "chat.message.delete", "conversation", conv.id, { messageId });
  return r && typeof r === "object" && "error" in r ? r : { ok: true };
}

/** Закрепить чат вверху списка или открепить: закрепление личное, у каждого сотрудника своё. */
export async function pinChatAction(conversationId: string, pinned: boolean): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("chats.view");
  const conv = await loadConv(staff, uuid.parse(conversationId));
  await container().workspace.pinnedChats.set(staff.user.id, conv.id, !!pinned);
  return { ok: true };
}

/** Личный шаблон быстрого ответа из выбранных сообщений: виден только создателю (правка — на странице «Шаблоны»). */
export async function createTemplateAction(title: string, text: string): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("chats.view");
  const parsed = z.object({ title: z.string().trim().min(1, "Название шаблона").max(60), text: z.string().trim().min(1, "Текст шаблона").max(2000, "Текст шаблона — не больше 2000 знаков") }).safeParse({ title, text });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await container().workspace.personalTemplates.add(staff.user.id, parsed.data);
  return { ok: true };
}

/** Куда переслать: диалоги, которые сотрудник ведёт (поиск по имени и номеру). */
export async function forwardTargetsAction(query: string): Promise<{ id: string; title: string; channel: string; last: string }[]> {
  const staff = await assertStaff("chats.view", "chats.send");
  const q = z.string().max(100).parse(query ?? "").trim();
  const list = await container().reporting.inbox({ userId: staff.user.id, seesAll: staff.scope === "all" }, "open", q || undefined);
  return list
    .filter((c) => canWork(staff, c.assigneeId))
    .slice(0, 40)
    .map((c) => ({
      id: c.id,
      title: c.contactName || (/^\d{10,15}$/.test(c.chatId) ? contactView(staff, { phone: formatPhone(c.chatId) }).phone || "клиент" : c.chatId),
      channel: channelLabel(c.channel),
      last: c.lastMessageText.slice(0, 80),
    }));
}

/** Переслать сообщение в другие диалоги (до 10), которые сотрудник ведёт сам. */
export async function forwardMessageAction(fromConversationId: string, messageId: string, targetIds: string[]): Promise<{ sent?: number; failed?: { title: string; error: string }[]; error?: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const from = await loadConv(staff, fromConversationId);
  const ids = z.array(uuid).min(1, "Выберите, куда переслать").max(10, "Не больше 10 диалогов за раз").parse(targetIds);
  const targets = await Promise.all(ids.map((id) => loadOwnConv(staff, id)));
  const msg = await container().messaging.queries.messageConversation(uuid.parse(messageId));
  if (msg !== from.id) return { error: "Сообщение не найдено" };
  const r = await messageAction(() => container().messaging.forward(messageId, targets.map((t) => t.id), staff.user.id));
  if ("error" in r) return r;
  await audit(staff, "chat.forward", "conversation", from.id, { messageId, to: targets.map((t) => t.id) });
  const title = new Map(targets.map((t) => [t.id, t.contactName || formatPhone(t.chatId) || t.chatId]));
  return { sent: r.sent, failed: r.failed.map((f) => ({ title: title.get(f.conversationId) ?? "диалог", error: f.error })) };
}

/** Расшифровать голосовое моделью «Голосовые и фото». */
export async function transcribeMessageAction(conversationId: string, messageId: string): Promise<{ text?: string; error?: string }> {
  const staff = await assertStaff("chats.view");
  const conv = await loadConv(staff, conversationId);
  const owner = await container().messaging.queries.messageConversation(uuid.parse(messageId));
  if (owner !== conv.id) return { error: "Сообщение не найдено" };
  const r = await messageAction(() => container().messaging.transcribe(messageId));
  return typeof r === "string" ? { text: r } : r;
}

/** «Почему так?» у ответа бота: след хода AI-продажника — что решила модель, что сделал код, срок, уроки, токены. */
export async function botTraceAction(conversationId: string, messageId: string): Promise<{ trace?: BotTurnTrace; error?: string }> {
  const staff = await assertStaff("chats.view");
  const conv = await loadConv(staff, conversationId);
  const id = uuid.parse(messageId);
  if ((await container().messaging.queries.messageConversation(id)) !== conv.id) return { error: admin.chatMessageNotFound };
  const trace = await container().messaging.botTrace(id);
  return trace ? { trace } : { error: admin.botTraceMissing };
}

/**
 * У кого сейчас телефон WhatsApp магазина: его ответы с телефона забирают новые заявки на него. Назначить любого —
 * руководитель (назначает других), себе — любой, кто отвечает в чатах; null — не указано.
 */
export async function setPhoneHolderAction(userId: string | null): Promise<{ ok?: true; error?: string }> {
  const staff = await assertStaff("chats.view", "chats.send");
  const id = userId ? uuid.parse(userId) : null;
  if (id && id !== staff.user.id && !canAssignOthers(staff)) throw new ForbiddenError();
  if (!id && !canAssignOthers(staff)) throw new ForbiddenError();
  let name = "";
  if (id) {
    const person = await container().access.queries.activeStaff(id);
    if (!person) return { error: "Сотрудник не найден" };
    name = staffLabel(person);
  }
  await container().messaging.setPhoneHolder(id ? { id, name } : null, staff.user.id);
  await audit(staff, "settings.update", "settings", "whatsapp.phoneHolder", { to: id });
  return { ok: true };
}
