import { aiNoteText } from "@/shared/domain/aiProposals";
import { placeholderName } from "@/shared/domain/aiCrm";
import { AggregateRoot } from "@/shared/domain";
import { dealSourceLabels, type DealSource } from "@/shared/domain/dealSources";
import type { CustomFieldValues } from "@/shared/domain/customFields";
import { formatPrice } from "@/config/site";
import { normalizePhone, phoneKey } from "@/shared/domain/phone";
import { SalesEvents } from "./events";
import { SalesError } from "./errors";
import type { Stage } from "./Funnel";
import { mergeRefusal } from "./merge";

export type NoteKind = "note" | "call" | "message" | "system";

export interface DealProps {
  number: number;
  title: string;
  stageId: string;
  source: DealSource;
  clientId: string | null;
  contactName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  extraPhones: string[];
  amount: number;
  assigneeId: string | null;
  /** Когда назначен нынешний ответственный. */
  assignedAt: Date | null;
  /** Кому круг уже отдавал заявку. */
  routeTried: string[];
  /**
   * Кто продал (null — продал тот, кто ведёт: ответственный). Ставится, когда оплаченную сделку забирает отдел сервиса,
   * и дальше не меняется: выручка, планы и аналитика — за продавцом, а ведёт клиента сервис.
   */
  sellerId?: string | null;
  createdById: string | null;
  orderId: string | null;
  lostReason: string | null;
  unsorted: boolean;
  customFields: CustomFieldValues;
  utm: Record<string, string> | null;
  tags: string[];
  stageChangedAt: Date;
  closedAt: Date | null;
  /** Когда заведена (в базе — по умолчанию now()): слияние в закрытую сделку заказа смотрит, пришла ли заявка рядом с ним. */
  createdAt?: Date;
  /** Правило автоматизации, которое создало сделку (повторная продажа): статистика правила «создано / выиграно / сумма». */
  automationId?: string | null;
  /** Покупок клиента до этой сделки (выигранные сделки и оплаченные заказы); больше нуля — повторный клиент. */
  repeatCount?: number;
  /** Примечание сотрудников (свободный текст карточки). Только для чтения: пишется отдельно (setDealNoteAction), save его не трогает. */
  note?: string;
}

/** Запись в ленту сделки (история, звонки, сообщения, заметки менеджеров). */
export interface DealNote {
  text: string;
  authorId: string | null;
  kind: NoteKind;
}

/** Переход по этапам — пишется в историю (честная воронка в аналитике). */
export interface StageChange {
  fromStageId: string | null;
  toStageId: string;
  actorId: string | null;
  /** Этап сменил ИИ по переписке (сам или менеджер применил его предложение): почему и по какому сообщению. */
  byAi?: boolean;
  aiReason?: string | null;
  messageId?: string | null;
}

/**
 * Причина смены ответственного (crm_assignee_history): manual — назначили вручную; paid — купившего клиента забрал
 * отдел сервиса; cancel — заказ отменён, сделка возвращается продавцу; route — круг («нет ответа»); accept — заявку
 * приняли из «Неразобранного»; automation — правило автоматизации.
 */
export type AssigneeChangeReason = "manual" | "paid" | "cancel" | "route" | "accept" | "automation";

/** Смена ответственного — пишется в историю (crm_assignee_history): «кто продал → кто ведёт». */
export interface AssigneeChange {
  fromAssigneeId: string | null;
  toAssigneeId: string | null;
  reason: AssigneeChangeReason;
  actorId: string | null;
  stageId: string;
}

/** Смена этапа по выводу ИИ: причина, цитата и сообщение — в историю и ленту сделки. */
export interface AiMove {
  reason: string;
  quote: string | null;
  messageId: string | null;
}

const blank = (v: unknown) => v === null || v === undefined || v === "";

/** Менеджер предложил отклонить заявку или отметить спамом — тег до решения руководителя (видно на доске и в фильтрах). */
export const REJECTION_TAGS = { spam: "запрос: спам", reject: "запрос: отклонить" } as const;
export type RejectionKind = keyof typeof REJECTION_TAGS;

/** Сделка (лид): обращение, которое ведём по воронке до заказа. */
export class Deal extends AggregateRoot<DealProps> {
  #notes: DealNote[] = [];
  #stageChanges: StageChange[] = [];
  #assigneeChanges: AssigneeChange[] = [];

  static restore(id: string, props: DealProps) {
    return new Deal(id, props);
  }

  /** routed — ответственного выбрал круг (он попадает в routeTried). */
  static open(id: string, number: number, input: Omit<DealProps, "number" | "stageChangedAt" | "closedAt" | "createdAt" | "lostReason" | "tags" | "extraPhones" | "assignedAt" | "routeTried"> & { extraPhones?: string[]; routed?: boolean }, stage: Stage, now: Date) {
    const { routed, ...props } = input;
    const deal = new Deal(id, {
      ...props,
      assignedAt: input.assigneeId ? now : null,
      routeTried: routed && input.assigneeId ? [input.assigneeId] : [],
      number,
      title: input.title.slice(0, 200),
      contactName: input.contactName.slice(0, 120),
      contactPhone: input.contactPhone || null,
      contactEmail: input.contactEmail || null,
      extraPhones: input.extraPhones ?? [],
      stageId: stage.id,
      lostReason: null,
      tags: [],
      stageChangedAt: now,
      closedAt: stage.kind === "open" ? null : now,
      createdAt: now,
    });
    deal.#stageChanges.push({ fromStageId: null, toStageId: stage.id, actorId: input.createdById });
    deal.note(`Создана сделка Д${number} «${deal.props.title}» (${dealSourceLabels[input.source]}${(input.repeatCount ?? 0) > 0 ? ", повторный клиент" : ""})`, input.createdById);
    deal.record(SalesEvents.dealCreated({ ...deal.ref(), source: input.source, stageId: stage.id, createdById: input.createdById, title: deal.props.title }));
    return deal;
  }

  get number() {
    return this.props.number;
  }
  get title() {
    return this.props.title;
  }
  get stageId() {
    return this.props.stageId;
  }
  get clientId() {
    return this.props.clientId;
  }
  get assigneeId() {
    return this.props.assigneeId;
  }
  get sellerId() {
    return this.props.sellerId ?? null;
  }
  get orderId() {
    return this.props.orderId;
  }
  get amount() {
    return this.props.amount;
  }
  get source() {
    return this.props.source;
  }
  /** Клиент уже покупал до этой сделки (deals-24). */
  get isRepeat() {
    return (this.props.repeatCount ?? 0) > 0;
  }

  /**
   * Источник по промокоду заказа (deals-24): сертификат или код-приглашение друга. Меняется только «Сайт» — источник,
   * который CRM поставила сама; выбранный менеджером и UTM не трогаем. false — менять не нужно.
   */
  markOrigin(origin: "gift" | "referral"): boolean {
    if (this.props.source !== "site") return false;
    this.props.source = origin;
    this.note(`Источник — «${dealSourceLabels[origin]}»: заказ оформлен по ${origin === "gift" ? "подарочному сертификату" : "коду-приглашению друга"}`, null);
    return true;
  }

  ref() {
    return { dealId: this.id, number: this.props.number, clientId: this.props.clientId, assigneeId: this.props.assigneeId };
  }

  /** Записи ленты, истории этапов и смен ответственных, ещё не сохранённые репозиторием. */
  pullJournal() {
    const out = { notes: this.#notes, stageChanges: this.#stageChanges, assigneeChanges: this.#assigneeChanges };
    this.#notes = [];
    this.#stageChanges = [];
    this.#assigneeChanges = [];
    return out;
  }

  note(text: string, authorId: string | null, kind: NoteKind = "system") {
    this.#notes.push({ text, authorId, kind });
  }

  /** Смена этапа. Закрытые этапы (успех/отказ) ставят дату закрытия; возврат в работу её снимает. */
  /**
   * На этап. fromKind — вид прежнего этапа: между успешными этапами (воронка оплаченных: «Заказ оформлен» → «В печати»…)
   * дата продажи (closedAt) остаётся прежней и «сделка закрыта» второй раз не звучит — аналитика и счета видят одну продажу.
   */
  moveTo(stage: Stage, actorId: string | null, now: Date, lostReason?: string | null, ai?: AiMove, fromKind?: Stage["kind"] | null): boolean {
    if (stage.id === this.props.stageId) return false;
    const from = this.props.stageId;
    const stillWon = fromKind === "won" && stage.kind === "won" && !!this.props.closedAt;
    this.props.stageId = stage.id;
    this.props.stageChangedAt = now;
    this.props.closedAt = stage.kind === "open" ? null : stillWon ? this.props.closedAt : now;
    this.props.lostReason = stage.kind === "lost" ? (lostReason ?? this.props.lostReason) : null;
    this.props.unsorted = false;
    this.#stageChanges.push({ fromStageId: from, toStageId: stage.id, actorId, ...(ai ? { byAi: true, aiReason: ai.reason, messageId: ai.messageId } : {}) });
    const moved = `Сделка Д${this.props.number}: этап «${stage.name}»${stage.kind === "lost" && lostReason ? ` — ${lostReason}` : ""}`;
    this.note(ai ? aiNoteText(moved, ai.reason, ai.quote) : moved, actorId);
    this.record(SalesEvents.dealStageChanged({ ...this.ref(), fromStageId: from, stageId: stage.id, source: this.props.source, at: now.toISOString() }));
    // Закрыта (успех или отказ) — платить по ней больше нельзя: её открытые счета отменит подписчик заказов.
    if (stage.kind !== "open" && !stillWon) this.record(SalesEvents.dealClosed({ ...this.ref(), outcome: stage.kind, reason: stage.kind === "lost" ? this.props.lostReason : null }));
    return true;
  }

  get assignedAt() {
    return this.props.assignedAt;
  }
  get routeTried(): readonly string[] {
    return this.props.routeTried;
  }

  /**
   * Купившего клиента забирает отдел сервиса: продавец (нынешний ответственный) запоминается, если ещё не записан, и
   * сделку ведёт сотрудник сервиса. Продажа в отчётах остаётся за продавцом. reason — почему передача (после оплаты —
   * «paid», кнопкой — «manual»).
   */
  handToService(agentId: string, now: Date, reason: AssigneeChangeReason = "paid", actorId: string | null = null) {
    if (agentId === this.props.assigneeId) return;
    this.props.sellerId ??= this.props.assigneeId;
    this.assign(agentId, now, reason, actorId);
  }

  assign(assigneeId: string | null, now: Date, reason: AssigneeChangeReason = "manual", actorId: string | null = null) {
    if (assigneeId === this.props.assigneeId) return;
    const from = this.props.assigneeId;
    this.props.assigneeId = assigneeId;
    this.props.assignedAt = assigneeId ? now : null;
    this.#assigneeChanges.push({ fromAssigneeId: from, toAssigneeId: assigneeId, reason, actorId, stageId: this.props.stageId });
    if (assigneeId) this.record(SalesEvents.dealAssigned({ ...this.ref(), fromAssigneeId: from, title: this.props.title }));
  }

  /** Заявку некому передать: отсчёт «нет ответа» — заново, от сейчас. */
  restartRouteTimer(now: Date) {
    if (this.props.assigneeId) this.props.assignedAt = now;
  }

  /** Круг отдал заявку менеджеру: он ответственный, а второй раз по «нет ответа» она ему не придёт. */
  route(assigneeId: string, now: Date) {
    this.assign(assigneeId, now, "route");
    if (!this.props.routeTried.includes(assigneeId)) this.props.routeTried = [...this.props.routeTried, assigneeId];
  }

  /**
   * Круг прошёл всех на смене, и никто не взял заявку: её получает наименее загруженный на смене, и она считается
   * принятой — «никто не взял» больше не повторяется (24.11: по одной заявке руководителям приходило по 150 уведомлений).
   * Клиент без ответа остаётся под правилом «клиент ждёт ответа».
   */
  autoAssign(assigneeId: string, now: Date, minutes: number) {
    this.route(assigneeId, now);
    this.props.unsorted = false;
    this.note(`Заявку никто не взял за ${minutes} мин — назначена автоматически наименее загруженному на смене`, null);
  }

  /** Связать с заказом клиента (и обновить сумму). */
  attachOrder(orderId: string | null, amount?: number) {
    if (orderId) this.props.orderId = orderId;
    if (amount) this.props.amount = amount;
  }

  /** Заказ отменён, а сделка остаётся (деньги клиента у нас): отвязать заказ, чтобы клиент мог оформить новый. */
  detachOrder() {
    this.props.orderId = null;
  }

  setAmount(amount: number) {
    this.props.amount = amount;
  }

  /** Сотрудник сменил бюджет отдельно от карточки (вместе с тарифом договорённости) — в ленту, как правка карточки. */
  changeAmount(amount: number, actorId: string | null) {
    const before = this.props.amount;
    if (before === amount) return;
    this.props.amount = amount;
    this.note(`Бюджет: ${formatPrice(before)} → ${formatPrice(amount)}`, actorId);
  }

  /**
   * Менеджер связался с клиентом (ответил в чате, позвонил, записал контакт) или нажал «Принять»: заявка из
   * «Неразобранного» принята и, если была ничья, — его. how — как именно, в ленту сделки.
   * Возвращает false, если сделка уже была разобрана.
   */
  accept(authorId: string, how?: string): boolean {
    if (!this.props.unsorted) return false;
    this.props.unsorted = false;
    // Взял в работу (связался с клиентом) — предложение отклонить снимается.
    this.props.tags = this.props.tags.filter((t) => t !== REJECTION_TAGS.spam && t !== REJECTION_TAGS.reject);
    if (!this.props.assigneeId) this.#assigneeChanges.push({ fromAssigneeId: null, toAssigneeId: authorId, reason: "accept", actorId: authorId, stageId: this.props.stageId });
    this.props.assigneeId ??= authorId;
    this.note(`Заявка принята в работу${how ? `: ${how}` : ""}`, authorId);
    return true;
  }

  get isUnsorted() {
    return this.props.unsorted;
  }

  /** Правка карточки (без этапа и ответственного — для них отдельные команды с историей). Смена бюджета — в ленту. */
  edit(patch: { title: string; contactName: string; amount: number; source: DealSource; tags: string[]; customFields: CustomFieldValues; contacts?: { phone: string | null; email: string | null; extraPhones: string[] } }, actorId: string | null) {
    const before = this.props.amount;
    this.props = {
      ...this.props,
      title: patch.title.slice(0, 200),
      contactName: patch.contactName.slice(0, 120),
      amount: patch.amount,
      source: patch.source,
      tags: [...new Set(patch.tags)].slice(0, 12),
      customFields: patch.customFields,
      ...(patch.contacts ? { contactPhone: patch.contacts.phone, contactEmail: patch.contacts.email, extraPhones: patch.contacts.extraPhones.slice(0, 5) } : {}),
    };
    if (before !== patch.amount) this.note(`Бюджет: ${formatPrice(before)} → ${formatPrice(patch.amount)}`, actorId);
  }

  /** Имя клиента вместо заглушки из мессенджера (см. placeholderName); настоящее имя не меняет. false — не сменилось. */
  nameContact(name: string): boolean {
    const next = name.trim().slice(0, 120);
    if (!next || !placeholderName(this.props.contactName) || placeholderName(next)) return false;
    this.props.contactName = next;
    return true;
  }

  addTag(tag: string) {
    this.props.tags = [...new Set([...this.props.tags, tag])].slice(0, 12);
  }

  /** Что предложил менеджер: спам, отклонить или ничего. */
  get rejectionRequest(): RejectionKind | null {
    if (this.props.tags.includes(REJECTION_TAGS.spam)) return "spam";
    if (this.props.tags.includes(REJECTION_TAGS.reject)) return "reject";
    return null;
  }

  /** Менеджер не удаляет заявку сам: предлагает, руководитель подтверждает. Пока ждёт — круг её не передаёт. */
  requestRejection(kind: RejectionKind, actorId: string, reason: string) {
    this.props.tags = [...new Set([...this.props.tags.filter((t) => t !== REJECTION_TAGS.spam && t !== REJECTION_TAGS.reject), REJECTION_TAGS[kind]])].slice(0, 12);
    this.note(`${kind === "spam" ? "Предложено отметить спамом" : "Предложено отклонить заявку"} — ждёт решения руководителя${reason ? `. Причина: ${reason}` : ""}`, actorId);
  }

  /**
   * Руководитель подтвердил отклонение (спам), а удалить заявку нельзя — по ней деньги или счёт клиента (why): она закрывается
   * «отказом» с причиной, отметка-предложение снимается. Событие «сделка закрыта» отменит её открытые счета.
   */
  closeRejected(lost: Stage, kind: RejectionKind, reason: string, why: string, actorId: string | null, now: Date) {
    this.props.tags = this.props.tags.filter((t) => t !== REJECTION_TAGS.spam && t !== REJECTION_TAGS.reject);
    this.moveTo(lost, actorId, now, `${kind === "spam" ? "Спам" : "Заявка отклонена"}${reason ? `: ${reason}` : ""}`);
    this.note(`Заявка не удалена (${why}) — закрыта «отказом»`, actorId);
  }

  /** Руководитель оставил заявку в работе. */
  declineRejection(actorId: string) {
    if (!this.rejectionRequest) return false;
    this.props.tags = this.props.tags.filter((t) => t !== REJECTION_TAGS.spam && t !== REJECTION_TAGS.reject);
    this.note("Руководитель оставил заявку в работе", actorId);
    return true;
  }

  linkClient(clientId: string | null) {
    this.props.clientId = clientId;
  }

  /** Откуда пришёл клиент — только если ещё не известно. */
  attributeIfUnknown(utm: Record<string, string>): boolean {
    if (this.props.utm) return false;
    this.props.utm = utm;
    return true;
  }

  /** Значение своего поля (ответ бота, правка менеджера). */
  setField(key: string, value: string | number | boolean | null) {
    this.props.customFields = { ...this.props.customFields, [key]: value };
  }

  /** Заполнить пустые свои поля (не перетирая то, что менеджер уже ввёл). */
  fillEmptyFields(values: CustomFieldValues): boolean {
    let changed = false;
    const next = { ...this.props.customFields };
    for (const [k, v] of Object.entries(values)) {
      if (blank(v) || !blank(next[k])) continue;
      next[k] = v;
      changed = true;
    }
    this.props.customFields = next;
    return changed;
  }

  /**
   * Слияние дубля: пустые поля (и свои поля сделки, и метки, откуда пришёл) заполняются из source, телефон source
   * становится дополнительным, теги объединяются. Перенос переписки, звонков, задач и истории этапов делает репозиторий.
   * Кого с кем сливать нельзя — mergeRefusal: закрытую сделку не вливают (mergeClosed), а в закрытую вливают только заявку
   * той же покупки — рядом с заказом успешной сделки, окно — windowDays (mergeIntoClosed: номер этой сделки и окно).
   */
  absorb(source: Deal, ctx: { targetStage: Stage | null; sourceStage: Stage | null; windowDays: number }, actorId: string | null) {
    const side = (d: Deal, stage: Stage | null) => ({ kind: stage?.kind ?? null, orderId: d.props.orderId, createdAt: d.props.createdAt ?? null, closedAt: d.props.closedAt });
    const refusal = mergeRefusal(side(this, ctx.targetStage), side(source, ctx.sourceStage), ctx.windowDays);
    if (refusal === "mergeClosed") throw new SalesError("mergeClosed", undefined, [source.number]);
    if (refusal === "mergeIntoClosed") throw new SalesError("mergeIntoClosed", undefined, [this.props.number, ctx.windowDays]);
    const s = source.props;
    this.fillEmptyFields(s.customFields);
    const phones = new Set([...this.props.extraPhones, ...s.extraPhones]);
    if (s.contactPhone && this.props.contactPhone && phoneKey(s.contactPhone) !== phoneKey(this.props.contactPhone)) phones.add(normalizePhone(s.contactPhone));
    if (this.props.contactPhone) phones.delete(normalizePhone(this.props.contactPhone));
    this.props = {
      ...this.props,
      contactName: this.props.contactName || s.contactName,
      contactPhone: this.props.contactPhone ?? s.contactPhone,
      contactEmail: this.props.contactEmail ?? s.contactEmail,
      clientId: this.props.clientId ?? s.clientId,
      orderId: this.props.orderId ?? s.orderId,
      assigneeId: this.props.assigneeId ?? s.assigneeId,
      sellerId: this.props.sellerId ?? s.sellerId ?? null,
      amount: this.props.amount || s.amount,
      utm: this.props.utm ?? s.utm,
      tags: [...new Set([...this.props.tags, ...s.tags])],
      extraPhones: [...phones],
      unsorted: false,
    };
    this.note(`Объединена со сделкой Д${s.number} «${s.title}»`, actorId);
  }
}
