import type { Locale } from "@/i18n/config";

/** Что менеджер может отправить клиенту из чата одной кнопкой. */
export interface ChatOffers {
  order: { number: number } | null;
  book: { title: string } | null;
  maxDiscount: number;
}

export type OfferRequest = { kind: "order" } | { kind: "book" } | { kind: "discount"; percent: number; hours: number };

export const DISCOUNT_HOURS = [24, 48, 72, 168];
/** Потолок скидки из настроек, но не больше 50%. */
export const discountCap = (setting: number) => Math.min(MAX_CHAT_DISCOUNT, Math.max(0, setting || 0));

/** Промокод из чата — не больше 50 %: лимита скидки в CRM нет (с 04.12), это потолок самого промокода. */
export const MAX_CHAT_DISCOUNT = 50;

/** Тексты — на языке клиента (из его профиля на сайте). */
export const offerTexts = {
  ru: {
    order: (n: number, url: string) => `Ваш заказ №${n}: ${url}\nТам можно оплатить и следить за статусом.`,
    book: (title: string, url: string) => `Ваша книга «${title}» — продолжить можно здесь: ${url}`,
    discount: (p: number, code: string, until: string, url: string) => `Дарим персональную скидку ${p}% — промокод ${code}, действует до ${until}. Скидка применится сама по ссылке: ${url}`,
  },
  kk: {
    order: (n: number, url: string) => `Сіздің №${n} тапсырысыңыз: ${url}\nСол жерден төлеп, мәртебесін қадағалай аласыз.`,
    book: (title: string, url: string) => `«${title}» кітабыңызды осы жерден жалғастыра аласыз: ${url}`,
    discount: (p: number, code: string, until: string, url: string) => `Сізге жеке ${p}% жеңілдік — ${code} промокоды, жарамдылық мерзімі — ${until}. Сілтеме арқылы жеңілдік өзі қосылады: ${url}`,
  },
  ky: {
    order: (n: number, url: string) => `Сиздин №${n} буйрутмаңыз: ${url}\nОшол жерден төлөп, абалын көзөмөлдөй аласыз.`,
    book: (title: string, url: string) => `«${title}» китебиңизди ушул жерден улантсаңыз болот: ${url}`,
    discount: (p: number, code: string, until: string, url: string) => `Сизге жеке ${p}% арзандатуу — ${code} промокоду, ${until} чейин жарактуу. Шилтеме аркылуу арзандатуу өзү кошулат: ${url}`,
  },
  uz: {
    order: (n: number, url: string) => `Sizning №${n} buyurtmangiz: ${url}\nO‘sha yerda to‘lash va holatini kuzatish mumkin.`,
    book: (title: string, url: string) => `«${title}» kitobingizni shu yerda davom ettirishingiz mumkin: ${url}`,
    discount: (p: number, code: string, until: string, url: string) => `Sizga shaxsiy ${p}% chegirma — ${code} promokodi, amal qilish muddati — ${until}. Havola orqali chegirma o‘zi qo‘shiladi: ${url}`,
  },
  tr: {
    order: (n: number, url: string) => `Siparişiniz (#${n}): ${url}\nBuradan ödeme yapabilir ve siparişinizin durumunu takip edebilirsiniz.`,
    book: (title: string, url: string) => `“${title}” adlı kitabınıza buradan devam edebilirsiniz: ${url}`,
    discount: (p: number, code: string, until: string, url: string) => `Size özel %${p} indirim: ${code} kodu ${until} tarihine kadar geçerlidir. Bu bağlantıyla indirim otomatik uygulanır: ${url}`,
  },
  en: {
    order: (n: number, url: string) => `Your order №${n}: ${url}\nThere you can pay and follow its status.`,
    book: (title: string, url: string) => `You can continue your book “${title}” here: ${url}`,
    discount: (p: number, code: string, until: string, url: string) => `A personal ${p}% discount for you — promo code ${code}, valid until ${until}. The discount applies automatically via the link: ${url}`,
  },
} satisfies Record<Locale, unknown>;
