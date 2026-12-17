/**
 * Входящие события Sauda: тело доставки `{ id, type, schemaVersion, entityVersion, occurredAt, actor, data }` (API-004),
 * отсев эха и правило конфликтов. Чистые функции.
 */

export interface SaudaActor {
  kind: string;
  id?: string;
}

export interface SaudaWebhook {
  id: string;
  type: string;
  occurredAt: Date;
  entityVersion: number | null;
  actor: SaudaActor;
  data: Record<string, unknown>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Разобрать тело; не наш формат — null (ответ 400). */
export function parseWebhook(raw: string): SaudaWebhook | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(v) || typeof v.id !== "string" || typeof v.type !== "string" || !isRecord(v.data)) return null;
  const at = new Date(typeof v.occurredAt === "string" ? v.occurredAt : NaN);
  if (Number.isNaN(at.getTime())) return null;
  const actor = isRecord(v.actor) && typeof v.actor.kind === "string" ? { kind: v.actor.kind, ...(typeof v.actor.id === "string" ? { id: v.actor.id } : {}) } : { kind: "unknown" };
  return { id: v.id, type: v.type, occurredAt: at, entityVersion: typeof v.entityVersion === "number" ? v.entityVersion : null, actor, data: v.data };
}

/** Событие вызвано самим мостом (ключ API моста): на свои правки встречной правкой не отвечаем. */
export const isEcho = (w: Pick<SaudaWebhook, "actor">, bridgeKeyId: string | null | undefined) => w.actor.kind === "api_key" && !!bridgeKeyId && w.actor.id === bridgeKeyId;

/**
 * Конфликт правок этапа, суммы и ответственного: побеждает более поздняя. Правка Sauda (occurredAt) применяется,
 * только если запись MyBooks не менялась после неё; равное время — применяем (повтор того же состояния безопасен).
 */
export function saudaWins(saudaAt: Date, mybooksUpdatedAt: Date | null): boolean {
  return !mybooksUpdatedAt || saudaAt.getTime() >= mybooksUpdatedAt.getTime();
}

/** Устаревшая доставка: версия записи в событии не новее той, что мост уже видел. */
export const isStaleVersion = (eventVersion: number | null, seenVersion: number | null | undefined) => eventVersion !== null && seenVersion !== null && seenVersion !== undefined && eventVersion <= seenVersion;

/** Поле из data события строкой (id записей, коды). */
export const dataString = (w: SaudaWebhook, key: string): string | null => (typeof w.data[key] === "string" && w.data[key] ? (w.data[key] as string) : null);
export const dataNumber = (w: SaudaWebhook, key: string): number | null => (typeof w.data[key] === "number" ? (w.data[key] as number) : null);
