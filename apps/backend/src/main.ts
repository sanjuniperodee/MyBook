/**
 * Процесс mybook-backend (ADR 0014): весь бэкенд MyBooks на NestJS + Fastify — API v1 и маршруты сайта (с 27.11 вместо
 * mybook-api; nginx: /api/v1/ и /api/ → 3046). Применяет миграции БД до приёма запросов (SKIP_AUTO_MIGRATE=1 — без них);
 * фоновых проходов здесь нет (они в mybook-worker), кроме двух: оповещения о сбое фона («Фон и очереди») — его не может
 * вести сам воркер, — и синхронизации каталога из настроек (цены в этом процессе).
 */
import "reflect-metadata";
import { ConsoleLogger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { AppModule } from "./app.module";
import { configureApp, createAdapter } from "./bootstrap";
import { APP_CONFIG, type AppConfig } from "./core/config/app-config";
import { becomeApiProcess, startApiCatalogSync } from "./legacy/api-process";

// Любой сбой запуска — выход с кодом 1, чтобы PM2 перезапустил процесс. Без этого 08.12 база на миг отказала в
// соединении, миграции упали, а процесс остался «online» без порта: API отдавал 502, пока его не перезапустили.
// После запуска обработчик снимается — в работе отклонённый промис процесс не роняет.
const failStartup = (error: unknown) => {
  console.error("[backend] запуск не удался:", error);
  process.exit(1);
};
process.on("unhandledRejection", failStartup);

becomeApiProcess();
if (process.env.SKIP_AUTO_MIGRATE !== "1") {
  const { runMigrations } = await import("@/shared/infrastructure/db/migrate");
  // База могла ещё подниматься (перезапуск Postgres) — несколько попыток с паузой, потом выход.
  for (let attempt = 1; ; attempt++) {
    try {
      await runMigrations();
      break;
    } catch (error) {
      if (attempt >= 10) throw error;
      console.error(`[backend] миграции: попытка ${attempt} не удалась (${(error as Error).message}), повтор через 3 с`);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  console.log("[backend] database migrations applied");
}

// Цены, тарифы, флаги сайта и реквизиты из настроек CRM («Цены и тарифы»): сразу до приёма запросов и затем раз в 10 с.
// Без этого процесс живёт на заводских ценах из src/config/site.ts (счёт в CRM показывал 30 000 ₸ вместо 39 000 ₸).
await startApiCatalogSync();

// Журнал PM2 — без цветовых кодов; в терминале разработчика — с ними.
const logger = new ConsoleLogger({ colors: !!process.stdout.isTTY, logLevels: ["error", "warn", "log"] });
const app = await configureApp(await NestFactory.create<NestFastifyApplication>(AppModule, createAdapter(), { logger }));
const config = app.get<AppConfig>(APP_CONFIG);
await app.listen(config.port, config.host);
console.log(`[backend] на ${config.host}:${config.port} (pid ${process.pid})`);
process.off("unhandledRejection", failStartup);
const { startOpsAlerts } = await import("./legacy/ops-alerts");
startOpsAlerts();
