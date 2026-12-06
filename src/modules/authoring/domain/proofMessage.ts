import type { ProofItem } from "@/lib/proofread/book";

/** Сообщение WhatsApp ограничено ~4000 знаками: список режем и пишем, сколько ещё. */
const MESSAGE_MAX = 3800;

/**
 * Сообщение клиенту: какие места похожи на ошибки, что книга печатается как в PDF и что за текст отвечает автор.
 * approveUrl — страница заказа, где клиент согласует макет (его согласие и есть подтверждение текста).
 */
export function proofClientMessage(input: { title: string; items: readonly Pick<ProofItem, "chapter" | "heading" | "found" | "replacement" | "before" | "after">[]; approveUrl: string | null }): string {
  const head = [
    `Здравствуйте! Перед печатью мы проверили текст книги «${input.title.trim() || "Без названия"}». Ниже места, которые похожи на опечатки или ошибки. Посмотрите, пожалуйста, — и сверьте всё в PDF-макете, который отправляем следом.`,
    "",
  ].join("\n");
  const tail = [
    "",
    "Книга будет напечатана точно так, как в PDF. Текст книги пишет автор, и без вашего согласия мы его не меняем — поэтому за ошибки в тексте после согласования отвечает автор.",
    "• Нужно исправить — напишите номера пунктов, исправим.",
    input.approveUrl ? `• Всё верно, оставляем как есть — согласуйте макет: ${input.approveUrl}` : "• Всё верно, оставляем как есть — напишите «Согласен(на)».",
  ].join("\n");
  const lines: string[] = [];
  let used = head.length + tail.length + 40;
  let shown = 0;
  for (const [n, i] of input.items.entries()) {
    const where = [i.chapter, i.heading].filter(Boolean).join(" · ");
    const fix = i.replacement !== null ? (i.replacement === "" ? " → убрать" : ` → ${i.replacement.trim() ? i.replacement : "пробел"}`) : " — проверьте написание";
    const line = `${n + 1}. ${where ? `${where}: ` : ""}«${i.before}*${i.found.trim() || "␣"}*${i.after}»${fix}`;
    if (used + line.length + 1 > MESSAGE_MAX) break;
    lines.push(line);
    used += line.length + 1;
    shown++;
  }
  const rest = input.items.length - shown;
  if (!input.items.length) lines.push("Ошибок, которые находит проверка, нет — но всё равно посмотрите макет целиком: имена, даты и подписи проверка не знает.");
  if (rest > 0) lines.push(`…и ещё ${rest} — список длинный, пришлём остальное по запросу.`);
  return `${head}${lines.join("\n")}\n${tail}`;
}
