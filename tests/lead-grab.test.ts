import { beforeEach, describe, expect, it, vi } from "vitest";
import { fake, lena, owner, resetContainer, resetRequest, signIn } from "./doubles/web";

vi.mock("@/shared/infrastructure/http/request", async (real) => ({ ...(await real<object>()), ...(await import("./doubles/web")).nextHeaders, ...(await import("./doubles/web")).nextNavigation }));
vi.mock("@/server/container", async () => (await import("./doubles/web")).containerModule);
vi.mock("@/shared/infrastructure/database", () => ({ rootDb: {}, executor: () => ({}) }));
vi.mock("@/modules/workspace", () => ({ notify: async () => {}, notifyMentions: async () => {}, readChatNotifications: async () => false, staffNotifier: { notifyAllWith: async () => {} }, listFields: async () => [], readFieldValues: () => ({}) }));

const { sendMessageAction, assignConversationAction, markReadAction, takeConversationAction } = await import("@/server/crm-actions/chats");
const { acceptDealAction, assignDealAction, moveDealAction, rejectDealAction } = await import("@/server/crm-actions/deals");

const CONV = "0d0d0d0d-0000-4000-8000-0000000000c1";
const DEAL = "0d0d0d0d-0000-4000-8000-0000000000d1";

/** Неразобранную заявку менеджер «только свои» видит, но не берёт себе: ни ответом, ни кнопкой, ни этапом. */
describe("Заявки раздаёт круг: менеджер не берёт ничьи себе", () => {
  let assigneeId: string | null;
  let sent: number;
  let read: number;
  let assigned: (string | null)[];

  beforeEach(() => {
    resetRequest();
    resetContainer();
    assigneeId = null;
    sent = 0;
    read = 0;
    assigned = [];
    const conv = () => ({ id: CONV, assigneeId, unread: 2, contactName: "Айгерим", chatId: "77011234567", lastMessageText: "", dealId: null, meta: {} });
    const deal = () => ({ id: DEAL, number: 5, title: "Заявка", assigneeId, clientId: null, unsorted: true });
    fake.messaging = {
      queries: { conversation: async () => conv() },
      chats: {
        send: async () => (sent++, { id: "m1", status: "sent" }),
        markRead: async () => void read++,
        assign: async (_id: string, to: string | null) => void assigned.push(to),
        assignDealConversations: async () => {},
      },
    };
    fake.sales = {
      deals: {
        findById: async () => deal(),
        acceptByStaff: async () => ({ ...deal(), assigneeId: assigneeId ?? "boss" }),
        assign: async (_id: string, to: string | null) => void assigned.push(to),
        stage: async () => ({ id: "s1", kind: "open" }),
        move: async () => null,
        note: async () => {},
      },
    };
    fake.marketing = { service: { shopWhatsapp: async () => "77000000000" } };
    fake.access = { ...fake.access, queries: { activeStaff: async (id: string) => ({ id, name: id, email: `${id}@b.kz` }) } };
  });

  it("ничья заявка: ответить, назначить себе, принять, двинуть — нельзя; «прочитано» за ответственного не ставится", async () => {
    signIn(lena);
    await expect(sendMessageAction(CONV, "Здравствуйте")).rejects.toThrow("Заявку распределяет круг");
    await expect(assignConversationAction(CONV, "0d0d0d0d-0000-4000-8000-00000000aaaa")).rejects.toThrow();
    // Действия по кнопке отказывают текстом (тост), а не исключением: в проде от исключения остаётся только digest.
    expect(await acceptDealAction(DEAL)).toEqual({ ok: false, message: expect.stringContaining("Заявку распределяет круг") });
    expect(await assignDealAction(DEAL, "0d0d0d0d-0000-4000-8000-00000000aaaa")).toMatchObject({ ok: false });
    expect(await moveDealAction(DEAL, "0d0d0d0d-0000-4000-8000-0000000000e1")).toEqual({ ok: false, message: expect.stringContaining("Заявку распределяет круг") });
    await markReadAction(CONV);
    expect([sent, read, assigned]).toEqual([0, 0, []]);
  });

  it("спам: менеджер только предлагает (сделка не удаляется, номер не блокируется), руководитель — сразу", async () => {
    const calls: string[] = [];
    Object.assign(fake.sales.deals as object, {
      requestRejection: async (_id: string, kind: string) => void calls.push(`request:${kind}`),
      reject: async () => void calls.push("reject"),
    });
    Object.assign(fake.messaging.chats as object, { blockDealContacts: async () => void calls.push("block") });
    signIn(lena);
    assigneeId = "lena";
    expect(await rejectDealAction(DEAL, true, "реклама")).toMatchObject({ requested: true });
    expect(calls).toEqual(["request:spam"]);
    signIn(owner);
    expect(await rejectDealAction(DEAL, true)).toMatchObject({ requested: false });
    expect(calls).toEqual(["request:spam", "block", "reject"]);
  });

  it("чужой номер в сообщении не уходит без причины; с причиной — уходит", async () => {
    signIn(lena);
    assigneeId = "lena";
    expect(await sendMessageAction(CONV, "пишите мне +7 707 555 12 34")).toMatchObject({ blocked: expect.stringContaining("номер телефона") });
    expect(sent).toBe(0);
    await sendMessageAction(CONV, "пишите мне +7 707 555 12 34", "номер курьера");
    expect(sent).toBe(1);
  });

  it("своя заявка — работает; руководитель — с любой", async () => {
    signIn(lena);
    assigneeId = "lena";
    await sendMessageAction(CONV, "Здравствуйте");
    await markReadAction(CONV);
    expect([sent, read]).toEqual([1, 1]);
    signIn(owner);
    assigneeId = null;
    await sendMessageAction(CONV, "Здравствуйте");
    await assignDealAction(DEAL, "0d0d0d0d-0000-4000-8000-00000000aaaa");
    expect(sent).toBe(2);
    expect(assigned).toEqual(["0d0d0d0d-0000-4000-8000-00000000aaaa"]);
  });
});

/**
 * Чаты — не заявки: ничей диалог виден всем и берётся кнопкой «Взять в работу» (решение владельца). Сделки остаются
 * на круге — выше; здесь только диалоги.
 */
describe("Ничей чат: «Взять в работу» за сотрудником", () => {
  let assigneeId: string | null;
  let assigned: (string | null)[];
  let audited: string[];

  beforeEach(() => {
    resetRequest();
    resetContainer();
    assigneeId = null;
    assigned = [];
    audited = [];
    const conv = () => ({ id: CONV, assigneeId, unread: 2, contactName: "Айгерим", chatId: "77011234567", lastMessageText: "", dealId: null, meta: {} });
    fake.messaging = {
      queries: { conversation: async () => conv() },
      chats: {
        assign: async (_id: string, to: string | null) => {
          assigned.push(to);
          assigneeId = to;
        },
      },
    };
    fake.access = { ...fake.access, queries: { activeStaff: async (id: string) => ({ id, name: id, email: `${id}@b.kz` }) }, audit: { record: async (row: { action: string }) => void audited.push(row.action) } };
  });

  it("менеджер «только свои» берёт ничат себе; повторное нажатие — ok без второй записи", async () => {
    signIn(lena);
    expect(await takeConversationAction(CONV)).toEqual({ ok: true });
    expect(assigned).toEqual(["lena"]);
    expect(audited).toEqual(["chat.take"]);
    // Свой диалог — повторное нажатие ничего не меняет (гонка двух сотрудников не плодит записей).
    expect(await takeConversationAction(CONV)).toEqual({ ok: true });
    expect(assigned).toEqual(["lena"]);
    expect(audited).toEqual(["chat.take"]);
  });

  it("занятой чужим диалог не взять: отказ текстом (гонку проигравший видит его же), запись не меняется", async () => {
    assigneeId = "0d0d0d0d-0000-4000-8000-00000000aaaa";
    signIn(owner);
    expect(await takeConversationAction(CONV)).toEqual({ ok: false, message: "Диалог уже ведёт другой сотрудник" });
    expect(assigned).toEqual([]);
    expect(audited).toEqual([]);
    // Гонка: менеджер видел ничат, но его успели взять — тот же отказ текстом, а не исключение.
    signIn(lena);
    expect(await takeConversationAction(CONV)).toEqual({ ok: false, message: "Диалог уже ведёт другой сотрудник" });
    expect(assigned).toEqual([]);
  });

  it("руководитель («все записи») берёт ничат себе", async () => {
    signIn(owner);
    expect(await takeConversationAction(CONV)).toEqual({ ok: true });
    expect(assigned).toEqual(["boss"]);
  });
});
