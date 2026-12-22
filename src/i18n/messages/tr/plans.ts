import type { Messages } from "..";

/** Plans: names, badges and what is included — in the shared dictionary and on the certificate (in the certificate’s language). */
export const plans: Messages["common"]["plans"] = {
  standard: {
    name: "Standart",
    features: ["Hazır sorulardan yararlanarak kitabınızı kendiniz yazarsınız", "En fazla 40 sayfa ve 20 fotoğraf", "Platformda yapay zekâ sohbet asistanı", "Her aşamada yazım denetimi", "Hediye kutusu", "Dijital sürüm (PDF)"],
  },
  basic: {
    name: "Temel",
    badge: "En çok tercih edilen",
    features: ["Kitabınızı kendiniz yazarsınız; desteğe ihtiyaç duyduğunuzda danışmanınız yardımcı olur", "En fazla 120 sayfa ve 60 fotoğraf", "Size özel danışman", "Yapay zekâ yazı asistanı: metni geliştirir, kısaltır ve yazarken destek olur", "Yapay zekâ sohbet asistanı ve yazım denetimi", "Hediye kutusu ve dijital sürüm (PDF)"],
  },
  premium: {
    name: "Premium",
    badge: "En kapsamlı",
    features: ["Anlattıklarınızı bir editör sizin için kitaba dönüştürür", "Sayfa sınırı yok; en fazla 140 fotoğraf", "Size özel danışman", "Yapay zekâ yazı asistanı ve yazım denetimi", "Kitapta QR kodla müzik veya video", "Bir ek nüsha hediye", "Hediye kutusu ve dijital sürüm (PDF)"],
  },
  digital: {
    name: "Dijital",
    features: ["Yüksek çözünürlüklü PDF kitap", "Dilediğiniz matbaada baskıya hazır dosya", "Tüm bölümler, fotoğraflar ve içindekiler", "Ödemenin hemen ardından erişim"],
  },
  hardcover: {
    name: "Sert kapak",
    badge: "Sık tercih edilen",
    features: ["Sert kapak, iplik dikişli cilt", "150 g/m² kalın kâğıt", "Tam renkli fotoğraf baskısı", "PDF sürümü hediye"],
  },
};
