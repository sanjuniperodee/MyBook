import type { PodarokCopy } from "./podarok";

/** Public MyBooks homepage; media, campaign parameters and prices remain the seller’s. */
export const podarokTr: PodarokCopy = {
  metaTitle: "Sevdiklerinizin hikâyesini kitaba dönüştürün",
  metaDescription: "Bir yakınınızı anlatan soruları yanıtlayın, fotoğraflarınızı ekleyin. Anılarınızı ciltli bir kitaba dönüştürelim. İndirim koşullarını WhatsApp’tan öğrenebilirsiniz.",
  nav: [{ href: "#video", label: "Videolu yorumlar" }, { href: "#reviews", label: "Yorumlar" }, { href: "#live", label: "Kitaba yakından bakın" }, { href: "#how", label: "Nasıl hazırlanır?" }],
  badge: "✦ 1.000’den fazla hikâye kitaba dönüştü",
  titleStart: "Sevdiklerinizin", titleMid: "hikâyesi", titleAccent: "bir kitapta",
  lead: "Sevdiğiniz birini anlatın: Soruları yanıtlayın, fotoğraflarınızı ekleyin. Bir ömür saklamak isteyeceğiniz ciltli bir kitap hazırlayalım.",
  leadShort: "Sevdiğiniz birini anlatan soruları yanıtlayın ve fotoğraf ekleyin. Anılarınızı ciltli bir kitap olarak basalım.",
  booksCap: "Müşterilerimizin kitapları", ctaShort: "İndirimden yararlan", ctaLong: "İndirimi WhatsApp’tan sor",
  dealLongWith: "WhatsApp’ta {discount} indirimden yararlan", dealShortWith: "{discount} indirim",
  ctaNote: "Hazır bir mesajla WhatsApp açılır. Danışmanımız indirim koşullarını açıklar.",
  reviewsLink: "Yorumları gör", heroTag: "Hediyeyi açtıkları an",
  facts: [
    { title: "Gerçek bir kitap", text: "A5 boyutunda, sert kapaklı, 80–200 sayfalık bir kitap." },
    { title: "Baskı öncesi önizleme", text: "Önce kitabın son hâlini görür ve istediğiniz düzeltmeleri yaparsınız. Ancak onayınızdan sonra baskıya geçeriz." },
    { title: "Bir haftada hazır", text: "İçeriği bir günde tamamlayabilirsiniz. Baskı 3–5, teslimat 1–4 gün sürer. Kitabınız hediye kutusunda gelir." },
  ],
  marquee: ["1.000’den fazla kitap hazırlandı", "Sert kapak", "İçinde sizin fotoğraflarınız", "Kazakistan genelinde teslimat", "Türkçe kitap hazırlama", "Video ve şarkılar için QR kodları", "Yapay zekâ yazım yardımcısı", "Baskı öncesi önizleme"],
  video: { eyebrow: "Videolu yorumlar", title: "Hediyeyi açtıkları", accent: "ilk an", text: "Kurgu yok, senaryo yok. Yalnızca o anın duygusu var.", label: "Videolu müşteri yorumu" },
  reviews: { eyebrow: "Yorumlar", title: "Hediyeden sonra", accent: "bize yazdılar", text: "1.000’den fazla aile kitabına kavuştu. İşte WhatsApp’tan paylaştıkları bazı yorumlar.", withSound: "Sesli oynat" },
  live: {
    eyebrow: "Yakından bakış", title: "Kitabı", accent: "yakından inceleyin",
    text: "Kapak, sayfalar ve fotoğraflar elde nasıl görünüyor? Filtresiz bir göz atın.",
    points: [
      { title: "Sert kapak", text: "Yıllarca saklanacak, çocuklarınıza kalacak bir kitap." },
      { title: "Kendi fotoğraflarınız", text: "Telefonunuzdan yükleyin, fotoğrafları sayfalara özenle yerleştirelim." },
      { title: "Baskıdan önce görün", text: "Kitabın son hâlini siz görmeden baskıya başlamıyoruz." },
    ], cta: "Ben de böyle bir kitap istiyorum",
  },
  features: {
    eyebrow: "Bir kitaptan fazlası", title: "Sesini de", accent: "duyabileceğiniz bir kitap",
    text: "Bir ses kaydı, en sevdiğiniz şarkı, bir kutlama videosu… Hepsine sayfalardan ulaşın.",
    voice: { tag: "Sesle yazın", title: "Yazmak yerine anlatabilirsiniz", text: "WhatsApp’ta sesli mesaj gönderir gibi konuşun. Yanıtınız metne dönüşür; telefonunuzdan kolayca devam edebilirsiniz.", badge: "✦ Sesten metne" },
    ai: { tag: "Yapay zekâ yardımcısı", title: "Doğru kelimeleri bulmanıza yardımcı olur", text: "Birkaç satır yazın. Yardımcı, düşüncenizi geliştirebilir, metni kısaltabilir veya yazımını kontrol edebilir. Hikâye yine sizin.", chapter: "Bölüm 1 · Her şey nasıl başladı?", chips: { long: "✦ Metni genişlet", short: "Kısalt", fix: "Yazımı denetle" } },
    qr: { tag: "Sayfada QR kodu", title: "Şarkınız, videonuz veya sesiniz bir sayfada", text: "En sevdiğiniz şarkıyı, bir kutlama videosunu ya da sesli mesajı ekleyin. Telefonun kamerasını koda tutunca anınız canlansın.", note: "Kamerayı koda tutun, şarkı çalsın" },
    cabinet: { tag: "Hesabınız", title: "Telefondan da bilgisayardan da hazırlayın", points: [["160 hazır soru", "bölümlere ayrılmış sorular nereden başlayacağınızı gösterir"], ["3B önizleme", "sayfanızın nasıl görüneceğini hemen inceleyin"], ["Size özel kapak", "kendi fotoğrafınız veya 20’den fazla tasarımdan biri"], ["Kişisel danışman", "her aşamada yanınızda"]] },
  },
  books: { eyebrow: "Örnekler", title: "Her kitap", accent: "bir kişiye özel", text: "Annenize, sevgilinize ya da bir arkadaşınıza… Kapağı birlikte seçelim. Yakından incelemek için bir kitaba dokunun." },
  how: {
    eyebrow: "Nasıl hazırlanır?", title: "Yazar olmanız gerekmez;", accent: "bir gününüz yeter",
    text: "Kitap bir söyleşi gibi hazırlanır: Biz sorarız, siz anlatırsınız. Her adımda yanınızdayız; kitabın yazarı sizsiniz.",
    steps: [
      { title: "Ödeme ve erişim", text: "mybooks.love’da hesabınızı açar ve şifrenizi size iletiriz." },
      { title: "Sorular ve yanıtlar", text: "160 soru arasından yanıtladıklarınızla 80 sayfalık içerik hazırlayabilirsiniz. Sesle yazabilir, metni yazım yardımcısına kontrol ettirebilirsiniz." },
      { title: "Tasarım", text: "20’den fazla tasarımdan birini seçin, kapağa fotoğrafınızı koyun ve bölümlerinize ad verin." },
      { title: "Kişisel danışman", text: "Danışmanınız her aşamada size eşlik eder ve takıldığınız yerde yardımcı olur." },
      { title: "Onay", text: "Düzenlemeden sonra dijital sürümü göndeririz. Son düzeltmelerinizi yapar ve kalan tutarı ödersiniz." },
      { title: "Baskı ve teslimat", text: "Baskı 3–5, Kazakistan içinde teslimat 1–4 gün sürer. Kitabınız hediye kutusunda gelir." },
    ],
  },
  final: {
    eyebrow: "Bugün başlayın", title: "Sevdiğiniz", titleEnd: "kişiye", accent: "kendi hikâyesini armağan edin",
    text: "WhatsApp’tan bize yazın. Tema ve kapak seçiminde yardımcı olalım; kitabınızın son hâlini baskıdan önce görün.",
    trust: ["1.000’den fazla hikâye kitaba dönüştü", "Sert kapak", "Kazakistan genelinde teslimat"],
  },
  footerTag: "Sevdiklerinizin hikâyesini anlatan kitaplar", legal: { offer: "Satış sözleşmesi", privacy: "Gizlilik politikası" },
  sticky: "Kitap hediye edin", close: "Kapat", prev: "Geri", next: "İleri",
  voiceSamples: ["Yazın, parktaki çeşmenin yanında tanışmıştık. Herkesten gür gülüyordun…", "Anne, her pazar bize pişi yaptığın günleri hatırlıyor musun?"],
  aiSamples: ["Kışın tanıştık.", "Kışın, ilk karın yağdığı gün tanıştık. Yarım saat geciktin. Bense sabahtan beri seni beklediğimi hiç söylemedim.", "Kışın, ilk kar yağarken tanıştık. O sabah erkenden seni beklemeye başlamıştım."],
};
