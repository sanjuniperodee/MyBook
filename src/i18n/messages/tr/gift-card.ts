import type { card as ru } from "../ru/gift-card";

/** The certificate itself: HTML preview and PDF. The language is the one chosen by the buyer (gift_cards.locale). */
export const card: typeof ru = {
  brandLine: (brand: string) => `${brand} · hediye çeki`,
  title: "Sizin için en değerli şeyleri anlatan bir kitap",
  recipient: "Alıcı",
  book: "Kitap",
  amount: (price: string) => `${price} değerinde`,
  code: "KOD",
  howTo: (host: string) => `Kullanım: ${host}/tr/redeem adresini açın, kodu girin ve kitabınızı yazmaya başlayın. Soruları yanıtlayın, fotoğraf ekleyin ve kapağınızı seçin. Hediye çeki sipariş sırasında uygulanır.`,
  footer: (n: number, until: string) => `No. ${n} · son geçerlilik: ${until}`,
  docTitle: (brand: string) => `${brand} hediye çeki`,
  filename: (n: number) => `mybooks-certificate-${n}.pdf`,
};
