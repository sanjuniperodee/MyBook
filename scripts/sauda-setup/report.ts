/** Отчёт настройки: по разделам — что создано, что уже было, конфликты и ошибки; что сделать руками; замены правил MyBooks. */
import type { Replacement } from "./replacements";

type Line = { section: string; action: string; what: string; detail?: string };

const SECTIONS = ["Свои поля", "Воронки", "Этапы", "Причины отказа", "Теги", "Статусы заказов", "Товары-тарифы", "Шаблоны", "Сценарии (черновики)", "Вебхук"];

/** Общие возможности Sauda, которых не хватило для MyBooks (запросы, а не правки под клиента). */
export const SAUDA_REQUESTS = [
  "Шаг «вызвать вебхук» (call_webhook) в обычном черновике сценария: сейчас редактор держит его в зарезервированных узлах (automation/editor/meta.ts), и PATCH графа отвечает 400.",
  "Создание пустого сценария через API (маршрут automation.createAutomation описан в контракте, но не подключён: сейчас черновик — только из шаблона Sauda).",
  "Переменные ответа вебхука {ответ.*} в следующих шагах, кроме call_webhook: set_field, send_message, send_template (сейчас — только следующий вызов вебхука).",
  "Свои поля сделки как переменные шаблонов сообщений ({сделка.custom.ключ}), как уже есть {заказ.custom.ключ} у заказа.",
  "Родной трек заказа переменной шаблона ({заказ.трек}) — сейчас трек в шаблон попадает только через своё поле.",
  "move_stage в этап другой воронки (перевод сделки между воронками сценарием).",
  "Переменная {сделка.id} в теле call_webhook (сейчас — {объект.id}, только когда объект запуска — сделка).",
  "Пакетный импорт: дописывать варианты списка у уже существующего своего поля (сейчас такое поле берётся как есть, и новые значения не проходят проверку).",
];

export class SetupReport {
  private readonly lines: Line[] = [];
  private readonly notes: { section: string; text: string }[] = [];
  constructor(private readonly dryRun: boolean) {}

  add(section: string, action: string, what: string, detail?: string) {
    this.lines.push({ section, action, what, ...(detail ? { detail } : {}) });
  }
  note(section: string, text: string) {
    if (!this.notes.some((n) => n.section === section && n.text === text)) this.notes.push({ section, text });
  }

  /** Счётчики по разделу и действию: «создано 12, уже есть 3». */
  counts() {
    const out: Record<string, Record<string, number>> = {};
    for (const l of this.lines) {
      const key = l.action.startsWith("дописаны") ? "дописаны варианты" : l.action.startsWith("обновлено") ? "обновлено" : l.action.startsWith("будет") ? "будет создано/изменено" : l.action;
      (out[l.section] ??= {})[key] = ((out[l.section] ??= {})[key] ?? 0) + 1;
    }
    return out;
  }

  render(extra: { manual: string[]; replacements: Replacement[]; builtIn: { what: string; sauda: string }[]; writes: number }) {
    const counts = this.counts();
    const bad = this.lines.filter((l) => l.action === "конфликт" || l.action === "ошибка");
    const md: string[] = [`# Настройка организации MyBooks в Sauda${this.dryRun ? " — пробный запуск (ничего не записано)" : ""}`, ""];
    md.push(`Записей в Sauda: ${extra.writes}. Конфликтов и ошибок: ${bad.length}.`, "");
    md.push("| Раздел | Итог |", "|---|---|");
    for (const s of SECTIONS) if (counts[s]) md.push(`| ${s} | ${Object.entries(counts[s]).map(([k, v]) => `${k} — ${v}`).join(", ")} |`);
    md.push("");
    if (bad.length) {
      md.push("## Конфликты и ошибки", "");
      for (const l of bad) md.push(`- **${l.section}**: ${l.what} — ${l.action}${l.detail ? `: ${l.detail}` : ""}`);
      md.push("");
    }
    md.push("## Что сделать руками", "");
    for (const m of extra.manual) md.push(`- ${m}`);
    md.push("");
    if (this.notes.length) {
      md.push("## Замечания", "");
      for (const s of SECTIONS) for (const n of this.notes.filter((x) => x.section === s)) md.push(`- **${s}**: ${n.text}`);
      md.push("");
    }
    md.push("## Правила MyBooks, которые скрипт не переносит", "", "| Правило MyBooks | Вкл | Чем заменить в Sauda | Заметка |", "|---|---|---|---|");
    for (const r of extra.replacements) md.push(`| ${r.rule} | ${r.active ? "да" : "нет"} | ${r.sauda} | ${r.note} |`);
    md.push("", "Встроенное поведение MyBooks:", "");
    for (const b of extra.builtIn) md.push(`- ${b.what} — ${b.sauda}`);
    md.push("", "## Запросы общих возможностей Sauda", "");
    for (const r of SAUDA_REQUESTS) md.push(`- ${r}`);
    md.push("", "## Подробно", "");
    for (const s of SECTIONS) {
      const ls = this.lines.filter((l) => l.section === s);
      if (!ls.length) continue;
      md.push(`### ${s}`, "");
      for (const l of ls) md.push(`- ${l.action}: ${l.what}${l.detail ? ` — ${l.detail}` : ""}`);
      md.push("");
    }
    const summary = SECTIONS.filter((s) => counts[s])
      .map((s) => `${s}: ${Object.entries(counts[s]).map(([k, v]) => `${k} ${v}`).join(", ")}`)
      .join("\n");
    return {
      markdown: md.join("\n") + "\n",
      json: { dryRun: this.dryRun, writes: extra.writes, counts, lines: this.lines, notes: this.notes, manual: extra.manual, replacements: extra.replacements, saudaRequests: SAUDA_REQUESTS },
      summary: `${this.dryRun ? "ПРОБНЫЙ ЗАПУСК — ничего не записано\n" : ""}${summary}\nЗаписей в Sauda: ${extra.writes}; конфликтов и ошибок: ${bad.length}`,
    };
  }
}
