import type { Messages } from "..";

/** Статусы заказа — в общем словаре, в CRM и в списках заказов (без словаря целиком). */
export const orderStatus: Messages["common"]["orderStatus"] = {
  pending_payment: "Төлөмдү күтүүдө",
  paid: "Төлөндү",
  in_production: "Даярдалууда",
  shipped: "Жөнөтүлдү",
  delivered: "Жеткирилди",
  cancelled: "Жокко чыгарылды",
};

/** Электрондук нуска: төлөнгөн буйрутма — аткарылган, басып чыгарууга же жөнөтүүгө эч нерсе жок. */
export const orderStatusDigital: Messages["common"]["orderStatusDigital"] = {
  paid: "Аткарылды · файлдар жеткиликтүү",
};
