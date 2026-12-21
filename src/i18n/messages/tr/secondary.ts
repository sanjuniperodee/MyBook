import type { secondary as ru } from "../ru/secondary";

/** Secondary storefront pages: the tools catalogue and worksheet, the blog journal. */
export const secondary: typeof ru = {
  tools: {
    hub: {
      groupsLabel: "Katalog bölümleri",
      groups: [
        { id: "book", title: "Kitabınız için", note: "Yazmaya başlamadan önce fotoğraflarınızı toplayın, kitabın uzunluğunu ve teslim tarihini planlayın. Soy ağacı ve sohbet soruları da burada." },
        { id: "family", title: "Aile ve önemli tarihler", note: "Doğum günleri, 12 yıllık müşel döngüsü ve yıldönümleri: kimseyi unutmadan özel günleri planlayın." },
        { id: "talk", title: "Sözler ve sohbet", note: "Kendi sözlerinizle kutlama mesajları yazın; sohbet sorularıyla sevdiklerinizi ne kadar iyi tanıdığınızı keşfedin." },
      ],
      kind: {
        together: "Sayaç",
        deadline: "Teslim tarihi hesaplayıcı",
        price: "Fiyat hesaplayıcı",
        greeting: "Metin oluşturucu",
        cards: "Kartlar",
        quiz: "Test",
        photo: "Kontrol aracı",
        pages: "Sayfa sayısı hesaplayıcı",
        planner: "Plan",
        shezhire: "Poster",
        mushel: "Hesaplayıcı",
        family: "Takvim",
        anketa: "Soru formu",
      },
      count: (n: number) => `${n} araç`,
      startHere: "Buradan başlayın",
      guidesNote: "Sevdiklerinizin öykülerini kaydetmek için soru derlemeleri, hediye fikirleri ve öneriler.",
      bookKicker: "Sıradaki adım",
      bookTitle: "Hazırlıklarınız kitaba dönüşsün",
      bookText: "Yazmaya oturduğunuzda fotoğraflar, tarihler, soy ağacı ve sorular elinizin altında olsun. Soruları biz önerelim, fotoğrafları ve kapağı siz seçin. Basılı kitabınızı adresinize gönderelim.",
    },
    sheet: {
      input: "Bilgileriniz",
      result: "Sonuç",
      photoEmpty: "Her fotoğrafın santimetre başına nokta sayısını ve net basılabileceği en büyük boyutu burada göreceksiniz.",
      makeBook: "Kitaba dönüştür",
      makeBookNote: "Soruları biz önerelim; fotoğrafları ve kapağı siz seçin. Ön ödeme yaparak başlayabilirsiniz.",
    },
    page: {
      onPage: "Bu sayfada",
      tool: "Araç",
      aboutKicker: "Nasıl çalışır?",
      faqKicker: "Yanıtlar",
      facts: ["Tarayıcınızda çalışır", "Verileriniz cihazınızdan çıkmaz"],
    },
  },
  blog: {
    featured: "Öne çıkan yazı",
    more: "Blogdan diğer yazılar",
    all: "Tüm yazılar",
    count: (n: number) => `${n} yazı`,
    updated: (d: string) => `Son güncelleme: ${d}`,
    readNext: "Okumaya devam edin",
    startBook: "Kitabınıza başlayın",
    toc: "Bölümlere geç",
    ctaKicker: "Sıradaki adım: kitap",
    published: "Yayımlanma tarihi",
    next: "Sonraki yazı",
  },
};
