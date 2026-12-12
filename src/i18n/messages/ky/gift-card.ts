import type { gift as ru } from "../ru/gift";

export const card: typeof ru.card = {
  brandLine: (brand: string) => `${brand} · белек сертификаты`,
  title: "Эң маанилүү нерсе тууралуу китеп",
  recipient: "Алуучу",
  book: "Китеп",
  amount: (price: string) => `${price} суммасына`,
  code: "КОД",
  howTo: (host: string) => `Кантип колдонуу керек: ${host}/ky/redeem баракчасын ачып, кодду киргизиңиз да китеп жазыңыз — суроолорго жооп берип, сүрөт кошуп, мукаба тандаңыз. Сертификат буйрутма берүүдө колдонулат.`,
  footer: (n: number, until: string) => `№ ${n} · ${until} чейин жарактуу`,
  docTitle: (brand: string) => `${brand} белек сертификаты`,
  filename: (n: number) => `mybooks-sertifikat-${n}.pdf`,
};
