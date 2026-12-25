import { contextError } from "@/shared/domain";

/**
 * Коды ошибок контекста заказов. Совпадают с ключами словарей checkout.errors / checkout.promo,
 * поэтому слой представления показывает текст на языке клиента без таблиц соответствий.
 */
export type OrderingErrorCode =
  | "bookNotFound"
  | "alreadyOrdered"
  | "upgradeUnavailable"
  | "planUnavailable"
  | "notReady"
  | "promoGone"
  | "empty"
  | "notFound"
  | "expired"
  | "used"
  | "ownCode"
  | "firstOrderOnly"
  | "orderNotFound"
  | "invalidTransition"
  | "promoExists"
  | "giftNotFound"
  | "giftPastDate"
  | "giftNeedEmail"
  | "staffNotFound"
  | "notPayable"
  | "phoneInvalid"
  | "invoiceNotFound"
  | "kaspiNotConnected"
  | "kaspiSessionShared"
  | "kaspiUnavailable"
  | "kaspiNoClient"
  | "invalidAmount"
  | "receiptInvalid"
  | "paymentRule"
  | "cancelledBookLock"
  | "layoutNotApproved"
  | "layoutChanged"
  | "layoutBookEditing"
  | "layoutNotNeeded";

export const OrderingError = contextError<OrderingErrorCode>("ordering", "OrderingError");
export type OrderingError = InstanceType<typeof OrderingError>;
