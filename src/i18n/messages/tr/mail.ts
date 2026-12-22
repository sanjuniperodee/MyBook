import type { mail as ru } from "../ru/mail";

/**
 * Customer e-mails in English. User data (names, titles) is escaped by the calling code; HTML markup is allowed.
 */
const answers = (n: number) => `${n} yanıt`;
const words = (n: number) => `${n} kelime`;
const cap = (s: string) => s.charAt(0).toLocaleUpperCase("tr-TR") + s.slice(1);

export const mail: typeof ru = {
  hello: (name: string) => `Merhaba${name ? ` ${name}` : ""}!`,
  helpFootnote: "Yardıma ihtiyacınız olursa bu e-postayı yanıtlamanız yeterli.",
  unsubscribe: "Bu tür e-postaları almak istemiyorum",
  reset: {
    subject: "Parolanızı sıfırlayın",
    title: "Parolanızı sıfırlayın",
    text: "Yeni bir parola belirlemek için aşağıdaki düğmeye basın. Bağlantı 1 saat geçerlidir.",
    button: "Yeni parola belirle",
    footnote: "Parola sıfırlama isteğini siz göndermediyseniz bu e-postayı dikkate almayın.",
  },
  lifecycle: {
    chat: {
      deadline: (book: string, until: string, url: string) => `“${book}” kitabınızın zamanında ulaşması için son sipariş tarihi: ${until}. Vaktiniz daraldıysa baskı sırasını beklememek için öncelikli baskı seçeneğini ekleyebilirsiniz. Kitabınız: ${url}`,
      deadlinePremium: (book: string, until: string, url: string) => `Standart baskı artık özel gününüze yetişmiyor. Öncelikli baskı seçeneğiyle sırayı beklemezsiniz. “${book}” kitabınızın yetişmesi için son sipariş tarihi: ${until}. Kitabınız: ${url}`,
      almost: (book: string, url: string) => `“${book}” kitabınız neredeyse hazır. Baskı taslağına göz atın: Sayfaları basılacakları haliyle göreceksiniz. İçinize sindiyse siparişinizi verin: ${url}`,
      unpaid: (n: number, amount: string, url: string) => `${n} numaralı siparişiniz alındı. ${amount} tutarındaki ödeme henüz yapılmadı. Ödemeniz ulaşınca kitabınız baskıya gidecek: ${url}\nÖdemede sorun yaşarsanız buradan yazın, yardımcı olalım.`,
      review: (percent: number, url: string) => `Kitabınızı nasıl buldunuz? Görüşünüzü yazmak yalnızca bir dakikanızı alır. Teşekkür olarak sonraki kitabınız için %${percent} indirim kodu göndereceğiz: ${url}`,
    },
    deadline: {
      subject: (occasion: string, until: string) => `${occasion} için son sipariş tarihi: ${until}`,
      title: (untilOccasion: string, when: string) => `${cap(untilOccasion)}: ${when}`,
      premium: (book: string, until: string) => `Standart baskı artık özel gününüze yetişmiyor. Öncelikli baskı seçeneğiyle sırayı beklemezsiniz. “${book}” kitabınızın yetişmesi için son sipariş tarihi: <b>${until}</b>.`,
      normal: (book: string, until: string) => `“${book}” kitabınızın yetişmesi için son sipariş tarihi: <b>${until}</b>. Vaktiniz daraldıysa sırayı beklememek için öncelikli baskıyı seçebilirsiniz.`,
      ready: (n: number) => `Kitabınızda şimdiden ${answers(n)} var. Taslağa göz atın; belki de baskıya hazırdır.`,
      readyWords: (n: number) => `Kitabınızda şimdiden ${words(n)} var. Taslağa göz atın; belki de baskıya hazırdır.`,
      short: "15–20 kısa yanıt bile insanı duygulandıran bir kitaba dönüşebilir. Başlamak için birkaç akşam yeter.",
      shortWords: "Başlangıç için bin kelime yeter. Birkaç akşamınızı ayırarak bunu yapabilirsiniz.",
      preview: "Baskı taslağını görüntüle",
      continue: "Kitabınıza devam edin",
    },
    almost: {
      subject: (book: string) => `“${book}” kitabınız neredeyse hazır`,
      title: "Kitabınız neredeyse hazır",
      text: (book: string, n: number) => `“${book}” kitabınızda şimdiden ${answers(n)} var. Bu, gerçek bir kitap demek. Baskı taslağına göz atın; sayfaları basılacakları haliyle göreceksiniz.`,
      textWords: (book: string, n: number) => `“${book}” kitabınızda şimdiden ${words(n)} var. Bu, gerçek bir kitap demek. Baskı taslağına göz atın; sayfaları basılacakları haliyle göreceksiniz.`,
      next: "İçinize sindiyse siparişinizi verin. Birkaç gün sonra kitabınızı elinize alabilirsiniz.",
      button: "Baskı taslağını görüntüle",
    },
    start: {
      subject: "Kitabınıza başlamak için üç öneri",
      title: "Nereden başlayacağınızı bilmiyorsanız",
      intro: (book: string) => `“${book}” kitabınız ilk satırlarını bekliyor. İşte kendi kitaplarını yazmış kişilerden üç öneri:`,
      tips: [
        "<b>1. Sırayla yazmanız gerekmiyor.</b> Hemen yanıtlayabileceğiniz bir sorudan başlayın. Gerisi gelir.",
        "<b>2. Çay içerken bir dostunuza anlatır gibi yazın.</b> Süslü cümlelere gerek yok. Nasıl söylüyorsanız öyle yazın. İsterseniz sesle de yazdırabilirsiniz.",
        "<b>3. Her seferinde on dakika ayırın.</b> Günde iki üç yanıtla kitabınızı birkaç haftada tamamlayabilirsiniz.",
      ],
      button: "İlk soruyu yanıtlayın",
      autobiography: {
        intro: (book: string) => `“${book}” kitabınız ilk anılarınızı bekliyor. İşte kendi hikâyesini yazmış kişilerden üç öneri:`,
        tips: [
          "<b>1. Kolayca hatırladığınız yerden başlayın.</b> Çocukluğunuzdan başlamak zorunda değilsiniz. Aklınıza hemen bir yanıt gelen soruyu seçin. Gerisi gelir.",
          "<b>2. Torunlarınıza anlatır gibi yazın.</b> Süslü cümlelere gerek yok. Nasıl söylüyorsanız öyle yazın. Yazmak zorsa siz anlatırken bir yakınınız yazıya dökebilir. Hikâye yine sizin sesinizle anlatılır.",
          "<b>3. Her seferinde on dakika ayırın.</b> Günde iki üç yanıtla kitabınızı birkaç haftada tamamlayabilirsiniz.",
        ],
        button: "İlk soruyu yanıtlayın",
      },
      blank: {
        intro: (book: string) => `“${book}” kitabınız ilk satırlarını bekliyor. İşte kendi kitaplarını yazmış kişilerden üç öneri:`,
        tips: [
          "<b>1. İstediğiniz yerden başlayın.</b> Sırayla yazmanız gerekmiyor. En çok anlatmak istediğiniz konuyu seçin. Bölümleri ve alt başlıkları daha sonra ekleyebilir veya yeniden sıralayabilirsiniz.",
          "<b>2. Bir başlık, birkaç paragraf.</b> Yazınıza bir başlık koyup içinizden geldiği gibi yazın. İlk taslağın kusursuz olması gerekmez. Sonra yeniden gözden geçirebilirsiniz.",
          "<b>3. Her seferinde on dakika ayırın.</b> Günde bir kısım yazarsanız birkaç hafta içinde kitabınız hazır olabilir.",
        ],
        button: "İlk kısmı yazın",
      },
    },
    nudge: {
      subject: (book: string) => `“${book}” kitabınız sizi bekliyor`,
      title: "Kitabınız sizi bekliyor",
      text: (n: number) => `Kitabınızda şimdiden ${answers(n)} var. Güzel bir başlangıç! Akşamları yazacağınız birkaç yanıt bile kitabınızı zenginleştirir.`,
      textWords: (n: number) => `Kitabınızda şimdiden ${words(n)} var. Güzel bir başlangıç! Akşamları yazacağınız bir kısım bile kitabınızı zenginleştirir.`,
      autosave: "Tüm yanıtlarınız otomatik olarak kaydedilir. Telefonunuzdan da yazabilirsiniz.",
      button: "Kitabınıza devam edin",
    },
    unpaid: {
      subject: (n: number) => `${n} numaralı siparişiniz için ödeme bekleniyor`,
      title: "Siparişiniz için ödeme bekleniyor",
      text: (n: number, amount: string) => `${n} numaralı siparişiniz alındı. ${amount} tutarındaki ödeme henüz yapılmadı. Ödemeniz ulaşınca kitabınız baskıya gidecek.`,
      help: "Ödemede sorun yaşarsanız bu e-postayı yanıtlayın, yardımcı olalım.",
      button: "Ödemeye geç",
    },
    review: {
      subject: "Kitabınızı nasıl buldunuz?",
      title: "Kitabınızı nasıl buldunuz?",
      text: "Umarız hediyeniz unutulmaz olmuştur. Verdiğiniz anı bizimle paylaşır mısınız? Bir dakikanızı ayırarak başkalarına kendi kitaplarını yazmak için ilham verebilirsiniz. İsterseniz bir fotoğraf da ekleyin.",
      thanks: (percent: number) => `Görüşünüzü paylaştığınız için teşekkür olarak sonraki kitabınızda kullanabileceğiniz %${percent} indirim kodu sunuyoruz.`,
      textAutobiography: "Umarız kitabınız hayal ettiğiniz gibi olmuştur. Okuduklarında sevdikleriniz ne dedi? Bir dakikanızı ayırarak başkalarına kendi hikâyelerini yazmak için ilham verebilirsiniz. İsterseniz bir fotoğraf da ekleyin.",
      textBlank: "Umarız kitabınız hayal ettiğiniz gibi olmuştur. Sonucu nasıl buldunuz? Bir dakikanızı ayırarak başkalarına kendi kitaplarını yazmak için ilham verebilirsiniz. İsterseniz bir fotoğraf da ekleyin.",
      giftAutobiography: (url: string) => `Anneniz, babanız, büyükanneniz ya da büyükbabanız da kendi hikâyesini yazsın ister misiniz? Onlara bir <a href="${url}" style="color:#7a1f2b">hediye çeki</a> vererek bu fırsatı sunabilirsiniz.`,
      gift: (url: string) => `Annenize, babanıza veya bir arkadaşınıza böyle bir kitap hediye etmek ister misiniz? Her biri için ayrı soru setleri var. İsterseniz bir <a href="${url}" style="color:#7a1f2b">hediye çeki</a> verin; bu kez onlar size bir kitap yazsın.`,
      button: "Kitabınızı değerlendirin",
    },
  },
  order: {
    subject: (title: string, n: number) => `${title} · Sipariş no: ${n}`,
    open: "Siparişinizi açın",
    paid: {
      title: "Teşekkürler! Ödemeniz alındı",
      text: (n: number, amount: string) => `${n} numaralı siparişiniz için ${amount} tutarındaki ödeme alındı.`,
      printed: "Kitabınızı baskıya hazırlamaya başladık. Kargoya verildiğinde takip numaranızı e-postayla göndereceğiz.",
      digital: "Kitabınızın dijital kopyasını şimdiden sipariş sayfanızdan indirebilirsiniz.",
    },
    production: { title: "Kitabınız hazırlanıyor", text: "Kitabınız baskıya girdi. Baskı genellikle birkaç iş günü sürer." },
    shipped: { title: "Kitabınız yolda", text: "Kitabınız basıldı ve kargoya verildi.", tracking: (t: string) => `Kargo takip numarası: <b>${t}</b>` },
    delivered: { title: "Kitabınız teslim edildi", text: "Umarız hediyeniz unutulmaz olmuştur. Görüşlerinizi duymak isteriz!", textOwn: "Umarız kitabınızı beğenmişsinizdir. Görüşlerinizi duymak isteriz!" },
    cancelled: { title: "Sipariş iptal edildi", text: "Sipariş iptal edildi. Kitabınızı tekrar düzenleyebilir ve yeni bir sipariş verebilirsiniz." },
    created: {
      subject: (n: number) => `${n} numaralı siparişiniz alındı`,
      title: "Siparişiniz alındı",
      number: (n: number) => `Sipariş numarası: <b>${n}</b>`,
      plan: (plan: string, qty: number) => `Paket: ${plan}, ${qty} kopya`,
      prepaid: (paid: string) => `Önceden ödediğiniz <b>${paid}</b> tutardan düşülmüştür.`,
      amount: (a: string) => `Ödenecek tutar: <b>${a}</b>`,
      quoted: (where: string) => `Teslimat (${where}) bu tutara dahil değildir. Danışmanınız adresinize göre kargo ücretini hesaplayıp size yazacak.`,
      button: "Ödemeye geç",
    },
  },
  payment: {
    received: {
      subject: (amount: string) => `${amount} tutarındaki ödemeniz alındı`,
      title: "Ödeme alındı",
      text: (amount: string, deal: number) => `Siparişiniz için ${amount} tutarındaki ödemeniz alındı (işlem no: ${deal}).`,
      left: (amount: string) => `Kalan tutar: <b>${amount}</b>.`,
      full: "Anlaşılan tutarın tamamı ödendi.",
      next: "Artık kitabınıza başlayabilirsiniz. Soruları yanıtlayın ve fotoğraf ekleyin. Her şey otomatik olarak kaydedilir. Kitabınız hazır olduğunda sipariş verebilirsiniz.",
      button: "Hesabınızı açın",
    },
    refund: {
      subject: (amount: string) => `${amount} tutarında iade yapıldı`,
      title: "İade yapıldı",
      text: (amount: string, deal: number) => `${deal} numaralı işlem için ${amount} tutarında iade yapıldı. Paranın hesabınıza geçme süresi bankanıza bağlıdır.`,
    },
  },
  gift: {
    buyer: {
      subject: (n: number) => `${n} numaralı hediye çekiniz hazır`,
      title: "Hediye çekiniz hazır",
      paid: (plan: string, recipient: string) => `Teşekkürler! “${plan}” kitabı için hediye çekinin ödemesi alındı. Alıcı: ${recipient}.`,
      code: (code: string) => `Kod: <b style="letter-spacing:1px">${code}</b>. Yazdırılabilir PDF ektedir.`,
      later: (email: string, day: string) => `Çeki ${day} tarihinde ${email} adresine göndereceğiz.`,
      sent: (email: string) => `Çeki ${email} adresine gönderdik.`,
      print: "Çeki yazdırabilir veya PDF’yi iletebilirsiniz. Hediyenizi nasıl vermek isterseniz.",
      button: "Hediye çekini aç",
    },
    recipient: {
      subject: (buyer: string) => `${buyer} size bir kitap hediye ediyor`,
      title: (recipient: string) => `${recipient}, bu hediye sizin için`,
      text: (buyer: string, brand: string, plan: string) =>
        `${buyer} size “${plan}” kitabı için bir ${brand} hediye çeki veriyor. Kitabı siz yazacaksınız: Hayatınıza dair soruları yanıtlayın ve fotoğraflar ekleyin. Biz de sayfaları düzenleyip gerçek bir kitap olarak basalım.`,
      code: (code: string) => `Kodunuz: <b style="letter-spacing:1px">${code}</b>`,
      button: "Kitabınıza başlayın",
      footnote: "Çek bir yıl geçerlidir. Kendi hızınızda yazabilirsiniz. Yazdıklarınız otomatik olarak kaydedilir.",
      filename: "hediye-ceki.pdf",
    },
  },
  letter: {
    subject: (book: string) => `“${book}” kitabınız için yeni bir mektup`,
    title: "Kitabınıza bir mektup geldi",
    text: (author: string, relation: string, book: string) => `<b>${author}</b>${relation ? ` (${relation})` : ""}, “${book}” kitabı için bir mektup yazdı.`,
    decide: "Mektubu okuyup kitaba eklemek isteyip istemediğinize karar verin.",
    button: "Mektupları aç",
  },
  reminder: {
    subject: (book: string) => `“${book}” kitabınız sizi bekliyor`,
    title: "Kitabınız sizi bekliyor",
    progress: (book: string, answered: number, total: number) =>
      `“${book}” kitabınızda ${total} soru için şimdiden ${answers(answered)} var. Çok az kaldı. Akşamları ekleyeceğiniz birkaç yanıt bile kitabınızı zenginleştirir.`,
    progressWords: (book: string, n: number) => `“${book}” kitabınızda şimdiden ${words(n)} var. Akşamları ekleyeceğiniz bir kısım bile kitabınızı zenginleştirir.`,
    empty: (book: string) => `“${book}” kitabınız oluşturuldu. Geriye yazmaya başlamak kaldı. İlk soru en kolayı; şimdi deneyebilirsiniz.`,
    autosave: "Tüm yanıtlarınız otomatik olarak kaydedilir. Telefonunuzdan da yazabilirsiniz.",
    button: "Kitabınıza devam edin",
    footnote: "Kitabınızla ilgili yardıma ihtiyacınız olursa bu e-postayı yanıtlamanız yeterli.",
  },
  referral: {
    subject: "Arkadaşınız kitap sipariş etti. Size de bir hediye var",
    title: (friend: string) => (friend ? `${friend} davetinizle bir kitap sipariş etti` : "Bir arkadaşınız davetinizle kitap sipariş etti"),
    text: (friend: string, percent: number) => `Bizi tavsiye ettiğiniz için teşekkürler${friend ? `. ${friend} kitabını yazmaya başladı bile` : ""}! Sonraki kitabınızda kullanmanız için size %${percent} indirim hediye ediyoruz.`,
    code: (code: string) => `İndirim kodunuz: <b style="font-family:monospace;font-size:17px;letter-spacing:1px">${code}</b>`,
    valid: (days: number) => `Kod ${days} gün geçerlidir. İsterseniz bir başkasına da verebilirsiniz.`,
    more: "Davetinizle sipariş veren her yeni arkadaşınız için bir indirim kodu daha kazanırsınız.",
    button: "Davetlerim",
  },
  push: {
    bookReady: {
      title: "Kitabınız hazır",
      body: (n: number) => `${n} numaralı siparişinizin baskı taslağı hazır. Uygulamada açabilirsiniz.`,
      bodyWithTitle: (book: string) => `“${book}” kitabınızın sayfa düzeni hazır. Uygulamada açabilirsiniz.`,
    },
    orderPaid: {
      title: "Sipariş ödendi",
      bodyPrinted: (n: number) => `${n} numaralı siparişinizin ödemesi alındı. Kitabınızı baskıya hazırlıyoruz.`,
      bodyDigital: (n: number) => `${n} numaralı siparişinizin ödemesi alındı. Dijital kitabınız hazır.`,
    },
    orderShipped: {
      title: "Sipariş kargoya verildi",
      body: (n: number) => `${n} numaralı siparişinizdeki kitap yolda.`,
      bodyTracking: (n: number, track: string) => `${n} numaralı siparişiniz yolda. Takip numarası: ${track}`,
    },
    managerReply: {
      title: "Danışmanınızdan yanıt",
      bodyFallback: "Danışmanınız mesajınızı yanıtladı.",
    },
  },
};
