/**
 * Порядок карточек сделок (как сортировка доски в amoCRM): по последнему сообщению — по умолчанию на доске, новые сверху —
 * по умолчанию в списке. Ключ — в адресе (?sort=), сохраняется в виде вместе с фильтрами.
 */
export const DEAL_SORTS = {
  msg: "По последнему сообщению",
  wait: "Дольше ждут ответа",
  event: "По дате события",
  amount: "По сумме",
  stage: "Дольше на этапе",
  created: "Новые сверху",
} as const;
export type DealSort = keyof typeof DEAL_SORTS;
export const DEAL_SORT_KEYS = Object.keys(DEAL_SORTS) as DealSort[];

/** Порядок из адреса; неизвестный или пустой — по умолчанию для вида. */
export function dealSort(v: string | undefined, view: "board" | "list"): DealSort {
  return v && v in DEAL_SORTS ? (v as DealSort) : view === "board" ? "msg" : "created";
}
