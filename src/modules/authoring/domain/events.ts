import { domainEvent, type DomainEvent } from "@/shared/domain";

export interface BookRef {
  bookId: string;
  userId: string;
  /** Тема и вид книги (lib/content/kinds): CRM различает подарок, автобиографию и свою книгу. */
  theme: string;
  title: string;
  /** Автор книги (у автобиографии — рассказчик): название сделки «Автобиография: {автор}». */
  authorName: string;
  recipientName: string;
  occasion: string | null;
  occasionDate: string | null;
}

export type BookStarted = DomainEvent<"authoring.book_started", BookRef>;
/**
 * Прогресс книги сдвинулся: вопрос получил ответ или ответ стёрт, удалён раздел или глава с текстом, у своей книги
 * объём пересёк порог по словам (lib/content/kinds, progressOf). Подписчик пересчитывает вехи сам.
 */
export type BookProgressed = DomainEvent<"authoring.book_progressed", { bookId: string; userId: string }>;
export type LetterSubmitted = DomainEvent<"authoring.letter_submitted", { bookId: string; letterId: string; authorName: string; relation: string }>;

/**
 * Тарифы v2: книга упёрлась в лимит тарифа (фото — при загрузке сверх лимита; страницы — по оценке после правки).
 * Подписчик ставит задачу в CRM «написать клиенту и предложить повышение» — одну на книгу, тариф и лимит.
 */
export type PlanLimitReached = DomainEvent<"authoring.plan_limit_reached", { bookId: string; userId: string; plan: string; limit: "pages" | "photos"; used: number; max: number }>;

export type AuthoringEvent = BookStarted | BookProgressed | LetterSubmitted | PlanLimitReached;

export const AuthoringEvents = {
  bookStarted: (p: BookRef): BookStarted => domainEvent("authoring.book_started", p),
  bookProgressed: (p: BookProgressed["payload"]): BookProgressed => domainEvent("authoring.book_progressed", p),
  letterSubmitted: (p: LetterSubmitted["payload"]): LetterSubmitted => domainEvent("authoring.letter_submitted", p),
  planLimitReached: (p: PlanLimitReached["payload"]): PlanLimitReached => domainEvent("authoring.plan_limit_reached", p),
};
