import type { Messages } from "..";

/** Order statuses — in the shared dictionary, in the CRM and in order lists (without the whole dictionary). */
export const orderStatus: Messages["common"]["orderStatus"] = {
  pending_payment: "Ödeme bekleniyor",
  paid: "Ödendi",
  in_production: "Üretimde",
  shipped: "Kargoya verildi",
  delivered: "Teslim edildi",
  cancelled: "İptal edildi",
};

/** Digital version: a paid order is already complete — there is nothing to print or ship. */
export const orderStatusDigital: Messages["common"]["orderStatusDigital"] = {
  paid: "Tamamlandı · dosyalar hazır",
};
