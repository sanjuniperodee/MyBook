/**
 * Корректура всей книги одной кнопкой (CRM → сделка → «Книги» → «Проверить текст», отдел сервиса перед печатью):
 * все ответы книги проверяются теми же правилами и словарём, что и в редакторе, найденное сотрудник исправляет пачкой,
 * а оставшееся уходит клиенту списком вместе с PDF макета — текст пишет автор, и решение о нём остаётся за автором.
 *
 * Здесь — чистая логика без БД и сети: замечания по разделам и правки пачкой. Текст сообщения клиенту — в модуле
 * authoring (domain/proofMessage.ts): клиентский код живёт без русских строк.
 */
import type { Locale } from "@/i18n/config";
import { checkRules } from "./rules";
import { spellCandidates, spellIssues } from "./spelling";
import { withoutOverlaps, type IssueKind } from "./types";

/** Раздел книги для проверки: ответ и подпись раздела (глава, заголовок). */
export interface ProofSection {
  id: string;
  chapter: string;
  heading: string;
  answer: string;
}

/** Место в книге, похожее на ошибку. */
export interface ProofItem {
  /** Ключ места: раздел и начало. */
  id: string;
  questionId: string;
  chapter: string;
  heading: string;
  start: number;
  end: number;
  /** Что стоит в тексте. */
  found: string;
  /** Основная замена; null — словарь не знает слова и вариантов не дал (только спросить у клиента). */
  replacement: string | null;
  options: string[];
  kind: IssueKind;
  rule: string;
  /** Текст вокруг — чтобы было видно, о каком месте речь. */
  before: string;
  after: string;
}

/** Правка из CRM: заменить found на replacement в разделе questionId (если текст с тех пор не поменялся). */
export interface ProofFix {
  questionId: string;
  start: number;
  end: number;
  found: string;
  replacement: string;
}

/** Больше мест не показываем: книга с сотнями замечаний — это не опечатки, а другой язык или стиль автора. */
export const PROOF_ITEMS_MAX = 400;
const CONTEXT = 32;

/** Правила, которые в корректуре всей книги только шумят: стиль и эмодзи — выбор автора, не ошибка. */
const SKIP_KINDS: ReadonlySet<IssueKind> = new Set(["style"]);
const SKIP_RULES: ReadonlySet<string> = new Set(["emoji"]);

/** Все слова книги, которые стоит отдать словарю (уникальные). Словарь — только русский. */
export function bookSpellWords(sections: readonly ProofSection[], language: Locale): string[] {
  if (language !== "ru") return [];
  const set = new Set<string>();
  for (const s of sections) for (const c of spellCandidates(s.answer)) set.add(c.word);
  return [...set];
}

function context(text: string, start: number, end: number) {
  const flat = (s: string) => s.replace(/\s+/g, " ");
  const from = Math.max(0, start - CONTEXT);
  const to = Math.min(text.length, end + CONTEXT);
  // Обрезанное с краю слово не показываем целиком — только до границы слова.
  let before = flat(text.slice(from, start));
  let after = flat(text.slice(end, to));
  if (from > 0) before = "…" + before.replace(/^\S*\s/, "");
  if (to < text.length) after = after.replace(/\s\S*$/, "") + "…";
  return { before, after };
}

/**
 * Замечания по всей книге: правила оформления и словарь (misspelled — ответ словаря: слово → варианты). Наложения
 * убираются как в редакторе; места идут по порядку книги.
 */
export function proofreadBook(sections: readonly ProofSection[], language: Locale, misspelled: Readonly<Record<string, string[]>>): ProofItem[] {
  const known = new Map<string, string[] | null>(Object.entries(misspelled));
  const out: ProofItem[] = [];
  for (const s of sections) {
    const text = s.answer;
    if (!text.trim()) continue;
    const spell = language === "ru" ? spellIssues(spellCandidates(text), known) : [];
    const rules = checkRules(text, language).filter((i) => !SKIP_KINDS.has(i.kind) && !SKIP_RULES.has(i.rule));
    for (const i of withoutOverlaps([...spell, ...rules])) {
      const found = text.slice(i.start, i.end);
      const options = i.replacements.filter((r) => r !== found);
      if (i.source === "rules" && !options.length) continue;
      out.push({
        id: `${s.id}:${i.start}`,
        questionId: s.id,
        chapter: s.chapter,
        heading: s.heading,
        start: i.start,
        end: i.end,
        found,
        replacement: options[0] ?? null,
        options,
        kind: i.kind,
        rule: i.rule,
        ...context(text, i.start, i.end),
      });
      if (out.length >= PROOF_ITEMS_MAX) return out;
    }
  }
  return out;
}

/**
 * Применяет правки к тексту одного раздела: с конца, чтобы не сбить позиции. Место, где текст уже не тот (клиент успел
 * поправить), или правка, наложившаяся на другую, — пропускается.
 */
export function applyProofFixes(text: string, fixes: readonly Pick<ProofFix, "start" | "end" | "found" | "replacement">[]): { text: string; applied: number; skipped: number } {
  let out = text;
  let applied = 0;
  let skipped = 0;
  let limit = Infinity;
  for (const f of [...fixes].sort((a, b) => b.start - a.start || b.end - a.end)) {
    if (f.start < 0 || f.end > limit || f.start > f.end || out.slice(f.start, f.end) !== f.found) {
      skipped++;
      continue;
    }
    out = out.slice(0, f.start) + f.replacement + out.slice(f.end);
    limit = f.start;
    applied++;
  }
  return { text: out, applied, skipped };
}
