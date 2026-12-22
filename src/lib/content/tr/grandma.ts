import type { ChapterDef } from "../types";

// A book for Grandma, from a grandson or granddaughter. The recipient is always female, so no recipient markers are needed.
// Chapter keys and the number of questions match the Russian source.

export const grandmaChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Büyükannenin evi, seni her zaman birinin beklediği yerdir.",
    questions: [
      [
        "Biraz kendini tanıtır mısın? Onun torunu musun, yoksa torununun çocuğu mu? Bu kitabı yazmaya nasıl karar verdin?",
        "Bu kitabı neden yazıyorum?",
        "Bir iki cümleyle anlat: Bu kitabı özel bir yaş günü için mi, 8 Mart için mi, yoksa içinden geldiği için mi yazıyorsun?",
      ],
      ["Büyükanneni üç kelimeyle nasıl anlatırsın?", "Üç kelimeyle sen"],
      ["Ona nasıl seslenirsin: Anneanne, babaanne, nine, äje, apa? Neden bu hitabı kullanırsın?", "Sana nasıl seslenirim?"],
      ["Kaç torunu var? Torunlarının da çocukları var mı? Bizi onlarla tanıştırır mısın?", "Torunların"],
    ],
  },
  {
    key: "home",
    title: "Büyükannemin evi",
    questions: [
      ["Sen çocukken onun evi nasıldı?", "Evin"],
      ["Büyükannenin evi nasıl kokardı? Aklında hangi sesler, kokular ve eşyalar kaldı?", "Çocukluğumun kokuları"],
      ["Misafir gelince büyükannenin sofrasına neler konurdu?", "Sofran"],
      ["Hangi yemeği tadar tatmaz onun yaptığını anlarsın? Tarifini biliyor musun?", "Senin ellerinden çıkan o yemek"],
      ["Evinin ya da bahçesinin en çok hangi köşesini severdin?", "En sevdiğim köşe"],
      ["Bayramlar ya da hafta sonları büyükannende nasıl geçerdi?", "Senin evinde bayramlar"],
    ],
  },
  {
    key: "care",
    title: "Şefkatin",
    questions: [
      ["Sen çocukken sana nasıl bakardı?", "Bana nasıl baktın?"],
      ["Ondan hangi masalları, şarkıları veya ninnileri duydun?", "Masalların"],
      ["Yanına alıp sana ne öğretti? Yemek yapmayı, dikiş dikmeyi, bir şeyler ekmeyi, saymayı mı?", "Bana öğrettiklerin"],
      ["Canın acıdığında ya da üzüldüğünde seni nasıl teselli ederdi?", "Beni teselli ettiğinde"],
      ["Seni nasıl şımartırdı? Annenle babanın izin vermeyip de onun izin verdiği ne vardı?", "Bir tek büyükannemde"],
      ["Hiç kızar mıydı? Kızdığında ne yapardı?", "Kızdığın zaman"],
    ],
  },
  {
    key: "life",
    title: "Hayatın",
    questions: [
      ["Çocukluğu ve anne babası hakkında neler biliyorsun?", "Çocukluğun"],
      ["Dedenle nasıl tanışmışlar?", "Sen ve dedem"],
      ["Ne iş yapardı? Çalışma hayatında neyle gurur duyuyor?", "İşin"],
      ["Hangi zor zamanları yaşamış?", "Yaşadığın zorluklar"],
      ["Hayatından en çok hangi hikâyeyi anlatmayı sever?", "En sevdiğin hikâye"],
      ["Fotoğraflarından ve anlatılanlardan tanıdığın kadarıyla gençliğinde nasıl biriymiş?", "Gençliğinde sen"],
      ["Hangi davranışlarına hayranlık duyuyorsun?", "Sende hayran olduğum şeyler"],
    ],
  },
  {
    key: "you",
    title: "Benim gözümden sen",
    questions: [
      ["Nasıl bir huyu var? Onu herkesten ayıran nedir?", "Seni sen yapan"],
      ["Sık söylediği hangi sözler, atasözleri ya da deyimler aklında?", "Dilinden düşmeyen sözler"],
      ["Hangi alışkanlığını düşündüğünde sevgiyle gülümsersin?", "O alışkanlığın"],
      ["Bugünlerde en çok neyle uğraşmayı seviyor?", "Merakların"],
      ["Onun en çok hangi yönüne değer veriyorsun?", "Sende değer verdiğim şeyler"],
      ["Ne zaman onunla gurur duydun?", "Seninle gurur duyduğum an"],
    ],
  },
  {
    key: "family",
    title: "Ailemiz",
    questions: [
      ["Ailenizde hangi gelenekler büyükannen sayesinde yaşatılıyor?", "Yaşattığın gelenekler"],
      ["Onun evindeki aile kutlamalarından en iyi hangisini hatırlıyorsun?", "O unutulmaz kutlama"],
      ["Önemli anlarda nasıl hayır duaları eder, sizi hangi sözlerle uğurlardı?", "Hayır duan"],
      ["Ailenizin geçmişi, atalarınız ve nereden geldiğiniz hakkında neler anlatırdı?", "Nereden geldik?"],
      ["Büyükannenin başına gelen en komik olay neydi?", "En komik hikâye"],
    ],
  },
  {
    key: "wisdom",
    title: "Bilgeliğin",
    questions: [
      ["Verdiği hangi öğüt hâlâ aklında?", "Öğüdün"],
      ["Sevgi ve aile hakkında neler söyler?", "Sence sevgi"],
      ["Onun hayatından ne öğrendin?", "Hayatının bana öğrettikleri"],
      ["Ondan öğrendiklerinden hangilerini kendi çocuklarına aktarmak istersin?", "Çocuklarıma aktaracaklarım"],
      ["Ona hâlâ ne sormak istiyorsun?", "Sana sormak istediğim"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkür",
    questions: [
      ["Büyükannene neler için minnettarsın?", "Sana teşekkür ederim, çünkü…"],
      ["Ona söylemek isteyip de hiç söyleyemediğin ne var?", "Söyleyemediklerim"],
      ["Onun için ne dilersin?", "Dileklerim"],
      ["Ona nasıl bir söz vermek istersin?", "Sözüm"],
      ["Onu neden seviyorsun? İçinden geçenleri tek tek say.", "Seni neden seviyorum?"],
      ["Büyükannene yüreğinden geçenleri anlatan bir mektup yazar mısın?", "Sana mektup"],
    ],
  },
];
