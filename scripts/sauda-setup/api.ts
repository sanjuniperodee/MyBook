/**
 * Клиент API Sauda для настройки организации: сессия владельца (куки `sauda_session`) и организация (`X-Org`) — из
 * переменных окружения, пароли не читаются и не хранятся. Настройки организации ключу API закрыты, поэтому — сессия.
 * В пробном режиме (`dryRun`) любая запись бросает исключение до сети: скрипт только читает и показывает план.
 */

import { createHash } from "node:crypto";

export class SaudaError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly method: string,
    readonly path: string,
    readonly details: unknown,
  ) {
    super(`${method} ${path} → ${status} ${code}`);
    this.name = "SaudaError";
  }
}

export type SaudaConfig = {
  /** Адрес API с префиксом версии, например https://api.example.kz/api/v1. */
  baseUrl: string;
  /** Значение куки `sauda_session` владельца (или админа с settings.manage). */
  session: string;
  /** id организации (заголовок X-Org). */
  orgId: string;
  /** Адрес кабинета Sauda — заголовок Origin для изменяющих запросов (проверка источника запроса). */
  origin?: string;
  dryRun?: boolean;
  fetch?: typeof fetch;
};

type Versioned = { id: string; version: number };

export class SaudaApi {
  readonly writes: string[] = [];
  constructor(private readonly cfg: SaudaConfig) {}

  get dryRun() {
    return !!this.cfg.dryRun;
  }

  private async call<T>(method: string, path: string, body?: unknown, version?: number, salt?: string): Promise<T> {
    if (method !== "GET") {
      if (this.cfg.dryRun) throw new Error(`пробный режим: запись ${method} ${path} не выполняется`);
      this.writes.push(`${method} ${path}`);
    }
    const headers: Record<string, string> = {
      accept: "application/json",
      cookie: `sauda_session=${this.cfg.session}`,
      "x-org": this.cfg.orgId,
    };
    if (this.cfg.origin) headers.origin = this.cfg.origin;
    // Ключ повтора — из самого запроса: повтор после сбоя (тот же запрос) Sauda вернёт первым ответом, а не создаст второй раз.
    if (method === "POST") headers["idempotency-key"] = idempotencyKey(this.cfg.orgId, path, body, salt);
    if (body !== undefined) headers["content-type"] = "application/json";
    if (version !== undefined) headers["if-match"] = String(version);
    const res = await (this.cfg.fetch ?? fetch)(this.cfg.baseUrl.replace(/\/$/, "") + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      const err = (json.error ?? {}) as { code?: string; details?: unknown };
      throw new SaudaError(res.status, err.code ?? `http_${res.status}`, method, path, err.details);
    }
    return json as T;
  }

  get<T>(path: string) {
    return this.call<T>("GET", path);
  }
  /** `salt` различает одинаковые запросы с разным смыслом (черновики разных сценариев из одного шаблона Sauda). */
  post<T>(path: string, body?: unknown, salt?: string) {
    return this.call<T>("POST", path, body ?? {}, undefined, salt);
  }
  patch<T>(path: string, body: unknown, version?: number) {
    return this.call<T>("PATCH", path, body, version);
  }

  /** Весь список: страницы по `nextCursor` (предел — 50 страниц, настройки организации столько не набирают). */
  async list<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 50; page++) {
      const sep = path.includes("?") ? "&" : "?";
      const res: { items: T[]; nextCursor?: string | null } = await this.get(`${path}${sep}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      out.push(...res.items);
      cursor = res.nextCursor ?? null;
      if (!cursor) break;
    }
    return out;
  }
}

export type { Versioned };

export function idempotencyKey(orgId: string, path: string, body: unknown, salt = ""): string {
  return "mybooks-setup-" + createHash("sha256").update(JSON.stringify([orgId, path, body ?? null, salt])).digest("hex").slice(0, 40);
}

/** Настройки клиента из окружения: SAUDA_API_URL, SAUDA_SESSION, SAUDA_ORG_ID, SAUDA_ORIGIN (необязательно). */
export function configFromEnv(env: NodeJS.ProcessEnv, dryRun: boolean): SaudaConfig {
  const need = (k: string) => {
    const v = env[k]?.trim();
    if (!v) throw new Error(`не задана переменная ${k} (см. scripts/sauda-setup/README.md)`);
    return v;
  };
  const baseUrl = need("SAUDA_API_URL");
  if (!/^https:\/\//.test(baseUrl) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(baseUrl)) {
    throw new Error("SAUDA_API_URL: только https (или http://127.0.0.1 для локального стенда)");
  }
  return { baseUrl, session: need("SAUDA_SESSION"), orgId: need("SAUDA_ORG_ID"), origin: env.SAUDA_ORIGIN?.trim() || undefined, dryRun };
}
