/**
 * Сравнение «как должно быть» с тем, что уже есть в организации, — чистые функции. Правило: недостающее создаётся,
 * существующее не трогается (его мог поправить владелец), кроме двух случаев, где скрипт — хозяин записи:
 * варианты списков своих полей дополняются (без удаления), товары-тарифы (артикул mybooks-…) получают цену из MyBooks.
 * Расхождения, которые сломают импорт (другой тип поля, другой вид этапа), — «конфликт» в отчёте, без правок.
 */
import type { DesiredField, DesiredOrderStatus, DesiredPipeline, DesiredProduct, DesiredStage, FieldOption } from "./desired";

export type CurrentStage = { id: string; name: string; kind: string };
export type CurrentPipeline = { id: string; name: string; archivedAt?: string | null; stages: CurrentStage[] };
export type CurrentField = { id: string; version: number; entity: string; key: string; type: string; options?: FieldOption[] | null; archivedAt?: string | null };
export type CurrentOrderStatus = { id: string; code: string; name: string; kind: string; archivedAt?: string | null };
export type CurrentProduct = { id: string; version: number; sku: string | null; name: string; price: number; isActive: boolean };

const lower = (s: string) => s.trim().toLowerCase();

export type StagePlan = { desired: DesiredStage; id: string | null; action: "create" | "exists" | "conflict"; reason?: string };
export type PipelinePlan = { desired: DesiredPipeline; id: string | null; action: "create" | "exists" | "conflict"; reason?: string; stages: StagePlan[] };

/** Воронка — по названию без регистра (как ищет импорт), этап — по названию внутри воронки; вид этапа должен совпасть. */
export function planPipelines(desired: DesiredPipeline[], current: CurrentPipeline[]): PipelinePlan[] {
  const live = current.filter((p) => !p.archivedAt);
  return desired.map((d) => {
    const same = live.filter((p) => lower(p.name) === lower(d.name));
    if (same.length > 1) return { desired: d, id: null, action: "conflict", reason: "в Sauda несколько воронок с таким названием — импорт не поймёт, какую брать", stages: [] };
    const p = same[0];
    if (!p) {
      const kinds = new Set(d.stages.map((s) => s.kind));
      if (!kinds.has("won") || !kinds.has("lost")) return { desired: d, id: null, action: "conflict", reason: "Sauda требует у воронки этапы «успех» и «отказ»", stages: [] };
      return { desired: d, id: null, action: "create", stages: d.stages.map((s) => ({ desired: s, id: null, action: "create" as const })) };
    }
    const stages: StagePlan[] = d.stages.map((s) => {
      const hits = p.stages.filter((c) => lower(c.name) === lower(s.name));
      if (hits.length > 1) return { desired: s, id: null, action: "conflict", reason: "несколько этапов с таким названием" };
      const c = hits[0];
      if (!c) return { desired: s, id: null, action: "create" };
      if (c.kind !== s.kind) return { desired: s, id: c.id, action: "conflict", reason: `в Sauda этап вида ${c.kind}, в MyBooks — ${s.kind}: импорт отклонит его строку` };
      return { desired: s, id: c.id, action: "exists" };
    });
    return { desired: d, id: p.id, action: "exists", stages };
  });
}

export type FieldPlan = { desired: DesiredField; id: string | null; action: "create" | "exists" | "add_options" | "conflict"; addOptions?: FieldOption[]; current?: CurrentField; reason?: string };

/** Поле — по сущности и ключу. Тип обязан совпасть (иначе импорт: conflict); недостающие варианты списка дописываются. */
export function planFields(desired: DesiredField[], current: CurrentField[]): FieldPlan[] {
  return desired.map((d) => {
    const c = current.find((f) => f.entity === d.entity && f.key === d.key);
    if (!c) return { desired: d, id: null, action: "create" };
    if (c.archivedAt) return { desired: d, id: c.id, action: "conflict", current: c, reason: "поле с этим ключом в архиве — ключ занят, а импорт его не видит" };
    if (c.type !== d.type) return { desired: d, id: c.id, action: "conflict", current: c, reason: `в Sauda тип ${c.type}, нужен ${d.type}` };
    const have = new Set((c.options ?? []).map((o) => o.value));
    const add = (d.options ?? []).filter((o) => !have.has(o.value));
    if (add.length) return { desired: d, id: c.id, action: "add_options", addOptions: add, current: c };
    return { desired: d, id: c.id, action: "exists", current: c };
  });
}

export type StatusPlan = { desired: DesiredOrderStatus; id: string | null; action: "create" | "exists" | "conflict"; reason?: string };

export function planOrderStatuses(desired: DesiredOrderStatus[], current: CurrentOrderStatus[]): StatusPlan[] {
  return desired.map((d) => {
    const c = current.find((s) => s.code === d.code);
    if (!c) return { desired: d, id: null, action: "create" };
    if (c.archivedAt) return { desired: d, id: c.id, action: "conflict", reason: "статус с этим кодом в архиве — верните его в настройках заказов" };
    if (c.kind !== d.kind) return { desired: d, id: c.id, action: "conflict", reason: `в Sauda вид ${c.kind}, ожидался ${d.kind}` };
    return { desired: d, id: c.id, action: "exists" };
  });
}

export type ProductPlan = { desired: DesiredProduct; id: string | null; action: "create" | "exists" | "update"; patch?: Partial<Pick<DesiredProduct, "name" | "price" | "isActive">>; current?: CurrentProduct };

/** Товар-тариф — по артикулу; цена, название и видимость берутся из MyBooks (источник цен — «Цены и тарифы»). */
export function planProducts(desired: DesiredProduct[], current: CurrentProduct[]): ProductPlan[] {
  return desired.map((d) => {
    const c = current.find((p) => p.sku === d.sku);
    if (!c) return { desired: d, id: null, action: "create" };
    const patch: ProductPlan["patch"] = {};
    if (c.price !== d.price) patch.price = d.price;
    if (c.name !== d.name) patch.name = d.name;
    if (c.isActive !== d.isActive) patch.isActive = d.isActive;
    return Object.keys(patch).length ? { desired: d, id: c.id, action: "update", patch, current: c } : { desired: d, id: c.id, action: "exists", current: c };
  });
}

/** Шаблоны и сценарии — по названию без регистра: есть — не трогаем. */
export function byName<T extends { name?: string; title?: string; id: string }>(items: T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const i of items) {
    const n = lower(i.name ?? i.title ?? "");
    if (n && !out.has(n)) out.set(n, i);
  }
  return out;
}

/** Варианты списка после дописывания: существующие (с их подписями) + недостающие. */
export const mergedOptions = (current: FieldOption[] | null | undefined, add: FieldOption[]): FieldOption[] => [...(current ?? []), ...add];
