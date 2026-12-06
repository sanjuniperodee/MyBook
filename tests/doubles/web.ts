import type { User } from "@/server/auth";
import { Role, type RoleRepository } from "@/modules/access/domain";
import { StaffResolver } from "@/modules/access/application/services";
import { isPhoneEmail } from "@/modules/identity/domain";

// ─── двойники запроса бэкенда (@/shared/infrastructure/http/request) и container() ─
// Подключаются в тесте так:
//   vi.mock("@/shared/infrastructure/http/request", async (real) => ({ ...(await real<object>()), ...(await import("./doubles/web")).nextHeaders }));

/** Текущий запрос: тест задаёт заголовки и cookie перед вызовом. */
export const request = { headers: new Headers(), cookies: new Map<string, string>() };

export function resetRequest(headers: Record<string, string> = {}) {
  // Двойник container() имитирует сервер с БД: без DATABASE_URL webApiOnly() увёл бы вызовы в HTTP.
  process.env.DATABASE_URL ??= "postgres://test/mybook";
  request.headers = new Headers(headers);
  request.cookies.clear();
}

export const nextHeaders = {
  headers: async () => request.headers,
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name)! } : undefined),
    set: (name: string, value: string) => void request.cookies.set(name, value),
    delete: (name: string) => void request.cookies.delete(name),
  }),
};

/** redirect() и notFound() прерывают обработку исключением; двойники бросают узнаваемые. */
export class Redirect extends Error {
  /** Как у redirect() бэкенда (src/shared/infrastructure/http/request.ts): по digest обработчик API узнаёт переход. */
  readonly digest: string;
  constructor(readonly url: string) {
    super(`redirect ${url}`);
    this.digest = `NEXT_REDIRECT;replace;${url};307;`;
  }
}

export class NotFound extends Error {}

export const nextNavigation = {
  redirect: (url: string): never => {
    throw new Redirect(url);
  },
  notFound: (): never => {
    throw new NotFound("notFound");
  },
};

// ─── люди и роли ─────────────────────────────────────────────────────────────

/** Роль без «Видеть клиентов и их книги» (clients.view). */
const manager = Role.restore("r-manager", { name: "Менеджер", scope: "own", permissions: ["deals.view", "orders.edit"], key: "manager" });
/** Роли с одним правом из «Заказы и производство»: видеть заказы и скачивать файлы для типографии. */
const orderViewer = Role.restore("r-orders", { name: "Заказы", scope: "all", permissions: ["orders.view"], key: null });
const printer = Role.restore("r-print", { name: "Типография", scope: "all", permissions: ["orders.files"], key: null });
/** Клиенты и их книги: только смотреть (clients.view) и ещё менять (clients.edit). */
const clientViewer = Role.restore("r-clients", { name: "Клиенты", scope: "all", permissions: ["clients.view"], key: null });
const clientEditor = Role.restore("r-clients-edit", { name: "Редактор книг", scope: "all", permissions: ["clients.view", "clients.edit"], key: null });
/** Переписка: только свои диалоги (scope own). */
const chatAgent = Role.restore("r-chats", { name: "Чаты", scope: "own", permissions: ["chats.view"], key: null });
/** Менеджер продаж: свои сделки и чаты, пишет клиентам (scope own). */
const salesAgent = Role.restore("r-sales", { name: "Менеджер продаж", scope: "own", permissions: ["deals.view", "deals.edit", "chats.view", "chats.send"], key: "manager" });
/** Старший менеджер продаж «только свои»: ещё заводит клиентов и выдаёт доступ (clients.create), полных номеров не видит. */
const salesLead = Role.restore("r-sales-lead", { name: "Старший менеджер", scope: "own", permissions: ["deals.view", "deals.edit", "chats.view", "chats.send", "clients.view", "clients.create"], key: null });
/** Старший продавец «только свои»: как старший менеджер, и ещё продаёт ниже прайса без лимита скидки (prices.discount_unlimited). */
const salesHead = Role.restore("r-sales-head", { name: "Старший продавец", scope: "own", permissions: ["deals.view", "deals.edit", "chats.view", "chats.send", "clients.view", "clients.create", "prices.discount_unlimited"], key: null });
/** Менеджер продаж «только свои» со звонками через АТС (calls.make) и полными номерами (clients.contacts). */
const salesCaller = Role.restore("r-sales-caller", { name: "Менеджер со звонками", scope: "own", permissions: ["deals.view", "deals.edit", "chats.view", "chats.send", "calls.make", "clients.contacts"], key: "manager" });
/** Менеджер «только свои» с выгрузкой клиентов (clients.view + export + contacts). */
const clientExporter = Role.restore("r-client-export", { name: "Менеджер с выгрузкой", scope: "own", permissions: ["clients.view", "clients.export", "clients.contacts"], key: null });
/** Старший смены: все записи, заказы и команда (сверяет ручные оплаты), но не руководитель магазина. */
const supervisor = Role.restore("r-supervisor", { name: "Старший смены", scope: "all", permissions: ["orders.view", "orders.edit", "team.manage"], key: null });
/** Отдел сервиса: все записи, но только воронка оплаченных (p-paid). */
const serviceDesk = Role.restore("r-service", { name: "Отдел сервиса", scope: "all", permissions: ["deals.view", "deals.edit"], key: null, pipelines: ["p-paid"] });
const allRoles = [serviceDesk, manager, orderViewer, printer, clientViewer, clientEditor, chatAgent, salesAgent, salesLead, salesHead, salesCaller, clientExporter, supervisor];

const roles: RoleRepository = {
  nextId: () => "r-new",
  findById: async (id) => allRoles.find((r) => r.id === id) ?? null,
  findByKey: async () => null,
  assignedCount: async () => 0,
  add: async () => {},
  save: async () => {},
  remove: async () => {},
};

/** Правила «Безопасности» CRM: белый список IP и обязательная 2FA. */
export const security = { allowlist: "", require2fa: false };

export const person = (id: string, over: Partial<User> = {}) =>
  ({ id, email: `${id}@b.kz`, name: id, role: "user", staffDisabled: false, crmRoleId: null, totpEnabledAt: null, totpSecret: null, lastSeenAt: new Date(), ...over }) as User;

export const client = person("u1");
/** Сотрудник без роли — руководитель со всеми правами. */
export const owner = person("boss", { role: "admin" });
/** Менеджер: сделки и заказы, клиентов и их книги по роли не видит. */
export const anna = person("anna", { role: "admin", crmRoleId: manager.id });
/** Видит заказы (orders.view), файлы для типографии — нет. */
export const olga = person("olga", { role: "admin", crmRoleId: orderViewer.id });
/** Скачивает файлы для типографии (orders.files), заказы в CRM не видит. */
export const pavel = person("pavel", { role: "admin", crmRoleId: printer.id });
/** Видит клиентов и их книги (clients.view), менять не может. */
export const vera = person("vera", { role: "admin", crmRoleId: clientViewer.id });
/** Видит и меняет книги клиентов (clients.view + clients.edit). */
export const egor = person("egor", { role: "admin", crmRoleId: clientEditor.id });
/** Видит переписку (chats.view), но только свои диалоги. */
export const dina = person("dina", { role: "admin", crmRoleId: chatAgent.id });
/** Менеджер продаж «только свои»: ведёт свои сделки и чаты, неразобранные себе не берёт. */
export const lena = person("lena", { role: "admin", crmRoleId: salesAgent.id });
/** Старший менеджер «только свои»: сделки, чаты, заводит клиентов и выдаёт доступ; полные номера скрыты. */
export const kira = person("kira", { role: "admin", crmRoleId: salesLead.id });
/** Старший продавец «только свои»: продаёт ниже прайса без лимита скидки. */
export const rita = person("rita", { role: "admin", crmRoleId: salesHead.id });
/** Менеджер «только свои» с внутренним номером АТС: звонит через Zadarma и пишет клиентам своих сделок. */
export const timur = person("timur", { role: "admin", crmRoleId: salesCaller.id, sipExtension: "101" });
/** Менеджер «только свои», которому можно выгружать клиентов в CSV. */
export const nadia = person("nadia", { role: "admin", crmRoleId: clientExporter.id });
/** Старший смены (scope all, orders.edit + team.manage): сверяет оплаты, свою запись — нет. */
export const sasha = person("sasha", { role: "admin", crmRoleId: supervisor.id });
/** Отдел сервиса: видит и ведёт сделки только воронки оплаченных (p-paid). */
export const sveta = person("sveta", { role: "admin", crmRoleId: serviceDesk.id });
export const withTwoFactor = { totpEnabledAt: new Date(), totpSecret: "secret" };

const sessions = new Map<string, User>();

/** Вход: cookie сессии, по которой container().identity находит пользователя. */
export function signIn(u: User) {
  sessions.set(u.id, u);
  request.cookies.set("mb_session", u.id);
}

// ─── container() ─────────────────────────────────────────────────────────────

/**
 * Подменный корень композиции: сессии и права — настоящий StaffResolver на ролях в памяти,
 * остальные модули тест дописывает сам (fake.authoring = …).
 */
export const fake: Record<string, Record<string, unknown>> = {};

export function resetContainer() {
  for (const k of Object.keys(fake)) delete fake[k];
  sessions.clear();
  security.allowlist = "";
  security.require2fa = false;
  Object.assign(fake, {
    identity: { tokens: { hash: (t: string) => t }, queries: { userBySession: async (hash: string) => sessions.get(hash) ?? null, touch: async () => {} } },
    access: { resolver: new StaffResolver(roles, { load: async () => security, save: async () => {} }, { isPhoneEmail }), audit: { record: async () => {} } },
    rateLimiter: { hit: async () => true, peek: async () => null, reset: async () => {} },
  });
}

export const containerModule = { container: () => fake };
