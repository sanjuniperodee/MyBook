import "server-only";
import { notFound, redirect } from "@/shared/infrastructure/http/request";
import { cache } from "react";
import { admin } from "@/i18n/admin";
import { trustedClientIp } from "@/server/rateLimit";
import type { StaffGate } from "@/modules/access";
import { StaffContext } from "@/modules/access/domain/StaffContext";
import { isPhoneEmail } from "@/modules/identity/domain/Login";
import type { Permission, RoleScope } from "@/shared/domain/permissions";
import { getCurrentUser, type User } from "./auth";
import { legacyRequestContext } from "./request-context";
import { crmStaffAccess, type StaffAccessDto } from "./v1-local-bridge-crm";

/**
 * Веб-адаптер прав сотрудников CRM: guards для страниц (редирект/404), server actions и API (исключение).
 * Правила (роли, видимость, правила безопасности) — в AccessModule.
 */
export interface Staff {
  user: User;
  roleName: string;
  roleKey: string | null;
  scope: RoleScope;
  permissions: ReadonlySet<Permission>;
  /** Руководитель: все права, роль не ограничивает. */
  isOwner: boolean;
  /** Контекст прав из домена Access. */
  context: StaffContext;
}

/** Метка общая для слоёв бандла Next.js: ForbiddenError.is() узнаёт ошибку, даже если класс загружен дважды. */
const FORBIDDEN_ERROR = Symbol.for("mybook.forbidden-error");

export class ForbiddenError extends Error {
  readonly [FORBIDDEN_ERROR] = true;
  constructor(message = "Недостаточно прав для этого действия") {
    super(message);
  }
  static is(err: unknown): err is ForbiddenError {
    return typeof err === "object" && err !== null && (err as Record<symbol, unknown>)[FORBIDDEN_ERROR] === true;
  }
}

const account = (u: User) => ({ id: u.id, role: u.role, staffDisabled: u.staffDisabled, crmRoleId: u.crmRoleId, twoFactorEnabled: !!u.totpEnabledAt && !!u.totpSecret });

let containerModule: Promise<typeof import("./container")> | undefined;
const loadContainer = () => (containerModule ??= import("./container"));

/**
 * Права сотрудника и правило безопасности для пользователя — из модуля Access (сайт с БД и mybook-api). Сайт без БД
 * (ADR 0012, A5 — Раздел 5) берёт то же через API v1 (`webCrmStaff`): src/server/v1-local-bridge-crm.ts.
 */
export async function localStaffAccess(user: User): Promise<StaffAccessDto> {
  const { container } = await loadContainer();
  const resolver = container().access.resolver;
  const ctx = await resolver.resolve(account(user));
  if (!ctx) return { staff: null, gate: null };
  const gate = await resolver.gate(account(user), await trustedClientIp());
  return { staff: { roleName: ctx.roleName, roleKey: ctx.roleKey, scope: ctx.scope, permissions: [...ctx.permissions], isOwner: ctx.isOwner, pipelines: ctx.pipelines ? [...ctx.pipelines] : null }, gate };
}

const access = cache(async () => {
  const ctx = legacyRequestContext();
  if (ctx) return ctx.staff ? { staff: ctx.staff, gate: ctx.gate } : null;
  const user = await getCurrentUser();
  if (!user) return null;
  const dto = await crmStaffAccess(() => localStaffAccess(user));
  if (!dto.staff) return null;
  const s = dto.staff;
  const context = new StaffContext(user.id, s.roleName, s.roleKey, s.scope, new Set(s.permissions as Permission[]), s.isOwner, { isPhoneEmail }, s.pipelines ?? null);
  const staff: Staff = { user, roleName: s.roleName, roleKey: s.roleKey, scope: s.scope, permissions: context.permissions, isOwner: s.isOwner, context };
  return { staff, gate: dto.gate as StaffGate };
});

/** Сотрудник без проверок безопасности — для каркаса админки и страницы «Безопасность». */
const loadStaff = cache(async (): Promise<Staff | null> => (await access())?.staff ?? null);

/** Что мешает сотруднику работать в CRM: вход не из разрешённой сети или не настроена обязательная 2FA. */
const staffGate = cache(async (): Promise<StaffGate> => (await access())?.gate ?? null);

/** Текущий сотрудник, если его ничего не блокирует. Кэшируется на запрос. */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const staff = await loadStaff();
  if (!staff) return null;
  return (await staffGate()) ? null : staff;
});

export function can(staff: Staff | null, ...perms: Permission[]) {
  return !!staff && staff.context.can(...perms);
}

/** Для страниц: не сотрудник — на сайт, нет права — 404 (не раскрываем, что раздел существует). */
export async function requireStaff(...perms: Permission[]): Promise<Staff> {
  const staff = await getStaff();
  if (!staff) {
    const gate = await staffGate();
    if (gate === "ip") redirect("/admin-denied");
    if (gate === "2fa") redirect("/admin/security");
    const user = await getCurrentUser();
    redirect(user ? "/books" : "/login?next=/admin");
  }
  if (!can(staff, ...perms)) notFound();
  return staff;
}

/** Для server actions и API: исключение без редиректа. */
export async function assertStaff(...perms: Permission[]): Promise<Staff> {
  const staff = await getStaff();
  if (!staff || !can(staff, ...perms)) throw new ForbiddenError();
  return staff;
}

/** Каркас админки и «Безопасность»: пускает сотрудника, которому осталось только настроить 2FA. */
export async function requireStaffShell(): Promise<{ staff: Staff; gate: StaffGate }> {
  const staff = await loadStaff();
  if (!staff) {
    const user = await getCurrentUser();
    redirect(user ? "/books" : "/login?next=/admin");
  }
  const gate = await staffGate();
  if (gate === "ip") redirect("/admin-denied");
  return { staff, gate };
}

export async function assertStaffShell(): Promise<Staff> {
  const staff = await loadStaff();
  if (!staff || (await staffGate()) === "ip") throw new ForbiddenError();
  return staff;
}

export function canSeeAssigned(staff: Staff, assigneeId: string | null | undefined, sellerId?: string | null) {
  return staff.context.canSee(assigneeId, sellerId);
}

/** Кто смотрит отчёт (для выборок reporting): id и видит ли чужие записи. */
export function staffViewer(staff: Staff) {
  return { userId: staff.user.id, seesAll: staff.scope === "all", pipelines: staff.context.pipelines };
}

/**
 * Книги и заказы клиента: роль «только свои» — только своих клиентов (менеджер клиента — сотрудник), заказ — ещё и если
 * сотрудник его ответственный. Неразобранных клиентов роль не видит.
 */
export function canSeeClientRecords(staff: Staff, managerId: string | null | undefined, orderAssigneeId?: string | null) {
  return staff.context.ownsClient(managerId, orderAssigneeId);
}

/** Заказ виден сотруднику (см. canSeeClientRecords); нет заказа — false. */
export async function canSeeOrder(staff: Staff, orderId: string) {
  if (staff.scope === "all") return true;
  const { container } = await loadContainer();
  const own = await container().reporting.orderOwnership(orderId);
  return !!own && canSeeClientRecords(staff, own.managerId, own.assigneeId);
}

/** Для server actions и API: чужой заказ у роли «только свои» — как будто его нет. */
export async function assertOrderVisible(staff: Staff, orderId: string) {
  if (!(await canSeeOrder(staff, orderId))) throw new ForbiddenError();
}

/** Книга видна сотруднику: роль «только свои» — книги своих клиентов. */
export async function canSeeBook(staff: Staff, bookId: string) {
  if (staff.scope === "all") return true;
  const { container } = await loadContainer();
  const own = await container().reporting.bookOwnership(bookId);
  return !!own && canSeeClientRecords(staff, own.managerId);
}

export function canAssignOthers(staff: Staff) {
  return staff.context.canAssignOthers;
}

/**
 * Воронки роли (например, «Отдел сервиса» — только оплаченные): списки воронок и этапов, которые сотрудник видит. Без
 * ограничения — как есть.
 */
export function visiblePipelines<T extends { id: string }>(staff: Staff, list: readonly T[]): T[] {
  return list.filter((p) => staff.context.seesPipeline(p.id));
}
export function visibleStages<T extends { pipelineId: string }>(staff: Staff, list: readonly T[]): T[] {
  return list.filter((s) => staff.context.seesPipeline(s.pipelineId));
}

/** Этап — в воронке, которую сотрудник видит (сделка на нём видна, на него можно перевести или создать сделку). */
export async function seesStage(staff: Staff, stageId: string | null | undefined) {
  if (!staff.context.pipelines) return true;
  if (!stageId) return false;
  const { container } = await loadContainer();
  const stage = (await container().sales.queries.listStages()).find((s) => s.id === stageId);
  return staff.context.seesPipeline(stage?.pipelineId);
}

/** Сделка видна: «только свои» — своя, неразобранная или проданная этим сотрудником, и она в воронке роли. */
export async function canSeeDeal(staff: Staff, deal: { assigneeId: string | null; stageId: string; sellerId?: string | null }) {
  return canSeeAssigned(staff, deal.assigneeId, deal.sellerId) && (await seesStage(staff, deal.stageId));
}

/** Чужая запись у роли «только свои» — как будто её нет. */
export function assertVisible(staff: Staff, assigneeId: string | null | undefined) {
  if (!canSeeAssigned(staff, assigneeId)) throw new ForbiddenError();
}

/** Карточка сделки видна и продавцу: он продал её до передачи отделу сервиса (нить «кто продал → кто ведёт»). */
export function assertDealVisible(staff: Staff, deal: { assigneeId: string | null; sellerId?: string | null }) {
  if (!canSeeAssigned(staff, deal.assigneeId, deal.sellerId)) throw new ForbiddenError();
}

/**
 * Работать с записью (писать клиенту, двигать, принимать оплату) может её ответственный или роль «все записи».
 * Роль «только свои» видит неразобранные, но не берёт их себе: заявки раздаёт круг или руководитель.
 */
export function canWork(staff: Staff, assigneeId: string | null | undefined) {
  return staff.context.canWork(assigneeId);
}

/**
 * Почему с записью работать нельзя — текст для сотрудника; null — можно. Для действий, которые отвечают отказом, а не
 * исключением: «Позвонить» и «Открыть чат» показывают его всплывающим сообщением, и страница не падает.
 */
export function workRefusal(staff: Staff, assigneeId: string | null | undefined): string | null {
  if (canWork(staff, assigneeId)) return null;
  return assigneeId ? admin.recordNotYours : admin.recordUnsorted;
}

export function assertWorkable(staff: Staff, assigneeId: string | null | undefined) {
  const refusal = workRefusal(staff, assigneeId);
  if (refusal) throw new ForbiddenError(refusal);
}

export function contactView(staff: Staff, v: { phone?: string | null; email?: string | null }) {
  return staff.context.contacts(v);
}

/** Запись в журнал действий. */
export async function audit(staff: Staff | null, action: string, entity: string, entityId?: string | null, details?: Record<string, unknown>) {
  const { container } = await loadContainer();
  await container().access.audit.record({ actorId: staff?.user.id ?? null, action, entity, entityId, details });
}

/**
 * Журнал после записи денег: платёж уже в базе, поэтому сбой журнала не превращается в ошибку для сотрудника — иначе он
 * отправит форму ещё раз. Ошибка — в лог сервера.
 */
export async function auditAfterMoney(staff: Staff | null, action: string, entity: string, entityId?: string | null, details?: Record<string, unknown>) {
  try {
    await audit(staff, action, entity, entityId, details);
  } catch (err) {
    console.error(`[audit] ${action} ${entity} ${entityId ?? ""}: журнал не записан, деньги записаны`, err);
  }
}
