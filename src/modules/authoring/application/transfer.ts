import type { UnitOfWork } from "@/shared/application";
import type { BookRepository, EntitlementRepository } from "../domain";
import type { OrdersLookup } from "./ports";

export type TransferResult = { ok: true; fromUserId: string } | { ok: false; message: string };

/**
 * Передать черновик книги другому клиенту (CRM): книгу завёл сотрудник у себя или клиент вошёл другим номером. Меняется
 * только владелец — ответы, фото, обложка, письма близких остаются (файлы лежат по id книги). Только черновик без заказов
 * и без права на книгу: право и тариф принадлежат прежнему владельцу, их сотрудник выдаёт новому отдельно. Кому можно
 * передавать (клиент сайта, виден сотруднику) — проверяет вызывающий. Ответы — для CRM (по-русски).
 */
export class BookTransferService {
  constructor(
    private readonly books: BookRepository,
    private readonly entitlements: EntitlementRepository,
    private readonly orders: OrdersLookup,
    private readonly uow: UnitOfWork,
  ) {}

  async transfer(bookId: string, toUserId: string): Promise<TransferResult> {
    return this.uow.run(async () => {
      // Блокировка: заказ (lockForOrder) и правки ждут, книга не уйдёт в заказ посреди передачи.
      const book = await this.books.findById(bookId, { lock: true });
      if (!book) return { ok: false as const, message: "Книга не найдена" };
      const fromUserId = book.userId;
      if (fromUserId === toUserId) return { ok: false as const, message: "Книга уже у этого клиента" };
      if (book.status !== "draft") return { ok: false as const, message: "Книга уже заказана — передать можно только черновик" };
      if (await this.orders.bookHasOrders(book.id)) return { ok: false as const, message: "По книге есть заказы — передать можно только черновик без заказов" };
      if (book.plan || (await this.entitlements.findByBook(book.id))) {
        return { ok: false as const, message: "К книге привязано право на книгу (тариф) — передать можно только черновик без тарифа" };
      }
      await this.books.setOwner(book.id, toUserId);
      return { ok: true as const, fromUserId };
    });
  }
}
