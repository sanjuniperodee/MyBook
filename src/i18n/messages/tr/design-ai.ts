import type { Messages } from "..";

/**
 * AI designer: describe what you want in words and the page design or cover changes; three variants to choose from; a design
 * review with tips. 5 free requests, then packs.
 */
export const design_ai: Messages["design"]["ai"] = {
  tab: "Yapay zekâ tasarımcısı",
  title: "Yapay zekâ tasarımcısı",
  lead: {
    pages: "Yazı tiplerini, renkleri ve sayfa düzeni kurallarını bilir; fotoğraflarınızın ve kapağınızın renklerini dikkate alır. İç kapak ve bölümler için amblemler çizebilir. İstediğinizi tarif edin, sonucu karşılıklı sayfalarda görün.",
    cover: "Yazı tiplerini, düzenleri ve kapak tasarımı kurallarını bilir; fotoğraflarınızın ve kitap sayfalarınızın renklerini dikkate alır. Manzara, desen, çerçeve ve çiçek çizebilir. İstediğinizi tarif edin, sonucu provada görün.",
  },
  modes: { edit: "Değiştir", create: "Oluştur", variants: "3 seçenek", review: "Değerlendir" },
  modesAria: "Ne yapmak istersiniz?",
  modeHint: {
    edit: "Neyi değiştirmek istediğinizi yazın. Sonra “Biraz daha koyu olsun” veya “Önceki yazı tipine dön” diyerek devam edebilirsiniz.",
    create: "Yapay zekâ, kitabınızı baştan tasarlayıp dağlar, çiçekler, süslemeler ve çerçeveler gibi çizimler hazırlayabilir.",
    variants: "Tek istekte üç farklı tasarım görün. En beğendiğinizi seçin; bu ekranda kaldığınız sürece diğerlerini de deneyebilirsiniz.",
    review: "Tasarımınıza 10 üzerinden bir puan ve tek tuşla uygulayabileceğiniz öneriler alın.",
  },
  placeholder: {
    pages: "Örneğin: Eski bir roman gibi görünsün; tırnaklı yazı tipi, büyük ilk harf ve bordo vurgular kullan",
    cover: "Örneğin: Lacivert zemin, altın renginde daha büyük bir başlık ve ince bir çerçeve olsun",
  },
  createPlaceholder: {
    pages: "Aklınızda ne var? Örneğin, masal gibi dağlar ve yıldızlı bir gökyüzü. Boş bırakırsanız yapay zekâ bir fikir seçecek.",
    cover: "Aklınızda ne var? Örneğin bozkır, yurt çadırı ve laleler. Boş bırakırsanız yapay zekâ bir fikir seçecek.",
  },
  createDefault: "Bu kitabı baştan tasarla ve ona özel çizimler hazırla",
  concept: "Fikir",
  variantsPlaceholder: {
    pages: "Nasıl bir hava olsun? Örneğin sıcak bir aile ortamı. Boş bırakırsanız yapay zekâ kitaba uygun bir tarz seçecek.",
    cover: "Nasıl bir hava olsun? Örneğin neşeli ama sade. Boş bırakırsanız yapay zekâ kitaba uygun bir tarz seçecek.",
  },
  reviewPlaceholder: "Özellikle değerlendirilmesini istediğiniz bir şey var mı? (İsteğe bağlı)",
  variantsDefault: "Bu kitap için üç farklı tasarım öner",
  examples: {
    pages: ["Büyükannemin rahat okuyabilmesi için yazıları büyüt", "Klasik bir roman gibi", "Modern, yalın ve tırnaksız yazı tipli", "Sıcak renkler ve zarif süslemeler"],
    cover: ["Daha büyük, daha belirgin bir başlık", "Koyu zemin ve altın rengi", "Pastel tonlarda hafif ve zarif", "Çerçeve ve ince dallar ekle"],
  },
  drawIdeas: {
    pages: ["Bölümler için çiçek biçiminde bir amblem çiz", "Dağlar ve aydan oluşan bir amblem çiz"],
    cover: ["Alt kısma dağlar ve ay çiz", "Yurt çadırı, laleler ve güneş çiz", "Çerçeveye Kazak motifi ekle", "Çiçeklerden bir çelenk çiz"],
  },
  themeIdeas: {
    love: { pages: "Romantik; pudra pembesi ve altın", cover: "Düğün davetiyesi gibi romantik" },
    mom: { pages: "Kurutulmuş çiçekler gibi zarif", cover: "Çiçekler ve yumuşak pastel tonlar" },
    dad: { pages: "Bir anı kitabı gibi ağırbaşlı", cover: "Sade ve asil, koyu zeminli" },
    friend: { pages: "Çıkartma albümü gibi eğlenceli", cover: "Canlı ve şenlikli" },
    teacher: { pages: "Güzel bir kitap gibi ciddi ama sıcak", cover: "Sonbahar gibi sıcak ve huzurlu" },
    autobiography: { pages: "Eski bir kitap gibi", cover: "Nostaljik bir aile tarihi gibi" },
    blank: { pages: "Yayınevinden çıkmış bir kitap gibi", cover: "Kitapçı raflarındaki gibi minimalist" },
  } as Record<string, { pages: string; cover: string }>,
  photoIdea: "Renkleri fotoğraflarımla uyumlu hâle getir",
  matchIdea: { pages: "Kapakla aynı stilde tasarla", cover: "Sayfalarla aynı stilde tasarla" },
  examplesLabel: "Fikirler:",
  send: { edit: "Değiştir", create: "Tasarım oluştur", variants: "3 seçenek göster", review: "Tasarımımı değerlendir" },
  thinking: { edit: "Tasarım seçiliyor…", create: "Tasarım ve çizimler hazırlanıyor…", variants: "Üç seçenek çiziliyor…", review: "Tasarımınız inceleniyor…" },
  undo: "Önceki sürüme dön",
  noChange: "Değişiklik yapılmadı.",
  you: "Siz",
  ai: "Yapay zekâ tasarımcısı",
  // Variants.
  variantsTitle: "Bir seçenek belirleyin",
  pick: "Seç",
  picked: "Seçildi",
  noVariants: "Seçenekler hazırlanamadı. İstediğiniz tarzı başka türlü anlatmayı deneyin. İsteğiniz boşa gitmedi; “Değiştir”i deneyebilirsiniz.",
  // Review.
  score: (n: number) => `10 üzerinden ${n}`,
  scoreLabel: "Tasarım puanı",
  strengths: "Güçlü yanlar",
  tips: "Geliştirme önerileri",
  apply: "Uygula",
  applied: "Uygulandı",
  tipText: "öneri",
  // Limit — shown before sending.
  left: (n: number, limit: number) => `Ücretsiz istek: ${n} / ${limit}`,
  credits: (n: number) => `Kalan hak: ${n} istek`,
  oneRequest: "Her işlem 1 istek hakkı kullanır",
  freeNote: (limit: number) => `${limit} istek ücretsizdir. Her işlemde bir hak kullanılır; yapay zekâ yanıt vermezse hakkınız eksilmez.`,
  lastFree: "Bu son ücretsiz isteğiniz. Tek bir istekle üç tasarım görmek için “3 seçenek”i deneyin.",
  lowFree: (n: number) => `${n} ücretsiz isteğiniz kaldı. Tek istekten daha çok yararlanmak için “3 seçenek”i veya “Değerlendir”i deneyin.`,
  fromCredits: (n: number) => `Ücretsiz istekleriniz bitti. Bu işlem paketinizden düşülecek (kalan hak: ${n}).`,
  // Pack offer.
  outTitle: "Ücretsiz istekleriniz bitti",
  outText: "Yapay zekâ tasarımcısını kullanmaya devam edin. Paketteki haklarınızın süresi dolmaz; tüm kitaplarınızda geçerlidir.",
  perks: ["Tek istekte üç tasarım seçeneği", "Size özel manzaralar, desenler, çerçeveler ve amblemler", "Tek tıkla tasarım değerlendirmesi ve öneriler", "Birbiriyle uyumlu kapak ve sayfalar"],
  packTitle: (n: number) => (String(n) + " istek"),
  perRequest: (price: string) => `İstek başına ${price}`,
  featured: "En avantajlı",
  buy: "Satın al",
  buyMore: "Ek istek satın al",
  hidePacks: "Daralt",
  payTitle: (n: number) => `Paket: ${n} istek`,
  payNote: (number: number) => `Ödeme açıklaması: MyBooks A${number}. Kaspi ödemeyi onayladığında istek haklarınız otomatik eklenir.`,
  paid: (n: number) => `Tamamlandı! ${n} istek hakkı eklendi.`,
  payUnavailable: "Şu anda paket ödemesi yapılamıyor. Bize yazın, yardımcı olalım.",
  close: "Kapat",
  loadFailed: "Kalan istek sayısı kontrol edilemedi. Sayfayı yenileyin.",
};
