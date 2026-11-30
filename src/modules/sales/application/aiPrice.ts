import { AI_PRICE } from "@/shared/domain/aiCrm";
import { aiNoteText } from "@/shared/domain/aiProposals";
import { formatPrice } from "@/config/site";

export interface AiPriceDeps {
  enabled(): Promise<boolean>;
  configured(): Promise<boolean>;
  checkedToday(): Promise<number>;
  candidates(limit: number): Promise<string[]>;
  markChecked(dealId: string): Promise<void>;
  /** Последняя полная цена, названная клиенту, с цитатой; null — не нашлась или не прошла проверку. */
  find(dealId: string): Promise<{ price: number; quote: string } | null>;
  /** Записать, пока бюджета нет; true — сумма изменилась. */
  set(dealId: string, amount: number): Promise<boolean>;
  note(dealId: string, text: string): Promise<void>;
  logError(err: unknown): void;
}

/**
 * Ожидаемая сумма сделки (crm.aiPrice, по умолчанию включено): у сделок «в работе» без бюджета — полная цена книги,
 * которую назвали клиенту, с дословной цитатой (сервер проверяет её в сообщении и число в ней). Раз в 15 минут до
 * AI_PRICE.batch сделок с новой затихшей перепиской, не больше perDay в сутки. Отметка проверки ставится до запроса:
 * ошибка модели не зацикливает сделку. Изменилась сумма — строка в ленте с пометкой «ИИ».
 */
export async function aiPricePass(d: AiPriceDeps): Promise<number> {
  if (!(await d.enabled()) || !(await d.configured())) return 0;
  const left = AI_PRICE.perDay - (await d.checkedToday());
  if (left <= 0) return 0;
  let set = 0;
  for (const id of await d.candidates(Math.min(AI_PRICE.batch, left))) {
    await d.markChecked(id);
    try {
      const found = await d.find(id);
      if (!found) continue;
      if (await d.set(id, found.price)) {
        set++;
        await d.note(id, aiNoteText(`ожидаемая сумма ≈ ${formatPrice(found.price)}`, "цена, которую назвали клиенту", found.quote));
      }
    } catch (err) {
      d.logError(err);
    }
  }
  return set;
}
