import { quoteIn } from "@/shared/domain/aiStages";
import type { AiMessage } from "./prompts";

/** Цена книги в переписке — в этих пределах, ₸: меньше — предоплата или доставка, больше — опечатка. */
export const QUOTED_PRICE_RANGE = { min: 5_000, max: 1_000_000 } as const;

/**
 * Ожидаемая сумма сделки (crm.aiPrice): какую полную цену книги магазин назвал клиенту. Не предоплата, не рассрочка
 * в месяц, не доставка и не старая цена «вместо». Ответ — номер сообщения и дословная цитата: сервер проверяет, что
 * цитата есть в этом сообщении и в ней есть это число.
 */
export function quotedPricePrompt(): string {
  return [
    "Ты разбираешь переписку магазина персональных книг-подарков с клиентом. Отвечай только JSON по схеме.",
    "Найди последнюю полную цену книги, которую магазин (сообщения «Менеджер:») назвал этому клиенту.",
    "Это цена всей покупки — то, что клиент заплатит в итоге. Не бери: предоплату или часть («10 000 сейчас, остаток перед печатью»),",
    "платёж рассрочки в месяц, стоимость доставки или упаковки, старую или зачёркнутую цену («34 000 вместо 45 000» — цена 34 000).",
    "Несколько книг или тираж — общая сумма, если её назвали. Клиент сам назвал бюджет, а магазин цену не называл — price 0.",
    "price — число в тенге без пробелов (34 000 ₸ → 34000; «34к» → 34000). Цены нет — 0.",
    "message — номер сообщения в квадратных скобках, где названа эта цена; quote — дословный кусок этого сообщения с ценой, до 80 знаков. Цены нет — 0 и пустая строка.",
  ].join("\n");
}

export const quotedPriceSchema = {
  type: "object",
  properties: {
    price: { type: "integer" },
    message: { type: "integer" },
    quote: { type: "string" },
  },
  required: ["price", "message", "quote"],
  additionalProperties: false,
} as const;

/** Число в тексте: «34 000», «34000», «34.000», «34к», «34 тыс». */
export function priceInText(price: number, text: string): boolean {
  const t = text.toLowerCase().replace(/[  ]/g, " ");
  const digits = t.replace(/(\d)[ .,](?=\d{3}\b)/g, "$1");
  if (new RegExp(`(^|\\D)${price}(\\D|$)`).test(digits)) return true;
  if (price % 1000 !== 0) return false;
  return new RegExp(`(^|\\D)${price / 1000}\\s*(к|k|тыс)`).test(t);
}

/**
 * Ответ модели → цена: в пределах, цитата дословно из названного сообщения, это наше сообщение и в цитате есть число.
 * Иначе null — сумма не ставится.
 */
export function normalizeQuotedPrice(raw: unknown, messages: AiMessage[]): { price: number; quote: string; message: AiMessage } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const price = typeof r.price === "number" ? Math.round(r.price) : 0;
  if (price < QUOTED_PRICE_RANGE.min || price > QUOTED_PRICE_RANGE.max) return null;
  const n = typeof r.message === "number" ? r.message : 0;
  const message = messages[n - 1];
  const quote = typeof r.quote === "string" ? r.quote.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  if (!message || message.direction !== "out" || !quoteIn(quote, message.text) || !priceInText(price, quote)) return null;
  return { price, quote, message };
}
