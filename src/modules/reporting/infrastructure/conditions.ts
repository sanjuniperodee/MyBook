import "server-only";
import { and, eq, gte, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { crmCalls, crmConversations, crmDeals, crmTasks, orders, users } from "@/shared/infrastructure/db/schema";
import { booksUserId, crmDealsId, crmTasksId, ordersUserId } from "@/shared/infrastructure/db/refs";
import { localDay } from "./time";

/**
 * Общие условия выборок CRM: плитка «Моего дня», бейдж меню и экран по ссылке считают по одному условию, поэтому
 * числа не расходятся (tasks-d1). Число — отдельным count(*), а не длиной выборки с LIMIT.
 */

/** Кто смотрит отчёт: его id и видит ли он чужие записи. */
export interface Viewer {
  userId: string;
  seesAll: boolean;
  /** Воронки, сделки которых сотрудник видит (роль «Отдел сервиса» — только оплаченные); null или нет — все. */
  pipelines?: readonly string[] | null;
}

/**
 * Сделки только воронок роли: этап сделки — из этих воронок. Без ограничения — undefined (условие не добавляется).
 * Пустой список не бывает (роль без воронок — «все»), но и он ничего не показал бы.
 */
export function inPipelines(viewer: Viewer, stageColumn: AnyPgColumn | SQL): SQL | undefined {
  if (!viewer.pipelines) return undefined;
  if (!viewer.pipelines.length) return sql`false`;
  return sql`${stageColumn} in (select s.id from crm_stages s where s.pipeline_id::text in (${sql.join(viewer.pipelines.map((id) => sql`${id}`), sql`, `)}))`;
}

/** Видимость для роли «только свои»: запись без ответственного или моя. */
export function visibleTo(viewer: Viewer, column: AnyPgColumn): SQL | undefined {
  if (viewer.seesAll) return undefined;
  return or(eq(column, viewer.userId), isNull(column));
}

/**
 * Видимость сделок для роли «только свои»: моя, неразобранная — или та, которую я продал (seller_id). Купившего клиента
 * после оплаты ведёт отдел сервиса, но продавец остаётся с нитью «кто продал → кто ведёт» и возвращает сделку себе.
 */
export function dealVisibleTo(viewer: Viewer): SQL | undefined {
  if (viewer.seesAll) return undefined;
  const me = viewer.userId;
  return or(eq(crmDeals.assigneeId, me), isNull(crmDeals.assigneeId), eq(crmDeals.sellerId, me));
}

/**
 * Книги и заказы для роли «только свои»: только своих клиентов (users.manager_id = я), заказы — ещё и где я
 * ответственный. Неразобранных клиентов (без менеджера) роль не видит — в отличие от visibleTo для сделок и чатов.
 */
export function ownClientOrders(viewer: Viewer): SQL | undefined {
  if (viewer.seesAll) return undefined;
  const me = viewer.userId;
  return or(eq(orders.assigneeId, me), sql`exists (select 1 from ${users} u where u.id = ${ordersUserId} and u.manager_id = ${me})`);
}

/** Книги своих клиентов (см. ownClientOrders) — для выборок из books без join на users. */
export function ownClientBooks(viewer: Viewer): SQL | undefined {
  if (viewer.seesAll) return undefined;
  const me = viewer.userId;
  return sql`exists (select 1 from ${users} u where u.id = ${booksUserId} and u.manager_id = ${me})`;
}

/** Я исполнитель задачи: главный (assignee_id) или соисполнитель карточки доски (crm_task_members). */
export const assignedTo = (userId: string) => or(eq(crmTasks.assigneeId, userId), sql`exists (select 1 from crm_task_members m where m.task_id = ${crmTasksId} and m.user_id = ${userId} and m.role = 'assignee')`)!;

/**
 * Задачи на сегодня: мои (и как соисполнителя) и ничьи открытые со сроком до конца дня магазина (просроченные — тоже),
 * кроме убранных в архив доски. Как бейдж «Задачи».
 */
export const todayTasks = (userId: string) => and(isNull(crmTasks.doneAt), isNull(crmTasks.archivedAt), lt(crmTasks.dueAt, localDay(1)), or(assignedTo(userId), isNull(crmTasks.assigneeId)));

/** Клиент ждёт ответа: открытый диалог с ожиданием — как фильтр «Ждут ответа» в «Чатах». */
export const waitingChats = (viewer: Viewer) => and(isNotNull(crmConversations.awaitingSince), eq(crmConversations.status, "open"), visibleTo(viewer, crmConversations.assigneeId));

/** Пропущенные входящие за 3 дня, по которым не перезвонили, — как бейдж «Звонки» и фильтр «Пропущенные». */
export const missedCalls = (viewer: Viewer) =>
  and(eq(crmCalls.status, "missed"), eq(crmCalls.direction, "in"), isNull(crmCalls.handledAt), gte(crmCalls.startedAt, sql`now() - interval '3 days'`), visibleTo(viewer, crmCalls.staffId));

/**
 * У сделки нет открытой задачи — нет следующего шага: фильтр сделок «Без задачи» (task=none) и плитка «Моего дня».
 * В выборке из crm_deals; по частичному индексу crm_tasks_open_deal_idx.
 */
export const noOpenTask = () => sql`not exists (select 1 from crm_tasks t where t.deal_id = ${crmDealsId} and t.done_at is null and (t.board_id is null or t.board_id in (select b.id from crm_boards b where b.is_default)))`;
