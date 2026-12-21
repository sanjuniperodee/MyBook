import type { answerFile as ru } from "../ru/answer-file";

/** The page of your own video or audio from the book — opened by the QR code in the book (/v/<token>). */
export const answerFile: typeof ru = {
  meta: { video: "Kitaptaki video", audio: "Kitaptaki ses kaydı" },
  fromBook: (title: string) => (title ? `“${title}” kitabından` : "Bir anı kitabından"),
  processing: "Dosya hazırlanıyor. Bu işlem genellikle birkaç dakika sürer. Biraz sonra yeniden kontrol edin.",
  failed: "Dosyayı işleyemedik. Kitabın yazarı dosyayı yeniden yükleyebilir.",
  refresh: "Sayfayı yenile",
  download: "İndir",
  noPlayer: "Tarayıcınız bu dosyayı oynatamıyor. Dosyayı indirerek açabilirsiniz.",
  madeWith: "MyBooks ile hazırlanmış bir anı kitabı",
  about: "Böyle bir kitap nasıl hazırlanır?",
};
