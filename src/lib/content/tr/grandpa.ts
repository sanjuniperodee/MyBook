import type { ChapterDef } from "../types";

// A book for Grandpa, from a grandson or granddaughter. The recipient is always male, so no recipient markers are needed.
// Chapter keys must not change after launch: language switching, analytics and the CRM depend on them.

export const grandpaChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Dedemin elleri, güvenle tutunduğum eller.",
    questions: [
      [
        "Biraz kendini tanıtır mısın? Onun torunu musun, yoksa torununun çocuğu mu? Bu kitabı yazmaya nasıl karar verdin?",
        "Bu kitabı neden yazıyorum?",
        "Bir iki cümleyle anlat: Bu kitabı özel bir yaş günü için mi yazıyorsun, yoksa içinden geldiği için mi?",
      ],
      ["Dedeni üç kelimeyle nasıl anlatırsın?", "Üç kelimeyle sen"],
      ["Ona nasıl seslenirsin: Dede, dedeciğim, ata, atay? Neden bu hitabı kullanırsın?", "Sana nasıl seslenirim?"],
      ["Kaç torunu var? Torunlarının da çocukları var mı? Bizi onlarla tanıştırır mısın?", "Torunların"],
    ],
  },
  {
    key: "home",
    title: "Dedemin evi",
    epigraph: "Talaş, benzin ve ekmek kokardı.",
    questions: [
      ["Sen çocukken onun evi nasıldı?", "Evin"],
      ["Dedenin evi, garajı ya da atölyesi nasıl kokardı?", "Çocukluğumun kokuları"],
      ["Eliyle neler yapardı? Evde hangi eşyalarda onun emeği vardı?", "Kendi ellerinle"],
      ["Onunla en çok nerede oturmayı severdin: Bahçede mi, mutfakta mı, arabada mı?", "Bizim köşelerimiz"],
      ["Bayramlar ya da hafta sonları dedende nasıl geçerdi?", "Senin evinde bayramlar"],
      ["Neler pişirirdi? Birlikte neler yapardınız?", "Seninle birlikte"],
    ],
  },
  {
    key: "work",
    title: "Ustalığın",
    epigraph: "Ellerinle yaptıkların bizden sonra da kalacak.",
    questions: [
      ["Ne iş yapardı? Çalışma hayatında neyle gurur duyuyor?", "İşin"],
      ["Kullandığı hangi aletleri ve eşyaları hatırlıyorsun?", "Aletlerin"],
      ["Sana ne öğretti? Çekiç tutmayı, bozulanı onarmayı, araba kullanmayı ya da hesap yapmayı mı?", "Bana öğrettiklerin"],
      ["İş veya para hakkında verdiği hangi öğüt aklında?", "İşe dair öğütlerin"],
      ["Ona yol gösteren, örnek aldığı bir ustası var mıydı?", "Ustan"],
      ["Hangi iş günü ya da davranışı aklından hiç çıkmadı?", "Unutamadığım bir gün"],
    ],
  },
  {
    key: "life",
    title: "Hayatın",
    questions: [
      ["Çocukluğu ve anne babası hakkında neler biliyorsun?", "Çocukluğun"],
      ["Büyükannenle nasıl tanışmışlar?", "Sen ve büyükannem"],
      ["Hangi zor zamanları yaşamış?", "Yaşadığın zorluklar"],
      ["Hayatından en çok hangi hikâyeyi anlatmayı sever?", "En sevdiğin hikâye"],
      ["Fotoğraflarından ve anlatılanlardan tanıdığın kadarıyla gençliğinde nasıl biriymiş?", "Gençliğinde sen"],
      ["Askerlik yapmış mı, ülkenin farklı yerlerini gezmiş mi? Sana neler anlattı?", "Geçtiğin yollar"],
      ["Hangi davranışlarına hayranlık duyuyorsun?", "Sende hayran olduğum şeyler"],
    ],
  },
  {
    key: "you",
    title: "Benim gözümden sen",
    questions: [
      ["Nasıl bir huyu var? Onu herkesten ayıran nedir?", "Seni sen yapan"],
      ["Sık tekrarladığı hangi sözler, kendine özgü laflar ve şakalar aklında?", "Dilinden düşmeyen sözler"],
      ["Hangi alışkanlığını düşündüğünde gülümser, belki de kahkaha atarsın?", "O alışkanlığın"],
      ["Bugünlerde en çok neyle uğraşmayı seviyor: Balık tutmakla mı, bahçesiyle mi, arabasıyla mı, futbolla mı?", "Merakların"],
      ["Onun en çok hangi yönüne değer veriyorsun?", "Sende değer verdiğim şeyler"],
      ["Ne zaman onunla gurur duydun?", "Seninle gurur duyduğum an"],
    ],
  },
  {
    key: "family",
    title: "Ailemiz",
    questions: [
      ["Ailenizde hangi gelenekler deden sayesinde yaşatılıyor?", "Yaşattığın gelenekler"],
      ["Onunla geçirdiğiniz aile kutlamalarından en iyi hangisini hatırlıyorsun?", "O unutulmaz kutlama"],
      ["Önemli anlarda nasıl hayır duaları eder, sizi hangi sözlerle uğurlardı?", "Hayır duan"],
      ["Ailenizin geçmişi, atalarınız ve nereden geldiğiniz hakkında neler anlatırdı?", "Nereden geldik?"],
      ["Dedenin başına gelen en komik olay neydi?", "En komik hikâye"],
    ],
  },
  {
    key: "wisdom",
    title: "Bilgeliğin",
    questions: [
      ["Verdiği hangi öğüt hâlâ aklında?", "Öğüdün"],
      ["Sözünde durmak, onur ve aile hakkında neler söyler?", "Sence onur"],
      ["Onun hayatından ne öğrendin?", "Hayatının bana öğrettikleri"],
      ["Ondan öğrendiklerinden hangilerini kendi çocuklarına aktarmak istersin?", "Çocuklarıma aktaracaklarım"],
      ["Ona hâlâ ne sormak istiyorsun?", "Sana sormak istediğim"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkür",
    questions: [
      ["Dedene neler için minnettarsın?", "Sana teşekkür ederim, çünkü…"],
      ["Ona söylemek isteyip de hiç söyleyemediğin ne var?", "Söyleyemediklerim"],
      ["Onun için ne dilersin?", "Dileklerim"],
      ["Ona nasıl bir söz vermek istersin?", "Sözüm"],
      ["Onu neden seviyorsun? İçinden geçenleri tek tek say.", "Seni neden seviyorum?"],
      ["Dedene yüreğinden geçenleri anlatan bir mektup yazar mısın?", "Sana mektup"],
    ],
  },
];
