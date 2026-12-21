import type { Messages } from "..";

/** Book designer — shared elements: font picker, weights, reset. */
export const design_ui: Messages["design"]["ui"] = {
  fonts: {
    search: "Yazı tipi ara",
    all: "Tümü",
    categories: { book: "Kitap", editorial: "Dergi", sans: "Tırnaksız", script: "El yazısı", decorative: "Dekoratif", kids: "Çocuk" },
    sample: "Senin olduğun yer benim evim",
    letters: "Aa Çç Ğğ Iı İi Öö Şş Üü 123",
    headingsOnly: "başlıklar için",
    empty: "Eşleşen yazı tipi yok",
    choose: "Yazı tipi seç",
  },
  weights: { 300: "İnce", 400: "Normal", 500: "Orta", 600: "Yarı kalın", 700: "Kalın", 800: "Çok kalın" } as Record<number, string>,
  weight: "Kalınlık",
  italic: "İtalik",
  reset: "Stildeki gibi",
  none: "Yok",
  /** Design studio: frame, panel tabs and scene view (components/design/studio). */
  studio: {
    cover: {
      panelsAria: "Kapak araçları",
      tabs: { designs: "Tasarım", photo: "Fotoğraf", text: "Yazı", fill: "Arka plan", variant: "Seçenek", details: "Ayrıntılar" },
      view: { aria: "Kapak görünümü", flat: "Düz", spread: "Tam kapak", spatial: "3B", spatialBack: "3B görünüm yalnızca ön kapağı gösterir" },
      spreadHint: "Düzenlemek istediğiniz yüze dokunun.",
      chosen: "Seçili tasarım",
      frameTitle: "Fotoğraf kırpma",
      designsAll: "Tüm tasarımlar",
    },
    pages: {
      tabsAria: "Panel bölümleri",
      tabs: { style: "Tasarım", content: "Kitap içeriği" },
      ribbonTitle: "Kitap içeriği",
      start: "Başlangıç",
      end: "Son",
      front: "Başlık ve ithaf",
      frontSet: "İthaf eklendi",
      frontEmpty: "İthaf yok",
      tocOn: "Kitapta",
      tocOff: "Kapalı",
      tocShow: "Karşılıklı sayfaları göster",
      chapterOf: (n: number, total: number) => `Bölüm ${n} / ${total}`,
      removed: "Kaldırıldı",
      needPhoto: "Fotoğraf gerekli",
      photosRule: "Yerleştirilmemiş fotoğraflar",
      spreadAria: "Karşılıklı sayfalarda ne gösterilsin?",
      collapse: "Daralt",
      expand: "Genişlet",
    },
  },
};
