import type { invite as ru } from "../ru/invite";

/** Invitations: “a discount on the first book for a friend, a promo code for you for each friend”. */
export const invite: typeof ru = {
  meta: "Arkadaşını davet et",
  eyebrow: "Davetler",
  title: "Arkadaşlarınıza kitaplarında indirim hediye edin",
  lead: (friend: number, reward: number) => `Arkadaşınız ilk kitabında %${friend} indirim kazanır. Kitap sipariş eden her arkadaşınız için size %${reward} indirim kodu gelir. Dilediğiniz kadar arkadaşınızı davet edebilirsiniz.`,
  yourLink: "Davet bağlantınız",
  yourCode: (code: string) => `İsterseniz ${code} kodunu paylaşın. Arkadaşınız kodu sipariş sırasında girebilir.`,
  copy: "Bağlantıyı kopyala",
  copied: "Bağlantı kopyalandı",
  share: "Paylaş",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  message: (link: string, percent: number) =>
    `MyBooks’u dene: soruları yanıtlayarak sevdiğin biri için gerçek bir kitap yazabiliyorsun. Bu bağlantıyla ilk kitabında %${percent} indirim var: ${link}`,
  stepsTitle: "Nasıl çalışır?",
  steps: (friend: number, reward: number) => [
    "Bağlantıyı WhatsApp, Telegram veya tercih ettiğiniz başka bir yolla arkadaşınıza gönderin.",
    `Arkadaşınız kendi kitabını yazar; %${friend} indirim sipariş sırasında otomatik uygulanır.`,
    `Arkadaşınız ödeme yaptığında size e-postayla %${reward} indirim kodu gelir. Sonraki kitabınızda kullanabilir veya hediye edebilirsiniz.`,
  ],
  statsTitle: "Davet ettikleriniz",
  friends: (n: number) => (n ? `${n} arkadaşınız bağlantınızla kitap sipariş etti` : "Henüz bağlantınızla kitap sipariş eden olmadı. Şimdi bir arkadaşınızla paylaşabilirsiniz."),
  rewards: "İndirim kodlarınız",
  rewardFor: (n: number) => `Arkadaşınızın ${n} numaralı siparişi için`,
  rewardForChat: (n: number) => `Arkadaşınızın sohbet üzerinden yaptığı alışveriş için (talep no. ${n})`,
  until: (date: string) => `Son geçerlilik: ${date}`,
  used: "Kullanıldı",
  expired: "Süresi doldu",
  rules: "Arkadaş indirimi yalnızca ilk kitapta geçerlidir ve başka indirim kodlarıyla birleştirilemez. Kendi kodunuzu kullanamazsınız.",
  /** The card on the order page. */
  card: {
    title: "Arkadaşlarınıza indirim hediye edin",
    text: (friend: number, reward: number) => `Arkadaşlarınıza ilk kitaplarında %${friend}, sipariş veren her arkadaşınız için size %${reward} indirim.`,
    button: "Arkadaşını davet et",
  },
  /** The greeting on the site for an invitation link. */
  welcome: (from: string, percent: number) => (from ? `${from} size ilk kitabınız için %${percent} indirim hediye ediyor` : `Size bir hediye: ilk kitabınızda %${percent} indirim`),
  welcomeNote: "İndirim sipariş sırasında otomatik uygulanır.",
};
