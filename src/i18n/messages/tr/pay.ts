import type { pay as ru } from "../ru/pay";

/** An invoice from chat: the /pay/<token> payment page and the message to the customer. */
export const pay: typeof ru = {
  meta: "Kitabınızın ödemesi",
  eyebrow: (label: string) => `Fatura ${label}`,
  title: "Kişiye özel kitap",
  purpose: {
    prepayment: "ön ödeme",
    remainder: "kalan ödeme",
    full: "tam ödeme",
    custom: "ödeme",
  },
  /** The payment purpose: “Personal book: Hardcover, prepayment”. */
  purposeLine: (plan: string, purpose: string, books = 1, copies = 1) => `${books > 1 ? `Kişiye özel kitaplar (${books})` : copies > 1 ? `Kişiye özel kitap, ${copies} kopya` : "Kişiye özel kitap"}: ${plan}, ${purpose}`,
  /** What is free by agreement — as a line on the invoice page and in the message. */
  gifts: (list: string) => `Anlaşmaya dahil ücretsiz kalemler: ${list}.`,
  summary: (plan: string, purpose: string, agreed: string) => `${plan}, ${purpose}. Kitap için anlaşılan fiyat: ${agreed}.`,
  until: (date: string) => `Faturanın son geçerlilik tarihi: ${date}.`,
  toPay: "Ödenecek tutar",
  /** The receipt to the left of the payment methods. */
  receipt: {
    item: "Ödeme açıklaması",
    seller: "Satıcı",
    bin: (bin: string) => `BIN ${bin}`,
    status: { payable: "Ödeme bekleniyor", paid: "Ödendi", closed: "Kapatıldı" },
    secureTitle: "Ödemeniz güvende",
    secureText: "Kart bilgilerinizi ödeme sağlayıcısının penceresine girersiniz. Kart bilgilerinizi biz görmeyiz. Kaspi ödemeleri bankanın uygulamasında açılır.",
  },
  amountPaid: "Ödendi",
  amount: "Fatura tutarı",
  paidTitle: "Ödeme alındı",
  paidAccess: "Hesabınıza erişim bilgilerini WhatsApp’tan gönderdik. Kitabınızı bu hesapta yazacaksınız.",
  paidManager: "Teşekkürler! Danışmanınız sizinle iletişime geçip hesap erişim bilgilerinizi gönderecek.",
  paidAlready: "Teşekkürler! Hesabınıza erişiminiz zaten var. Her zamanki gibi oturum açabilirsiniz.",
  login: "Hesabıma giriş yap",
  closedTitle: "Bu fatura kapatıldı",
  cancelled: "Bu fatura artık geçerli değil. Bize WhatsApp’tan yazın, güncel bağlantıyı gönderelim.",
  expired: "Bu faturanın süresi doldu. Bize WhatsApp’tan yazın, yeni bir bağlantı gönderelim.",
  ordered: "Bu kitap için zaten sipariş verilmiş. Ödemeyi hesabınızdaki sipariş sayfasından yapabilirsiniz.",
  writeUs: "WhatsApp’tan yaz",
  help: "Ödemeyle ilgili sorularınız için bize WhatsApp’tan yazabilirsiniz.",
  payment: {
    title: "Ödeme",
    toPay: "Ödenecek tutar:",
    loading: "Ödeme ekranı yükleniyor. Lütfen birazdan tekrar deneyin.",
    description: (n: number) => `Kişiye özel kitap, fatura P${n}`,
    failed: "Ödeme gerçekleşmedi",
    failedReason: (r: string) => `Ödeme gerçekleşmedi: ${r}`,
    card: "Kartla öde",
    sum: "Tutar:",
    commentLabel: "açıklama:",
    commentValue: (n: number) => `P${n}`,
    claimed: "Teşekkürler! Danışmanınız ödemeyi kontrol edip hesap erişim bilgilerinizi gönderecek. Bu işlem çalışma saatleri içinde genellikle bir saat sürer.",
    claim: "Ödemeyi yaptım",
  },
  /** A transfer to a phone number: no “order number” step — the payment block adds the amount and the P<n> comment itself. */
  transferSteps: (phone: string, name: string) => ["Kaspi.kz’yi açın: Ödemeler → Para transferleri → Telefon numarasına", `Alıcının numarası: ${phone}${name ? ` (${name})` : ""}`],
  /** Hints of the Kaspi block on the invoice page. */
  kaspi: {
    note: (org: string | null, comment: string) => (org ? `Alıcı: ${org}. Ödeme açıklaması: “${comment}”.` : `Ödeme açıklaması: “${comment}”.`),
    phoneHint: (masked: string) => `Alanı boş bırakırsanız fatura ${masked} numarasına bağlı Kaspi hesabına gider. Başka bir numara da girebilirsiniz.`,
    paid: "Ödeme alındı! Sayfa yenileniyor…",
  },
  /** The message with an invoice on WhatsApp. */
  message: (i: { name: string; label: string; plan: string; books?: number; copies?: number; purpose: string; amount: string; link: string; until: string; kaspiPhone: string | null; kaspiOrg: string | null; gifts?: string | null }) =>
    [
      `Merhaba${i.name ? `, ${i.name}` : ""}! ${i.label} numaralı faturanız: ${i.books && i.books > 1 ? `kişiye özel kitaplar, ${i.books} kopya (${i.plan})` : i.copies && i.copies > 1 ? `kişiye özel kitap, ${i.copies} kopya (${i.plan})` : `kişiye özel kitap (${i.plan})`}, ${i.purpose}. Tutar: ${i.amount}.`,
      i.gifts ? `🎁 Anlaşmaya dahil ücretsiz kalemler: ${i.gifts}.` : null,
      `Ödeme bağlantısı: ${i.link}`,
      i.kaspiPhone ? `Fatura ayrıca ${i.kaspiPhone} numarasına bağlı Kaspi uygulamasına gönderildi${i.kaspiOrg ? `. Alıcı: ${i.kaspiOrg}` : ""}.` : null,
      `Son geçerlilik tarihi: ${i.until}.`,
    ]
      .filter(Boolean)
      .join("\n"),
};
