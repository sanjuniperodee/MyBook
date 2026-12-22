import type { bookStudio as ru } from "../ru/book-studio";

/**
 * Author’s book studio: the path bar in the book header, the overview “hub”, letters from loved ones,
 * settings, the proof reader and the payment method choice. The old books.* strings stay with the editors.
 */
export const bookStudio: typeof ru = {
  nav: {
    aria: "Kitabın aşamaları",
    back: "Kitaplarım",
    overview: "Genel bakış",
    steps: { questions: "Sorular", text: "Metin", photos: "Fotoğraflar", pages: "Sayfalar", cover: "Kapak", preview: "Baskı provası", order: "Sipariş" },
    /** Five steps in the book header: cover and pages are “Design”, proof and order are “Order”. */
    groups: { write: "Yaz", photos: "Fotoğraflar", design: "Tasarla", order: "Sipariş ver" },
    designSwitch: { aria: "Neyi tasarlayalım?", cover: "Kapak", pages: "Sayfalar" },
    extrasAria: "Mektuplar ve ayarlar",
    /** Макет и 3D-книга — всегда на виду: вкладка в ленте книги и кнопка под обложкой в обзоре. */
    previewTab: "Baskı provası ve 3B",
    previewCta: "Baskı provasını ve kitabın 3B görünümünü aç",
    letters: "Mektuplar",
    settings: "Ayarlar",
    /** For screen readers: the state of a step (colour is not the only cue). */
    state: { done: "tamamlandı", partial: "devam ediyor", todo: "başlanmadı", attention: "düzeltilmesi gerekiyor" },
    badge: { writing: "Devam ediyor", ready: "Siparişe hazır" },
  },
  hub: {
    facts: { aria: "Rakamlarla kitabınız", pages: "Sayfa", answers: "Yanıt", sections: "Alt bölüm", words: "Kelime", photos: "Fotoğraf", of: (total: number) => `/ ${total}` },
    next: {
      label: "Sıradaki adım",
      coverTitle: "Kapağı tamamla",
      openCover: "Kapağı aç",
      readyEyebrow: "Kitabınız siparişe hazır",
      readyTitle: "Baskı provasını kontrol edip sipariş verin",
      readyText: "Provada baskıya girecek sayfaları görürsünüz. Siparişi verdikten sonra kitabı düzenleyemezsiniz.",
      order: "Sipariş ver",
      openPreview: "Provayı aç",
      moreToWrite: (n: number) => `Yazmaya devam edebilirsiniz: Henüz yanıtlamadığınız ${n} soru var.`,
      keepWriting: "Yazmaya devam et",
      orderedEyebrow: (n: number) => `Sipariş no: ${n}`,
      orderedPayTitle: "Siparişiniz ödeme bekliyor",
      orderedPayText: "Ödemenizi yaptığınızda kitabınız baskıya alınacak.",
      openOrder: "Siparişi aç",
      orderedNoOrder: "Kitabınız üretime alındı",
      reopenedText: "Kitap bu sipariş için yeniden düzenlemeye açıldı. Değişiklikleriniz bu siparişe yansıyacak; yeni sipariş vermeniz gerekmez.",
    },
    path: {
      title: "Kitabın aşamaları",
      aria: "Kitap hazırlama adımları",
      photosHint: "Fotoğraf eklemezseniz kitap yalnızca metinden oluşur",
      previewValue: "Sayfaları basılacağı biçimde görün",
      orderLater: "baskı provasını kontrol ettikten sonra",
      actions: { start: "Başla", continue: "Devam et", add: "Ekle", manage: "Yönet", change: "Değiştir", fix: "Düzelt", open: "Aç", order: "Sipariş ver", openOrder: "Siparişi aç", pay: "Ödeme yap" },
    },
    needs: { errors: "Siparişten önce tamamlanması gerekenler", warnings: "Gözden geçirin", fix: "Düzelt" },
    lower: {
      lettersTitle: "Sevdiklerinizden mektuplar",
      lettersEmpty: "Ailenizi ve arkadaşlarınızı davet edin. Mektupları kitapta ayrı bir bölümde yer alacak.",
      lettersInvited: "Bağlantı gönderildi. Gelen mektuplar burada görünecek; hangilerinin kitaba gireceğini siz seçersiniz.",
      lettersState: (approved: number, pending: number) => [approved ? `Kitapta: ${approved}` : "", pending ? `Kararınızı bekleyen: ${pending}` : ""].filter(Boolean).join(", "),
      lettersCreate: "Bağlantı oluştur",
      lettersOpen: "Mektupları aç",
      lettersReview: (n: number) => `Mektupları incele (${n})`,
      photosTitle: "Fotoğraflar",
      photosEmpty: "Henüz fotoğraf yok. Bölümlere ve kapağa eklemek için fotoğraf yükleyin.",
      photosAdd: "Fotoğraf ekle",
      settingsTitle: "Ayarlar",
      settingsOpen: "Değiştir",
      helpTitle: "Yardıma mı ihtiyacınız var?",
    },
  },
  /** Letters from loved ones: the list of letters and the invitation. */
  letters: {
    lead: "Yakınlarınız bağlantı üzerinden yazar. Kitaba girecek mektupları siz seçersiniz.",
    all: "Tümü",
    status: { pending: "Yeni", approved: "Kitapta", hidden: "Gizli" },
    readMore: "Tamamını oku",
    collapse: "Daralt",
    inviteLead: "Yakınlarınız için bağlantı",
    countLine: (n: number) => (String(n) + " mektup"),
  },
  /** Book settings: section anchors. */
  settings: {
    anchors: "Ayar kategorileri",
    format: "Boyut",
    saveHint: "Değişiklikler otomatik kaydedilir",
  },
  /** Proof reader. */
  reader: {
    tabs: { read: "Oku", model: "3B kitap" },
    spreadMode: "Karşılıklı sayfalar",
    scrollMode: "Tüm sayfalar art arda",
    of: (n: number) => `/ ${n}`,
    hint: "Sayfaya dokunarak, ok tuşlarıyla, kaydırarak veya alttaki sürgüyle sayfaları çevirin",
    endTitle: "Son sayfaya geldiniz",
    endText: "Her şey istediğiniz gibi mi? Siparişi verdiğinizde kitap tam burada gördüğünüz gibi basılacak.",
  },
  /** Payment: methods. */
  pay: {
    method: "Ödeme yöntemi",
    kaspi: "Kaspi",
    card: "Banka kartı",
    transfer: "Banka havalesi",
  },
};
