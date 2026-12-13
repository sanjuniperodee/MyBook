import { dashboard } from "./infrastructure/Dashboard";
import { attentionDeals } from "./infrastructure/Attention";
import { managerListCounts } from "./infrastructure/ManagerLists";
import { morningDigest } from "./infrastructure/Digest";
import { vcardClients } from "./infrastructure/Vcard";
import { paymentsExport } from "./infrastructure/PaymentsExport";
import { myDay } from "./infrastructure/MyDay";
import { search } from "./infrastructure/Search";
import { clientBrief, dealAssigneeHistory, dealById, dealCard, staffRoleKey } from "./infrastructure/DealCard";
import { clientById, clientCard } from "./infrastructure/ClientCard";
import { conversationContext, inbox } from "./infrastructure/Inbox";
import { callJournal, taskById, taskList } from "./infrastructure/Lists";
import { bookOwnership, orderCrm, orderExport, orderList, orderNotice, orderOwnership, orderStatusOf, productionBoard } from "./infrastructure/Orders";
import { dealList, dealTagCounts, dealTotals, savedViews, stageCounts } from "./infrastructure/Deals";
import { duplicateGroups } from "./infrastructure/Duplicates";
import { bookList } from "./infrastructure/Books";
import { FORECAST_WINDOW_DAYS, pipelineForecast, salesAnalytics } from "./infrastructure/SalesAnalytics";
import { crmCounters } from "./infrastructure/Counters";
import { getLive } from "./infrastructure/Live";
import { queryClients, segmentCounts } from "./infrastructure/Clients";
import { financeIssueData, financeReport } from "./infrastructure/Finance";
import { expenseRows, profitReport } from "./infrastructure/Profit";
import { leadStats, salesRegister } from "./infrastructure/LeadStats";
import { stageOrderCandidates, stageOrderPaid } from "./infrastructure/StageOrder";
import { aiStageCandidates } from "./infrastructure/AiStages";
import { automationStats } from "./infrastructure/Automations";
import { clientReferrals } from "./infrastructure/Referrals";
import { designAiStats } from "./infrastructure/DesignAi";
export type { DesignAiStats, TokenPrices } from "./infrastructure/DesignAi";
export type { ClientReferralsData, InvitedFriend } from "./infrastructure/Referrals";

/**
 * Отчёты CRM — сторона чтения (CQRS): сводные выборки по нескольким контекстам для страниц
 * (дашборд, аналитика, поиск, «Мой день»). Только чтение, без бизнес-правил: команды идут
 * через модули контекстов.
 */
export type { Viewer } from "./infrastructure/MyDay";
export type { OrderFilters } from "./infrastructure/Orders";
export type { CrmCounters } from "./infrastructure/Counters";
export type { LiveState } from "./infrastructure/Live";
export { STALLED_DAYS, type ClientSort } from "./infrastructure/Clients";
export { ATTENTION_DEADLINE_DAYS, type AttentionKind, type AttentionRow } from "./infrastructure/Attention";
export { DIGEST_DEADLINE_DAYS, type MorningDigest } from "./infrastructure/Digest";
export { MANAGER_LISTS, MANAGER_LIST_KEYS, managerListKey, type ManagerListKey } from "./ui/managerLists";
export { CLIENT_OCCASIONS, clientFiltersFrom, clientFiltersQuery, type ClientFilters } from "./ui/clientFilters";
export { RULE_STATS_DAYS, type RuleSalesStats } from "./infrastructure/Automations";

export class ReportingModule {
  readonly salesAnalytics = salesAnalytics;
  /** Прогноз денег по этапам воронки (сумма открытых сделок без оплаты × доля купивших за FORECAST_WINDOW_DAYS дней). */
  readonly pipelineForecast = pipelineForecast;
  readonly forecastWindowDays = FORECAST_WINDOW_DAYS;
  readonly dashboard = dashboard;
  /** «Требуют внимания» на главной: бот передал — не ответили, счёт истекает, дата близко — денег нет. */
  readonly attention = attentionDeals;
  readonly managerListCounts = managerListCounts;
  /** Цифры утренней сводки сотрудникам. */
  readonly morningDigest = morningDigest;
  /** Клиенты для адресной книги телефона магазина (vCard). */
  readonly vcardClients = vcardClients;
  readonly paymentsExport = paymentsExport;
  readonly myDay = myDay;
  readonly search = search;
  readonly dealById = dealById;
  readonly dealCard = dealCard;
  /** «Нить» сделки: история смен ответственного; ключ роли — для кнопки «Передать в сервис». */
  readonly dealAssigneeHistory = dealAssigneeHistory;
  readonly staffRoleKey = staffRoleKey;
  readonly clientBrief = clientBrief;
  readonly clientById = clientById;
  readonly clientCard = clientCard;
  readonly clientReferrals = clientReferrals;
  readonly inbox = inbox;
  readonly conversationContext = conversationContext;
  readonly taskList = taskList;
  readonly taskById = taskById;
  readonly callJournal = callJournal;
  readonly orderList = orderList;
  readonly orderExport = orderExport;
  readonly productionBoard = productionBoard;
  readonly orderOwnership = orderOwnership;
  readonly orderStatusOf = orderStatusOf;
  readonly bookOwnership = bookOwnership;
  readonly orderCrm = orderCrm;
  readonly orderNotice = orderNotice;
  readonly dealList = dealList;
  readonly dealTotals = dealTotals;
  readonly dealTagCounts = dealTagCounts;
  readonly savedViews = savedViews;
  readonly stageCounts = stageCounts;
  readonly duplicateGroups = duplicateGroups;
  readonly bookList = bookList;
  readonly counters = crmCounters;
  readonly live = getLive;
  readonly clients = queryClients;
  readonly segmentCounts = segmentCounts;
  /** «Финансы»: деньги за период, ожидаемые доплаты, переплаты и ручные подтверждения без проверки. */
  readonly finance = financeReport;
  /** Случаи «Нужно вернуть или зачесть» без денег периода — действиям очереди «Финансов». */
  readonly financeIssues = financeIssueData;
  /** «Расходы»: записи расходов и реклама по каналам одной ведомостью за дни периода. */
  readonly expenses = expenseRows;
  /** «Прибыль»: деньги и расходы периода и прошлого, счётчики заявок, покупателей и заказов. */
  readonly profit = profitReport;
  /** «Статистика лидов»: заявки периода, первые оплаты по дате денег, счета и расход на рекламу по дням. */
  readonly leadStats = leadStats;
  /** «Реестр продаж»: покупатели с первой оплатой в периоде. */
  readonly salesRegister = salesRegister;
  /** «Порядок в воронке»: заявки без оплаты с датами последних сообщений и сделки с оплатой не на своём этапе. */
  readonly stageOrderCandidates = stageOrderCandidates;
  readonly stageOrderPaid = stageOrderPaid;
  /** «ИИ ведёт этапы»: сделки с новой затихшей перепиской для разбора моделью. */
  readonly aiStageCandidates = aiStageCandidates;
  /** «Автоматизации»: повторные продажи правила — создано, выиграно, оплачено за 90 дней. */
  readonly automationStats = automationStats;
  /** Статистика ИИ-дизайнера для админки: просьбы, режимы, модели, стоимость, лимиты и покупки пакетов. */
  readonly designAi = designAiStats;
}
