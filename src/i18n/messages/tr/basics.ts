/** Texts needed by the browser without the whole dictionary: network and request errors (client-api) and the date (dates). */
import type { Messages } from "..";

export const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const WEEKDAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
/** “14 February” / “14 February 2027” */
export const date = (d: Date, withYear = false) => `${d.getDate()} ${MONTHS[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ""}`;

export const errors: Messages["common"]["errors"] = {
  generic: "İşlem tamamlanamadı. Lütfen tekrar deneyin.",
  network: "Sunucuya bağlanılamıyor. İnternet bağlantınızı kontrol edip tekrar deneyin.",
  tooMany: "Çok fazla deneme yaptınız. Lütfen daha sonra tekrar deneyin.",
  notFound: "Bulunamadı",
  forbidden: "Erişim izniniz yok",
  unauthorized: "Lütfen hesabınıza giriş yapın",
  badRequest: "Girdiğiniz bilgileri kontrol edin",
  server: "Bizden kaynaklanan bir sorun oluştu. Ekibimiz ilgileniyor.",
  bookLocked: "Kitap siparişe eklendiği için artık düzenlenemiyor",
  status: (code: number) => `Hata ${code}`,
};
