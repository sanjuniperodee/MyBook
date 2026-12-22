import "server-only";
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { crmBlocklist, crmBotEvents, crmConversations, crmMessages, users } from "@/shared/infrastructure/db/schema";
import { executor, inTransaction } from "@/shared/infrastructure/database";
import { storeTimeZone } from "@/shared/domain/time";
import type { Blocklist, BotRecord, BotStore, ConversationRepository, MessageMediaStore, MessageRepository, MessageSource, OutgoingExtra, StoredMessage } from "../application";
import { BOT_TRACE_KEEP_DAYS, RESEND_MARK, mediaCaption, llmMetrics, readBotState, readBotTrace, splitHandoffs, type LlmMetrics, type BotEvent, type BotState, type BotTurnTrace, type Conversation, type InboundMessage } from "../domain";

type Row = typeof crmConversations.$inferSelect;

/** Транзакция для записи сообщения вместе со счётчиками диалога (MessagingService.atomic). */
export const atomically = <T>(work: () => Promise<T>) => inTransaction(work);

/** Последний ответ человека — не назад во времени (эхо, догнанное сверкой со шлюзом, приходит позже). */
const lastOutgoing = (at: Date) => sql`greatest(${crmConversations.lastOutgoingAt}, ${at.toISOString()}::timestamptz)`;
/**
 * Превью и порядок в списке — по самому новому сообщению: старое, догнанное повтором вебхука или сверкой, не
 * перетирает свежее (в SET колонки — прежние значения строки).
 */
const newer = (at: Date) => sql`${crmConversations.lastMessageAt} is null or ${crmConversations.lastMessageAt} <= ${at.toISOString()}::timestamptz`;
const latestAt = (at: Date) => sql`case when ${newer(at)} then ${at.toISOString()}::timestamptz else ${crmConversations.lastMessageAt} end`;
const latestText = (at: Date, text: string) => sql`case when ${newer(at)} then ${text} else ${crmConversations.lastMessageText} end`;
const toConversation = (r: Row): Conversation => ({
  id: r.id,
  channel: r.channel,
  channelId: r.channelId,
  chatId: r.chatId,
  contactName: r.contactName,
  avatarUrl: r.avatarUrl,
  clientId: r.clientId,
  dealId: r.dealId,
  assigneeId: r.assigneeId,
  botStep: r.botStep,
  awaitingSince: r.awaitingSince,
  lastMessageAt: r.lastMessageAt,
  status: r.status,
  meta: r.meta,
});

export class DrizzleConversationRepository implements ConversationRepository {
  async findById(id: string) {
    const [r] = await executor().select().from(crmConversations).where(eq(crmConversations.id, id)).limit(1);
    return r ? toConversation(r) : null;
  }

  async findByChat(channel: string, channelId: string, chatId: string) {
    const [r] = await executor()
      .select()
      .from(crmConversations)
      .where(and(eq(crmConversations.channel, channel), eq(crmConversations.channelId, channelId), eq(crmConversations.chatId, chatId)))
      .limit(1);
    return r ? toConversation(r) : null;
  }

  async create(input: Parameters<ConversationRepository["create"]>[0]) {
    const [r] = await executor().insert(crmConversations).values(input).onConflictDoNothing().returning();
    return r ? toConversation(r) : null;
  }

  async updateContact(id: string, patch: Parameters<ConversationRepository["updateContact"]>[1]) {
    const [r] = await executor().update(crmConversations).set(patch).where(eq(crmConversations.id, id)).returning();
    return toConversation(r);
  }

  async linkDeal(id: string, link: { dealId: string; clientId: string | null; assigneeId: string | null }) {
    const [r] = await executor().update(crmConversations).set(link).where(eq(crmConversations.id, id)).returning();
    return toConversation(r);
  }

  async recordIncoming(id: string, text: string, at: Date) {
    await executor()
      .update(crmConversations)
      .set({
        lastMessageAt: latestAt(at),
        lastMessageText: latestText(at, text),
        unread: sql`${crmConversations.unread} + 1`,
        awaitingSince: sql`coalesce(${crmConversations.awaitingSince}, ${at.toISOString()}::timestamptz)`,
        status: "open",
        updatedAt: new Date(),
      })
      .where(eq(crmConversations.id, id));
  }

  async dismissAwaiting(id: string, since: Date) {
    const rows = await executor()
      .update(crmConversations)
      .set({ awaitingSince: null, updatedAt: new Date() })
      .where(and(eq(crmConversations.id, id), eq(crmConversations.awaitingSince, since)))
      .returning({ id: crmConversations.id });
    return rows.length > 0;
  }

  async recordEcho(id: string, text: string, at: Date) {
    await executor()
      .update(crmConversations)
      .set({ lastMessageAt: latestAt(at), lastMessageText: latestText(at, text), awaitingSince: null, unread: 0, lastOutgoingAt: lastOutgoing(at), updatedAt: new Date() })
      .where(eq(crmConversations.id, id));
  }

  async recordHistory(id: string, text: string, at: Date) {
    await executor()
      .update(crmConversations)
      .set({ lastMessageAt: at, lastMessageText: text, updatedAt: new Date() })
      .where(and(eq(crmConversations.id, id), or(isNull(crmConversations.lastMessageAt), lt(crmConversations.lastMessageAt, at))));
  }

  async recordOutgoing(id: string, text: string, at: Date, authorId: string | null) {
    await executor()
      .update(crmConversations)
      .set({
        lastMessageAt: at,
        lastMessageText: text,
        // Автоответ и бот не снимают «ждёт ответа» и не считаются нашим ответом: клиент всё ещё ждёт менеджера.
        ...(authorId ? { unread: 0, awaitingSince: null, lastOutgoingAt: lastOutgoing(at), assigneeId: sql`coalesce(${crmConversations.assigneeId}, ${authorId}::uuid)` } : {}),
        updatedAt: at,
      })
      .where(eq(crmConversations.id, id));
  }

  async revertOutgoing(id: string, at: Date) {
    await executor().execute(sql`
      update crm_conversations c set last_outgoing_at = (
        select max(m.created_at) from crm_messages m
        where m.conversation_id = c.id and m.direction = 'out' and not m.internal and m.source is null and m.status <> 'error')
      where c.id = ${id}::uuid and c.last_outgoing_at = ${at.toISOString()}::timestamptz`);
  }

  async closeAsSpam(id: string, text: string, at: Date) {
    await executor().update(crmConversations).set({ lastMessageAt: at, lastMessageText: text, status: "closed" }).where(eq(crmConversations.id, id));
  }

  async markRead(id: string) {
    await executor().update(crmConversations).set({ unread: 0 }).where(eq(crmConversations.id, id));
  }

  async advanceBot(id: string, from: number | null, to: number) {
    const rows = await executor()
      .update(crmConversations)
      .set({ botStep: to })
      .where(and(eq(crmConversations.id, id), from === null ? isNull(crmConversations.botStep) : eq(crmConversations.botStep, from)))
      .returning({ id: crmConversations.id });
    return rows.length > 0;
  }

  async linkClientByDeal(dealId: string, clientId: string) {
    await executor().update(crmConversations).set({ clientId }).where(and(eq(crmConversations.dealId, dealId), isNull(crmConversations.clientId)));
  }

  async assignByDeal(dealId: string, userId: string) {
    await executor().update(crmConversations).set({ assigneeId: userId }).where(eq(crmConversations.dealId, dealId));
  }

  async chatIdsByDeal(dealId: string) {
    return (await executor().select({ chatId: crmConversations.chatId }).from(crmConversations).where(eq(crmConversations.dealId, dealId))).map((c) => c.chatId);
  }

  async chatIdsByClient(clientId: string) {
    const rows = await executor().select({ chatId: crmConversations.chatId }).from(crmConversations).where(eq(crmConversations.clientId, clientId)).orderBy(desc(crmConversations.lastMessageAt)).limit(50);
    return rows.map((c) => c.chatId);
  }

  async setAssignee(id: string, userId: string | null) {
    await executor().update(crmConversations).set({ assigneeId: userId }).where(eq(crmConversations.id, id));
  }

  async setStatus(id: string, status: "open" | "closed") {
    await executor()
      .update(crmConversations)
      .set({ status, ...(status === "closed" ? { awaitingSince: null, unread: 0 } : {}) })
      .where(eq(crmConversations.id, id));
  }

  async closeByDeal(dealId: string) {
    await executor().update(crmConversations).set({ status: "closed", awaitingSince: null, unread: 0 }).where(eq(crmConversations.dealId, dealId));
  }

  async latestWhatsapp(chatId: string) {
    const [r] = await executor()
      .select()
      .from(crmConversations)
      .where(and(eq(crmConversations.chatId, chatId), sql`${crmConversations.channel} in ('whatsapp', 'wapi')`))
      .orderBy(desc(crmConversations.lastMessageAt))
      .limit(1);
    return r ? toConversation(r) : null;
  }

  async latestWhatsappOfClient(clientId: string) {
    const [r] = await executor()
      .select()
      .from(crmConversations)
      .where(and(eq(crmConversations.clientId, clientId), sql`${crmConversations.channel} in ('whatsapp', 'wapi')`))
      .orderBy(sql`${crmConversations.lastMessageAt} desc nulls last`, desc(crmConversations.id))
      .limit(1);
    return r ? toConversation(r) : null;
  }
}

/**
 * Эхо пришло — сообщение ушло клиенту: «ждёт» и ошибка (шлюз не ответил за 15 секунд, а отправил) становятся
 * «отправлено», иначе автоповтор отправил бы его второй раз. «Доставлено» и «прочитано» не трогаем.
 */
const echoSent = {
  status: sql`case when ${crmMessages.status} in ('pending', 'error') then 'sent' else ${crmMessages.status} end`,
  error: sql`case when ${crmMessages.status} in ('pending', 'error') then null else ${crmMessages.error} end`,
};

/** Цитата входящего или эха: наше сообщение того же диалога с этим id в канале; нет у нас — без цитаты. */
const replyRef = (conversationId: string, externalId: string | null | undefined) =>
  externalId ? sql<string>`(select r.id from crm_messages r where r.conversation_id = ${conversationId}::uuid and r.external_id = ${externalId} limit 1)` : null;

export class DrizzleMessageRepository implements MessageRepository, MessageMediaStore {
  async insertIncoming(conversationId: string, m: InboundMessage, subject: string | null) {
    const rows = await executor()
      .insert(crmMessages)
      .values({ conversationId, direction: "in", type: m.type, text: m.text, mediaUrl: m.mediaUrl, card: m.card ?? null, externalId: m.externalId, status: "received", subject, createdAt: m.at, replyToId: replyRef(conversationId, m.replyToExternalId) })
      .onConflictDoNothing()
      .returning({ id: crmMessages.id });
    return rows.length > 0;
  }

  async existsExternal(externalId: string) {
    const [r] = await executor().select({ id: crmMessages.id }).from(crmMessages).where(eq(crmMessages.externalId, externalId)).limit(1);
    return !!r;
  }

  async knownExternal(externalIds: string[]) {
    const ids = [...new Set(externalIds.filter(Boolean))];
    if (!ids.length) return new Set<string>();
    const rows = await executor().select({ id: crmMessages.externalId }).from(crmMessages).where(inArray(crmMessages.externalId, ids));
    return new Set(rows.flatMap((r) => (r.id ? [r.id] : [])));
  }

  async claimPendingEcho(conversationId: string, text: string, since: Date, externalId: string) {
    // Копия сообщения бота или правила (шлюз мог дать ей другой ID) — не ответ человека, бота не останавливает.
    const [own] = await executor()
      .select({ id: crmMessages.id })
      .from(crmMessages)
      .where(and(eq(crmMessages.conversationId, conversationId), eq(crmMessages.direction, "out"), eq(crmMessages.internal, false), inArray(crmMessages.source, ["bot", "rule"]), eq(crmMessages.text, text), gte(crmMessages.createdAt, since)))
      .limit(1);
    if (own) {
      await executor().update(crmMessages).set({ externalId, ...echoSent }).where(and(eq(crmMessages.id, own.id), isNull(crmMessages.externalId)));
      return true;
    }
    const [pending] = await executor()
      .select({ id: crmMessages.id })
      .from(crmMessages)
      .where(
        and(
          eq(crmMessages.conversationId, conversationId),
          eq(crmMessages.direction, "out"),
          eq(crmMessages.internal, false),
          isNull(crmMessages.externalId),
          eq(crmMessages.text, text),
          gte(crmMessages.createdAt, since),
        ),
      )
      .limit(1);
    if (!pending) return false;
    await executor().update(crmMessages).set({ externalId, ...echoSent }).where(eq(crmMessages.id, pending.id));
    return true;
  }

  async insertEcho(conversationId: string, m: InboundMessage, attributedTo: string | null = null, source: "system" | null = null) {
    const rows = await executor()
      .insert(crmMessages)
      .values({ conversationId, direction: "out", type: m.type, text: m.text, mediaUrl: m.mediaUrl, card: m.card ?? null, externalId: m.externalId, source, status: "sent", createdAt: m.at, attributedTo, replyToId: replyRef(conversationId, m.replyToExternalId) })
      .onConflictDoNothing()
      .returning({ id: crmMessages.id });
    return rows.length > 0;
  }

  async insertOutgoing(conversationId: string, text: string, authorId: string | null, internal = false, source?: MessageSource, extra: OutgoingExtra = {}) {
    const [m] = await executor()
      .insert(crmMessages)
      .values({
        conversationId,
        direction: "out",
        authorId,
        text,
        internal,
        source: source ?? null,
        status: internal ? "sent" : "pending",
        type: extra.type ?? "text",
        mediaUrl: extra.mediaUrl ?? null,
        card: extra.card ?? null,
        replyToId: extra.replyToId ?? null,
        forwarded: !!extra.forwarded,
      })
      .returning();
    return m;
  }

  async reserveSticker(id: string, conversationId: string, authorId: string, mediaUrl: string, replyToId: string | null) {
    const [row] = await executor().insert(crmMessages)
      .values({ id, conversationId, authorId, direction: "out", type: "sticker", status: "pending", text: "", mediaUrl, replyToId })
      .onConflictDoNothing({ target: crmMessages.id }).returning();
    return row ?? null;
  }

  // A replay with a definitive GOWA type can recover old records without inspecting private media or guessing by extension.
  async repairHistoryKind(conversationId: string, m: InboundMessage) {
    if (m.channelId !== "gowa" || m.chatType !== "whatsapp" || (m.type !== "sticker" && m.type !== "video_note")) return;
    const old = m.type === "sticker" ? ["image"] : ["video", "document"];
    await executor().update(crmMessages).set({
      type: m.type,
      text: sql`case when ${crmMessages.text} = '' or ${inArray(crmMessages.text, old.map(mediaCaption))} then ${mediaCaption(m.type)} else ${crmMessages.text} end`,
    }).where(and(eq(crmMessages.conversationId, conversationId),
      eq(crmMessages.externalId, m.externalId), eq(crmMessages.direction, m.isEcho ? "out" : "in"), eq(crmMessages.internal, false),
      isNull(crmMessages.deletedAt), isNull(crmMessages.revokedAt), inArray(crmMessages.type, old)));
  }

  async findOne(id: string): Promise<StoredMessage | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const [m] = await executor()
      .select({
        id: crmMessages.id,
        conversationId: crmMessages.conversationId,
        direction: crmMessages.direction,
        type: crmMessages.type,
        text: crmMessages.text,
        mediaUrl: crmMessages.mediaUrl,
        externalId: crmMessages.externalId,
        internal: crmMessages.internal,
        authorId: crmMessages.authorId,
        source: crmMessages.source,
        status: crmMessages.status,
        error: crmMessages.error,
        deletedAt: crmMessages.deletedAt,
        transcript: crmMessages.transcript,
        createdAt: crmMessages.createdAt,
      })
      .from(crmMessages)
      .where(eq(crmMessages.id, id))
      .limit(1);
    return m ?? null;
  }

  async editText(id: string, text: string, at: Date) {
    await executor().update(crmMessages).set({ text, editedAt: at }).where(eq(crmMessages.id, id));
  }

  async markDeleted(id: string, at: Date) {
    await executor().update(crmMessages).set({ deletedAt: at }).where(eq(crmMessages.id, id));
  }

  /** Голосовые без расшифровки (ни разу не пробовали) с этого момента, новые — первыми; удалённые не берём. */
  async untranscribedAudio(since: Date, limit: number): Promise<string[]> {
    const rows = await executor()
      .select({ id: crmMessages.id })
      .from(crmMessages)
      .where(and(eq(crmMessages.type, "audio"), isNull(crmMessages.transcript), isNull(crmMessages.deletedAt), gte(crmMessages.createdAt, since)))
      .orderBy(desc(crmMessages.createdAt))
      .limit(limit);
    return rows.map((r) => r.id);
  }

  /**
   * Приписать сотруднику наши сообщения с телефона магазина (без автора, не бот, не правило, не системное) — «ИИ в CRM» →
   * «Определяет менеджера». Возвращает, сколько сообщений приписано.
   */
  async attributeShop(ids: string[], staffId: string): Promise<number> {
    if (!ids.length) return 0;
    const rows = await executor()
      .update(crmMessages)
      .set({ attributedTo: staffId })
      .where(and(inArray(crmMessages.id, ids), eq(crmMessages.direction, "out"), isNull(crmMessages.authorId), isNull(crmMessages.source), eq(crmMessages.internal, false)))
      .returning({ id: crmMessages.id });
    return rows.length;
  }

  async setTranscript(id: string, text: string) {
    await executor().update(crmMessages).set({ transcript: text }).where(eq(crmMessages.id, id));
  }

  async setStatus(id: string, status: "sent" | "delivered" | "read" | "error", error: string | null = null) {
    await executor().update(crmMessages).set({ status, error }).where(eq(crmMessages.id, id));
  }

  async attachExternalId(id: string, externalId: string | null) {
    const sent = sql`case when ${crmMessages.status} = 'pending' then 'sent' else ${crmMessages.status} end`;
    if (!externalId) {
      await executor().update(crmMessages).set({ status: sent }).where(eq(crmMessages.id, id));
      return;
    }
    await executor().transaction(async (tx) => {
      await tx.delete(crmMessages).where(and(eq(crmMessages.externalId, externalId), sql`${crmMessages.id} <> ${id}`));
      await tx.update(crmMessages).set({ externalId, status: sent }).where(eq(crmMessages.id, id));
    });
  }

  async media(id: string) {
    const [r] = await executor()
      .select({ id: crmMessages.id, conversationId: crmMessages.conversationId, type: crmMessages.type, mediaUrl: crmMessages.mediaUrl, externalId: crmMessages.externalId })
      .from(crmMessages)
      .where(and(eq(crmMessages.id, id), isNull(crmMessages.deletedAt)))
      .limit(1);
    return r ?? null;
  }

  async saveMediaUrl(id: string, mediaUrl: string) {
    await executor().update(crmMessages).set({ mediaUrl }).where(eq(crmMessages.id, id));
  }

  async byExternalIdFull(externalId: string) {
    const [r] = await executor().select({ id: crmMessages.id }).from(crmMessages).where(eq(crmMessages.externalId, externalId)).limit(1);
    if (!r) return null;
    const m = await this.findOne(r.id);
    if (!m) return null;
    const [extra] = await executor().select({ revokedAt: crmMessages.revokedAt }).from(crmMessages).where(eq(crmMessages.id, r.id)).limit(1);
    return { ...m, revokedAt: extra?.revokedAt ?? null };
  }

  async recordExternalEdit(id: string, text: string, previous: { text: string; at: string }, at: Date) {
    await executor()
      .update(crmMessages)
      .set({ text, editedAt: at, editHistory: sql`coalesce(${crmMessages.editHistory}, '[]'::jsonb) || ${JSON.stringify([previous])}::jsonb` })
      .where(eq(crmMessages.id, id));
  }

  async markRevoked(id: string, at: Date) {
    await executor().update(crmMessages).set({ revokedAt: at }).where(and(eq(crmMessages.id, id), isNull(crmMessages.revokedAt)));
  }

  async byExternalId(externalId: string) {
    const [r] = await executor()
      .select({ id: crmMessages.id, status: crmMessages.status, conversationId: crmMessages.conversationId })
      .from(crmMessages)
      .where(eq(crmMessages.externalId, externalId))
      .limit(1);
    return r ?? null;
  }

  /**
   * Суточный лимит правил: по частичному индексу crm_messages_rule_idx, не больше cap строк. Неотправленные (status
   * error — шлюз не принял) номер WhatsApp не расходуют и в лимит не идут.
   */
  async countRuleSince(since: Date, cap: number) {
    const { rows } = await executor().execute<{ n: number }>(sql`
      select count(*)::int as n from (
        select 1 from crm_messages
        where source = 'rule' and internal = false and created_at >= ${since} and status <> 'error'
        order by created_at
        limit ${cap}
      ) t`);
    return Number(rows[0]?.n ?? 0);
  }

  async failedAutomated(since: Date, limit: number) {
    return executor()
      .select({ id: crmMessages.id, conversationId: crmMessages.conversationId, error: crmMessages.error, createdAt: crmMessages.createdAt })
      .from(crmMessages)
      .where(and(eq(crmMessages.status, "error"), gte(crmMessages.createdAt, since), sql`${crmMessages.source} is not null`, eq(crmMessages.internal, false), eq(crmMessages.type, "text"), isNull(crmMessages.deletedAt), sql`coalesce(${crmMessages.error}, '') not like ${`%${RESEND_MARK}%`}`))
      .orderBy(asc(crmMessages.createdAt))
      .limit(limit);
  }

  /** По индексу crm_messages_conv_idx (conversation_id, created_at). */
  async recent(conversationId: string, limit: number) {
    const rows = await executor()
      .select({ direction: crmMessages.direction, source: crmMessages.source, internal: crmMessages.internal, createdAt: crmMessages.createdAt })
      .from(crmMessages)
      .where(eq(crmMessages.conversationId, conversationId))
      .orderBy(desc(crmMessages.createdAt))
      .limit(limit);
    return rows.reverse();
  }

  /** По индексу crm_messages_conv_idx (conversation_id, created_at): только сообщения диалога с since. */
  async lastOutgoing(conversationId: string, since: Date) {
    const [r] = await executor()
      .select({
        auto: sql<Date | null>`max(${crmMessages.createdAt}) filter (where ${crmMessages.source} is not null)`.mapWith((v) => (v ? new Date(v) : null)),
        human: sql<Date | null>`max(${crmMessages.createdAt}) filter (where ${crmMessages.source} is null)`.mapWith((v) => (v ? new Date(v) : null)),
      })
      .from(crmMessages)
      .where(and(eq(crmMessages.conversationId, conversationId), gte(crmMessages.createdAt, since), eq(crmMessages.direction, "out"), eq(crmMessages.internal, false)));
    return { auto: r?.auto ?? null, human: r?.human ?? null };
  }
}

/** Бот не остановлен человеком: bot_step null (ещё не начал) или номер вопроса. */
const botAlive = () => or(isNull(crmConversations.botStep), gte(crmConversations.botStep, 0));

/** Состояние бота в диалоге: compare-and-set по version, остановка человеком — одним UPDATE. */
export class DrizzleBotStore implements BotStore {
  async load(conversationId: string): Promise<BotRecord | null> {
    const [r] = await executor()
      .select({ botStep: crmConversations.botStep, botState: crmConversations.botState, botDueAt: crmConversations.botDueAt })
      .from(crmConversations)
      .where(eq(crmConversations.id, conversationId))
      .limit(1);
    return r ? { botStep: r.botStep, state: readBotState(r.botState), dueAt: r.botDueAt } : null;
  }

  async save(conversationId: string, expectedVersion: number | null, next: { botStep: number | null; state: BotState; dueAt: Date | null }, opts: { restart?: boolean } = {}) {
    const version = expectedVersion === null ? isNull(crmConversations.botState) : sql`coalesce((${crmConversations.botState}->>'version')::int, 0) = ${expectedVersion}`;
    const rows = await executor()
      .update(crmConversations)
      .set({ botStep: next.botStep, botState: next.state as unknown as Record<string, unknown>, botDueAt: next.dueAt })
      .where(and(eq(crmConversations.id, conversationId), version, opts.restart ? undefined : botAlive()))
      .returning({ id: crmConversations.id });
    return rows.length > 0;
  }

  async setDue(conversationId: string, dueAt: Date | null) {
    await executor()
      .update(crmConversations)
      .set({ botDueAt: dueAt })
      .where(and(eq(crmConversations.id, conversationId), botAlive(), sql`${crmConversations.botState} is not null and ${crmConversations.botState}->>'phase' <> 'done'`));
  }

  async stop(conversationId: string, reason: string, opts: { soft?: boolean } = {}) {
    // Состояние «в работе» закрывается как «остановлен человеком»; законченное — не трогаем. Жёсткая остановка (кнопка
    // «Остановить бота») ставит bot_step = -1: бот не начнёт и там, где ещё не начинал. Ответ менеджера (soft) бота не
    // отключает насовсем: не отвечает менеджер снова — AI-продажник подхватит (state done / stopped_by_manager).
    const rows = await executor()
      .update(crmConversations)
      .set({
        ...(opts.soft ? {} : { botStep: -1 }),
        botDueAt: null,
        botState: sql`case when ${crmConversations.botState} is not null and ${crmConversations.botState}->>'phase' <> 'done'
          then ${crmConversations.botState} || jsonb_build_object('phase', 'done', 'outcome', 'stopped_by_manager', 'reason', ${reason}::text, 'asking', null,
            'version', coalesce((${crmConversations.botState}->>'version')::int, 0) + 1)
          else ${crmConversations.botState} end`,
      })
      // Мягкая остановка уже остановленного бота (каждый следующий ответ менеджера) ничего не меняет — false, без новой
      // записи «остановлен» в журнал: строка обновляется, только если беседа ещё шла или у бота был срок.
      .where(and(eq(crmConversations.id, conversationId), botAlive(), opts.soft ? sql`(coalesce(${crmConversations.botState}->>'phase', 'done') <> 'done' or ${crmConversations.botDueAt} is not null)` : undefined))
      .returning({ outcome: sql<string | null>`${crmConversations.botState}->>'outcome'`, reason: sql<string | null>`${crmConversations.botState}->>'reason'` });
    return rows.some((r) => r.outcome === "stopped_by_manager" && r.reason === reason);
  }

  async due(now: Date, limit: number) {
    const rows = await executor()
      .select({ id: crmConversations.id })
      .from(crmConversations)
      .where(and(lt(crmConversations.botDueAt, now), botAlive()))
      .orderBy(asc(crmConversations.botDueAt))
      .limit(limit);
    return rows.map((r) => r.id);
  }

  async incoming(conversationId: string, since: Date) {
    const rows = await executor()
      .select({ id: crmMessages.id, text: crmMessages.text, type: crmMessages.type, at: crmMessages.createdAt, mediaUrl: crmMessages.mediaUrl })
      .from(crmMessages)
      .where(and(eq(crmMessages.conversationId, conversationId), eq(crmMessages.direction, "in"), gte(crmMessages.createdAt, since)))
      .orderBy(asc(crmMessages.createdAt))
      .limit(100);
    return rows;
  }

  async log(conversationId: string, dealId: string | null, lang: string | null, events: BotEvent[]) {
    if (!events.length) return;
    await executor()
      .insert(crmBotEvents)
      .values(events.map((e) => ({ conversationId, dealId, kind: e.kind, field: e.field ?? null, intent: e.intent ?? null, lang, reason: e.reason?.slice(0, 200) ?? null, meta: (e.meta as unknown as Record<string, unknown>) ?? null, messageId: e.messageId ?? null })));
  }

  /** Расходы на модель продажника с момента since — сумма стоимости маршрутов в следах ходов (суточный потолок). */
  async llmSpentSince(since: Date): Promise<number> {
    const res = await executor().execute<{ usd: string | number | null }>(
      sql`select coalesce(sum((meta->'route'->>'costUsd')::numeric), 0) as usd from crm_bot_events where kind = 'turn' and created_at >= ${since} and meta ? 'route'`,
    );
    return Number(res.rows[0]?.usd ?? 0);
  }
}

/** Метрики модели продажника за период: по следам ходов (kind = turn, meta.route) — уровни, токены, стоимость, сбои. */
export async function llmStats(days = 30): Promise<LlmMetrics> {
  const since = sql`now() - make_interval(days => ${days})`;
  const [turns, calls] = await Promise.all([
    executor().execute<{ purpose: string | null; chosen: string | null; final: string | null; mode: string | null; turns: number; escalations: number; cost: string | number | null }>(sql`
      select meta->>'purpose' as purpose, meta->'route'->>'chosen' as chosen, meta->'route'->>'final' as final, meta->'route'->>'mode' as mode, count(*)::int as turns,
        coalesce(sum(case when jsonb_typeof(meta->'route'->'escalations') = 'array' then jsonb_array_length(meta->'route'->'escalations') else 0 end), 0)::int as escalations,
        coalesce(sum((meta->'route'->>'costUsd')::numeric), 0) as cost
      from crm_bot_events where kind = 'turn' and created_at >= ${since} and meta ? 'route' and jsonb_typeof(meta->'route') = 'object'
      group by 1, 2, 3, 4`),
    executor().execute<{ tier: string | null; provider: string | null; model: string | null; calls: number; failed: number; fallback: number; retries: number; input: string | number; output: string | number; cache_read: string | number; cache_write: string | number; cost: string | number; ms: string | number | null }>(sql`
      select c->>'tier' as tier, c->>'provider' as provider, c->>'model' as model, count(*)::int as calls,
        count(*) filter (where c ? 'failed')::int as failed,
        count(*) filter (where (c->>'fallback')::boolean)::int as fallback,
        coalesce(sum((c->>'retries')::int), 0)::int as retries,
        coalesce(sum((c->>'input')::numeric), 0) as input, coalesce(sum((c->>'output')::numeric), 0) as output,
        coalesce(sum((c->>'cacheRead')::numeric), 0) as cache_read, coalesce(sum((c->>'cacheWrite')::numeric), 0) as cache_write,
        coalesce(sum((c->>'costUsd')::numeric), 0) as cost, avg((c->>'ms')::numeric) as ms
      from crm_bot_events e cross join lateral jsonb_array_elements(case when jsonb_typeof(e.meta->'route'->'calls') = 'array' then e.meta->'route'->'calls' else '[]'::jsonb end) c
      where e.kind = 'turn' and e.created_at >= ${since} and e.meta ? 'route'
      group by 1, 2, 3`),
  ]);
  return llmMetrics(
    turns.rows.map((t) => ({ purpose: t.purpose, chosen: t.chosen, final: t.final, mode: t.mode, turns: Number(t.turns), escalations: Number(t.escalations), costUsd: Number(t.cost ?? 0) })),
    calls.rows.map((c) => ({ tier: c.tier, provider: c.provider, model: c.model, calls: Number(c.calls), failed: Number(c.failed), fallback: Number(c.fallback), retries: Number(c.retries), input: Number(c.input), output: Number(c.output), cacheRead: Number(c.cache_read), cacheWrite: Number(c.cache_write), costUsd: Number(c.cost), avgMs: c.ms === null ? null : Number(c.ms) })),
  );
}

/** Сколько старых следов удаляется за проход: чистка идёт порциями, без долгой блокировки журнала. */
const TRACE_PURGE_BATCH = 2000;

/**
 * Чистка следов ходов бота старше keepDays (по частичному индексу crm_bot_events_turn_at_idx): за проход — не больше
 * TRACE_PURGE_BATCH самых старых. Остальной журнал (статистика) не трогается. Возвращает, сколько удалено.
 */
export async function purgeBotTraces(keepDays = BOT_TRACE_KEEP_DAYS): Promise<number> {
  const res = await executor().execute(sql`
    delete from crm_bot_events where id in (
      select id from crm_bot_events where kind = 'turn' and created_at < now() - make_interval(days => ${keepDays})
      order by created_at limit ${TRACE_PURGE_BATCH})`);
  return res.rowCount ?? 0;
}

/** Сколько диалогов автозаполнение берёт за проход (bots-4) и сколько ждёт тишины после последнего сообщения. */
const AUTOFILL_QUIET_MIN = 45;

/**
 * Переписка менеджера для автозаполнения пустых полей сделки (bots-4): открытая сделка, у которой пусто хоть одно из
 * полей «Дата события», «Для кого», «Повод»; человек уже отвечал клиенту; бот диалог не ведёт; последнее сообщение —
 * от 45 минут до недели назад (разговор затих) и новее прошлого разбора. Свежие — первыми; по индексу crm_conv_last_idx.
 */
export async function autofillCandidates(limit: number, now: Date): Promise<{ conversationId: string; dealId: string }[]> {
  const { rows } = await executor().execute<{ conversation_id: string; deal_id: string }>(sql`
    select c.id as conversation_id, c.deal_id
    from crm_conversations c
    join crm_deals d on d.id = c.deal_id
    join crm_stages s on s.id = d.stage_id and s.kind = 'open'
    where c.last_message_at <= ${new Date(now.getTime() - AUTOFILL_QUIET_MIN * 60_000)}
      and c.last_message_at > ${new Date(now.getTime() - 7 * 86_400_000)}
      and c.last_outgoing_at is not null
      and (c.ai_parsed_at is null or c.ai_parsed_at < c.last_message_at)
      and (c.bot_state is null or c.bot_state->>'phase' = 'done' or c.bot_step = -1)
      and (coalesce(d.custom_fields->>'event_date', '') = '' or coalesce(d.custom_fields->>'recipient', '') = '' or coalesce(d.custom_fields->>'occasion', '') = '')
    order by c.last_message_at desc
    limit ${limit}`);
  return rows.map((r) => ({ conversationId: r.conversation_id, dealId: r.deal_id }));
}

export async function markAiParsed(conversationId: string, at: Date) {
  await executor().update(crmConversations).set({ aiParsedAt: at }).where(eq(crmConversations.id, conversationId));
}

/** Сколько диалогов разобрано с since — по частичному индексу crm_conv_ai_parsed_idx. */
export async function aiParsedSince(since: Date): Promise<number> {
  const [r] = await executor().select({ n: sql<number>`count(*)::int` }).from(crmConversations).where(gte(crmConversations.aiParsedAt, since));
  return r?.n ?? 0;
}

/** Метрики бота за период (настройки бота). */
export interface BotMetrics {
  started: number;
  skipped: Record<string, number>;
  outcomes: Record<string, number>;
  /** Сколько диалогов дошли до ответа на каждый вопрос и где ответ не распознан. */
  answered: Record<string, number>;
  unrecognized: Record<string, number>;
  /** О чём спрашивали (частые вопросы). */
  intents: Record<string, number>;
  /** Почему бот передал беседу менеджеру — просьбы и ситуации клиента. */
  handoffs: Record<string, number>;
  /** Передачи из-за сбоя самого бота (модель не ответила, петля, потолок беседы…). */
  failures: Record<string, number>;
  langs: Record<string, number>;
  /** Медиана минут от итога бота до первого ответа человека. */
  replyMinutes: number | null;
  /** Сделки после бота, где есть договорённость или оплата. */
  converted: number;
  /** Модель продажника: доли Haiku / Sonnet / Opus, эскалации, токены, стоимость на 1 000 ходов. */
  llm?: LlmMetrics;
  /** Беседы продажника по дням (ГГГГ-ММ-ДД по поясу магазина): начатые и подхваченные (bots-2). */
  daily?: { day: string; started: number; takeover: number }[];
  /**
   * Ответил ли клиент за 24 часа (bots-6) — по типу сообщения продажника: ответ, подборка материалов, 1-е, 2-е и 3-е
   * напоминание молчащему (3+ — вместе). Только сообщения старше суток: у свежих ответ ещё может прийти.
   */
  touches?: Record<string, { sent: number; replied: number }>;
  /** Последние вопросы клиентов, на которые продажник не ответил (передал менеджеру), — пробелы базы знаний (analytics-26). */
  gaps?: { conversationId: string; at: Date; text: string }[];
}

const tally = (rows: { key: string | null; n: number }[]) => Object.fromEntries(rows.filter((r) => r.key).map((r) => [r.key!, Number(r.n)]));

export async function botMetrics(days = 30): Promise<BotMetrics> {
  const since = sql`now() - make_interval(days => ${days})`;
  const by = (kind: string, column: "reason" | "field" | "intent" | "lang", distinct = false) =>
    executor().execute<{ key: string | null; n: number }>(
      sql`select ${sql.raw(column)} as key, count(${sql.raw(distinct ? "distinct conversation_id" : "*")})::int as n from crm_bot_events where kind = ${kind} and created_at >= ${since} group by 1`,
    );
  const [skipped, answered, unrecognized, faq, handoff, langs, outcomes, reply, converted, llm] = await Promise.all([
    by("skipped", "reason"),
    by("answer", "field", true),
    by("unrecognized", "field", true),
    by("faq", "intent"),
    by("handoff", "reason"),
    // Язык — по беседам, а не по строкам: продажник пишет started на каждом подхвате того же диалога.
    by("started", "reason", true),
    executor().execute<{ key: string; n: number }>(
      sql`select kind as key, count(distinct conversation_id)::int as n from crm_bot_events where kind in ('started', 'takeover', 'finished', 'handoff', 'stopped_by_manager', 'abandoned', 'declined', 'offer', 'agreed', 'invoiced', 'offered') and created_at >= ${since} group by 1`,
    ),
    executor().execute<{ m: number | null }>(sql`
      select percentile_cont(0.5) within group (order by extract(epoch from (r.first_at - e.at)) / 60) as m
      from (select conversation_id, max(created_at) as at from crm_bot_events where kind in ('finished', 'handoff', 'abandoned', 'offered', 'invoiced') and created_at >= ${since} group by 1) e
      cross join lateral (select min(m.created_at) as first_at from crm_messages m where m.conversation_id = e.conversation_id and m.direction = 'out' and m.internal = false and m.source is null and m.created_at > e.at) r
      where r.first_at is not null`),
    executor().execute<{ n: number }>(sql`
      select count(distinct e.deal_id)::int as n from crm_bot_events e join crm_deals d on d.id = e.deal_id
      where e.kind = 'started' and e.created_at >= ${since}
        and (d.agreed_plan is not null or d.order_id is not null or exists (select 1 from crm_payments p where p.deal_id = d.id))`),
    llmStats(days),
  ]);
  const [daily, touches, gaps] = await Promise.all([sellerDaily(days), sellerTouches(days), sellerGaps(days)]);
  const o = tally(outcomes.rows);
  const { handoffs, failures } = splitHandoffs(tally(handoff.rows));
  return {
    started: o.started ?? 0,
    skipped: tally(skipped.rows),
    outcomes: o,
    answered: tally(answered.rows),
    unrecognized: tally(unrecognized.rows),
    intents: tally(faq.rows),
    handoffs,
    failures,
    langs: tally(langs.rows),
    replyMinutes: reply.rows[0]?.m == null ? null : Math.round(Number(reply.rows[0].m)),
    converted: Number(converted.rows[0]?.n ?? 0),
    llm,
    daily,
    touches,
    gaps,
  };
}

/** Начатые и подхваченные продажником беседы по дням магазина — по crm_bot_events_at_idx. */
async function sellerDaily(days: number) {
  const tz = storeTimeZone();
  const { rows } = await executor().execute<{ day: string; started: number; takeover: number }>(sql`
    select to_char((created_at at time zone ${tz})::date, 'YYYY-MM-DD') as day,
      count(distinct conversation_id) filter (where kind = 'started')::int as started,
      count(distinct conversation_id) filter (where kind = 'takeover')::int as takeover
    from crm_bot_events where kind in ('started', 'takeover') and created_at >= now() - make_interval(days => ${days})
    group by 1 order by 1`);
  return rows.map((r) => ({ day: r.day, started: Number(r.started), takeover: Number(r.takeover) }));
}

/**
 * Ответ клиента за 24 часа по типу сообщения продажника — из следа хода (kind = turn, purpose, materials): напоминание
 * N-е по счёту после последнего сообщения клиента. По частичному индексу crm_bot_events_turn_at_idx, сообщения — по
 * crm_messages_conv_idx.
 */
async function sellerTouches(days: number) {
  const { rows } = await executor().execute<{ key: string; sent: number; replied: number }>(sql`
    with k as (
      select e.conversation_id, e.created_at, coalesce(e.meta->>'purpose', 'reply') as purpose,
        coalesce((e.meta->'materials'->>'files')::int, 0) > 0 as materials,
        (select max(m.created_at) from crm_messages m where m.conversation_id = e.conversation_id and m.direction = 'in' and m.created_at < e.created_at) as last_in,
        exists (select 1 from crm_messages m where m.conversation_id = e.conversation_id and m.direction = 'in' and m.created_at > e.created_at and m.created_at <= e.created_at + interval '24 hours') as replied
      from crm_bot_events e
      where e.kind = 'turn' and e.message_id is not null and e.created_at >= now() - make_interval(days => ${days}) and e.created_at <= now() - interval '24 hours'
    ), f as (
      select k.*, row_number() over (partition by conversation_id, last_in, purpose order by created_at) as nth from k
    )
    select case when materials then 'materials' when purpose = 'follow_up' then 'remind' || least(nth, 3) else 'reply' end as key,
      count(*)::int as sent, count(*) filter (where replied)::int as replied
    from f group by 1`);
  return Object.fromEntries(rows.map((r) => [r.key, { sent: Number(r.sent), replied: Number(r.replied) }]));
}

/** Вопросы клиента, на которые продажник промолчал и передал менеджеру (handoff unanswered): последние 10 с текстом. */
async function sellerGaps(days: number) {
  const { rows } = await executor().execute<{ conversation_id: string; at: Date; text: string | null }>(sql`
    select e.conversation_id, e.created_at as at,
      (select m.text from crm_messages m where m.conversation_id = e.conversation_id and m.direction = 'in' and m.created_at <= e.created_at order by m.created_at desc limit 1) as text
    from crm_bot_events e
    where e.kind = 'handoff' and e.reason = 'unanswered' and e.created_at >= now() - make_interval(days => ${days})
    order by e.created_at desc limit 10`);
  return rows.map((r) => ({ conversationId: r.conversation_id, at: new Date(r.at), text: (r.text ?? "").slice(0, 200) }));
}

/** Есть ли в стоп-листе один из номеров (spam — только спам; без reason — любая отметка). Поиск по первичному ключу. */
async function listed(values: (string | null | undefined)[], reason?: "spam") {
  const list = [...new Set(values.filter((v): v is string => !!v))];
  if (!list.length) return false;
  const rows = await executor()
    .select({ v: crmBlocklist.value })
    .from(crmBlocklist)
    .where(and(inArray(crmBlocklist.value, list), reason ? eq(crmBlocklist.reason, reason) : undefined))
    .limit(1);
  return rows.length > 0;
}

export const drizzleBlocklist: Blocklist = {
  isBlocked: (...values) => listed(values, "spam"),
  noMarketing: (...values) => listed(values),
  async add(values, byUserId, opts = {}) {
    const list = [...new Set(values.filter(Boolean))];
    if (!list.length) return;
    const reason = opts.reason ?? "spam";
    const insert = executor()
      .insert(crmBlocklist)
      .values(list.map((value) => ({ value, reason, note: opts.note?.slice(0, 300) || null, createdById: byUserId })));
    // Спам сильнее «не писать первым»: номер, который просил не писать, а потом прислал спам, — уже спам.
    if (reason === "spam") await insert.onConflictDoUpdate({ target: crmBlocklist.value, set: { reason: "spam", note: sql`coalesce(excluded.note, ${crmBlocklist.note})` }, setWhere: sql`${crmBlocklist.reason} <> 'spam'` });
    else await insert.onConflictDoNothing();
  },
  async remove(values, reason) {
    if (!values.length) return;
    await executor()
      .delete(crmBlocklist)
      .where(and(inArray(crmBlocklist.value, values), reason ? eq(crmBlocklist.reason, reason) : undefined));
  },
};

/** Read-модели переписки. */
/** Сообщение диалога для выбора в обращении: без служебных заметок и удалённых. */
export interface PickableMessage {
  id: string;
  conversationId: string;
  direction: string;
  type: string;
  text: string;
  transcript: string | null;
  createdAt: Date;
}

const pickable = {
  id: crmMessages.id,
  conversationId: crmMessages.conversationId,
  direction: crmMessages.direction,
  type: crmMessages.type,
  text: crmMessages.text,
  transcript: crmMessages.transcript,
  createdAt: crmMessages.createdAt,
};

export class DrizzleMessagingQueries {
  /** Диалоги по телефону (последние цифры номера) или имени контакта — для привязки переписки к обращению. */
  async findConversations(q: string, limit = 15) {
    const term = q.trim().slice(0, 100);
    if (!term) return [];
    const digits = term.replace(/\D/g, "");
    const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;
    const where = digits.length >= 6 ? or(ilike(crmConversations.chatId, `%${digits.slice(-10)}%`), ilike(crmConversations.contactName, like)) : ilike(crmConversations.contactName, like);
    return executor()
      .select({ id: crmConversations.id, channel: crmConversations.channel, chatId: crmConversations.chatId, contactName: crmConversations.contactName, assigneeId: crmConversations.assigneeId, lastMessageAt: crmConversations.lastMessageAt, lastMessageText: crmConversations.lastMessageText })
      .from(crmConversations)
      .where(where)
      .orderBy(sql`${crmConversations.lastMessageAt} desc nulls last`)
      .limit(Math.min(Math.max(limit, 1), 50));
  }

  /** Последние сообщения диалога (до before), старые сверху — без служебных заметок и удалённых. */
  async pickableMessages(conversationId: string, opts: { limit: number; before?: Date }): Promise<PickableMessage[]> {
    if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return [];
    const rows = await executor()
      .select(pickable)
      .from(crmMessages)
      .where(and(eq(crmMessages.conversationId, conversationId), eq(crmMessages.internal, false), isNull(crmMessages.deletedAt), opts.before ? lt(crmMessages.createdAt, opts.before) : undefined))
      .orderBy(desc(crmMessages.createdAt))
      .limit(Math.min(Math.max(opts.limit, 1), 200));
    return rows.reverse();
  }

  /** Выбранные сообщения диалога по id (чужие диалоги отбрасываются), по времени. */
  async messagesIn(conversationId: string, ids: string[]): Promise<PickableMessage[]> {
    const ok = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 200);
    if (!ok.length || !/^[0-9a-f-]{36}$/i.test(conversationId)) return [];
    return executor()
      .select(pickable)
      .from(crmMessages)
      .where(and(eq(crmMessages.conversationId, conversationId), inArray(crmMessages.id, ok), isNull(crmMessages.deletedAt)))
      .orderBy(asc(crmMessages.createdAt));
  }

  /** В каком диалоге сообщение (проверка доступа к действиям с ним). */
  async messageConversation(messageId: string): Promise<string | null> {
    if (!/^[0-9a-f-]{36}$/i.test(messageId)) return null;
    const [m] = await executor().select({ c: crmMessages.conversationId }).from(crmMessages).where(eq(crmMessages.id, messageId)).limit(1);
    return m?.c ?? null;
  }

  /** Диалог целиком (для экранов CRM). */
  async conversation(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const [c] = await executor().select().from(crmConversations).where(eq(crmConversations.id, id)).limit(1);
    return c ?? null;
  }

  /** Последний диалог WhatsApp сделки — туда уходят счёт и доступ, его номер — подтверждённый телефон клиента. */
  async whatsappForDeal(dealId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(dealId)) return null;
    const [c] = await executor()
      .select()
      .from(crmConversations)
      .where(and(eq(crmConversations.dealId, dealId), eq(crmConversations.channel, "whatsapp")))
      .orderBy(desc(crmConversations.lastMessageAt))
      .limit(1);
    return c ?? null;
  }

  /** Статус доставки сообщения (pending | sent | delivered | read | error); null — сообщения нет. */
  async messageStatus(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const [m] = await executor().select({ status: crmMessages.status }).from(crmMessages).where(eq(crmMessages.id, id)).limit(1);
    return m?.status ?? null;
  }

  /** Есть ли в диалоге внутренняя заметка с таким текстом (служебные заметки CRM пишутся один раз). */
  async hasInternalNote(conversationId: string, text: string) {
    const [m] = await executor()
      .select({ id: crmMessages.id })
      .from(crmMessages)
      .where(and(eq(crmMessages.conversationId, conversationId), eq(crmMessages.internal, true), eq(crmMessages.text, text)))
      .limit(1);
    return !!m;
  }

  /** Переписка для виджета: без внутренних заметок; автор — только «я / менеджер», без имён сотрудников. */
  async siteMessages(chatId: string, after?: Date) {
    const [conv] = await executor()
      .select({ id: crmConversations.id })
      .from(crmConversations)
      .where(and(eq(crmConversations.channel, "site"), eq(crmConversations.channelId, ""), eq(crmConversations.chatId, chatId)))
      .limit(1);
    if (!conv) return [];
    const rows = await executor()
      .select({ id: crmMessages.id, direction: crmMessages.direction, text: crmMessages.text, at: crmMessages.createdAt })
      .from(crmMessages)
      .where(and(eq(crmMessages.conversationId, conv.id), eq(crmMessages.internal, false), after ? gt(crmMessages.createdAt, after) : undefined))
      .orderBy(asc(crmMessages.createdAt))
      .limit(200);
    return rows.map((r) => ({ id: r.id, mine: r.direction === "in", text: r.text, at: r.at.toISOString() }));
  }

  /** Метрики бота за 30 дней (настройки бота): по журналу событий, а не по bot_step. */
  botMetrics(days = 30) {
    return botMetrics(days);
  }

  /** След хода продажника у сообщения бота («Почему так?»); null — следа нет (шаблонный бот, старое сообщение). */
  async botTrace(messageId: string): Promise<BotTurnTrace | null> {
    const [row] = await executor()
      .select({ meta: crmBotEvents.meta })
      .from(crmBotEvents)
      .where(and(eq(crmBotEvents.messageId, messageId), eq(crmBotEvents.kind, "turn")))
      .orderBy(desc(crmBotEvents.createdAt))
      .limit(1);
    return row ? readBotTrace(row.meta) : null;
  }

  /** Последние следы ходов бота в диалоге (включая ходы, где бот промолчал — messageId = null). */
  async botTraces(conversationId: string, limit = 15): Promise<{ id: string; at: Date; messageId: string | null; trace: BotTurnTrace }[]> {
    const rows = await executor()
      .select({ id: crmBotEvents.id, at: crmBotEvents.createdAt, messageId: crmBotEvents.messageId, meta: crmBotEvents.meta })
      .from(crmBotEvents)
      .where(and(eq(crmBotEvents.conversationId, conversationId), eq(crmBotEvents.kind, "turn")))
      .orderBy(desc(crmBotEvents.createdAt))
      .limit(limit);
    const out: { id: string; at: Date; messageId: string | null; trace: BotTurnTrace }[] = [];
    for (const r of rows) {
      const trace = readBotTrace(r.meta);
      if (trace) out.push({ id: r.id, at: r.at, messageId: r.messageId, trace });
    }
    return out;
  }

  /** Стоп-лист для настроек: спам и «не писать первым», кто добавил (null — CRM сама). */
  blocklist() {
    return executor()
      .select({ value: crmBlocklist.value, reason: crmBlocklist.reason, note: crmBlocklist.note, createdAt: crmBlocklist.createdAt, byName: users.name, byEmail: users.email })
      .from(crmBlocklist)
      .leftJoin(users, eq(users.id, crmBlocklist.createdById))
      .orderBy(desc(crmBlocklist.createdAt))
      .limit(200);
  }

  async staffName(id: string | null) {
    if (!id) return null;
    const [u] = await executor().select({ name: users.name, email: users.email }).from(users).where(eq(users.id, id)).limit(1);
    return u ?? null;
  }
}
