import type { ChapterDef } from "../types";

// Turkish edition: stable chapter keys, question order and tuple shape.

export const daughterinlawChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Sen geldiğin gün ailemizin sıcaklığı bir başka oldu.",
    questions: [
      [
        "Kendinizi tanıtın: Onun kayınvalidesi, kayınpederi, eşi ya da başka bir yakını mısınız? Bu kitabı neden yazmaya karar verdiniz?",
        "Bu kitabı neden yazıyorum?",
        "Birkaç sıcak cümleyle anlatın: Bu kitap düğünü, doğum günü ya da 8 Mart için mi? Yoksa yalnızca içinizden mi geldi?",
      ],
      ["Onu üç kelimeyle anlatır mısınız?", "Üç kelimeyle sen"],
      ["Ona nasıl seslenirsiniz? Bu adın veya lakabın hikâyesi nedir?", "Sana nasıl seslenirim?"],
      ["Ne zamandır ailenizin bir parçası? Birlikte geçen yıllar sizin için ne ifade ediyor?", "Birlikte geçen yıllar"],
    ],
  },
  {
    key: "arrival",
    title: "Ailemize katıldığın gün",
    epigraph: "Her aile birinin “merhaba”sıyla başlar.",
    questions: [
      ["Onu görmeden önce hakkında neler öğrenmiştiniz?", "Tanışmadan önce senin hakkında bildiklerim"],
      ["Nasıl ve ne zaman tanıştınız?", "Tanışmamız"],
      ["İlk karşılaşmanızda ne hissettiniz?", "O ilk duygu"],
      ["Ailede nasıl karşılandı? Kim ne dedi, kim onu nasıl karşıladı?", "Seni nasıl karşıladık?"],
      ["Düğün günü ya da evinizde geçirdiği ilk gün nasıl geçti?", "O gün"],
      ["Evinizde kendini nasıl hissetmesini istediniz?", "Hissetmeni istediğim şey"],
    ],
  },
  {
    key: "first",
    title: "İlk izlenimler",
    questions: [
      ["İlk haftalarda hangi yönü sizi şaşırttı?", "Beni şaşırtan şey"],
      ["İlk günlerde nasıldı? Çekingen mi, cesur mu, sessiz mi, neşeli mi?", "İlk günlerde sen"],
      ["İlk günlerden hangi sözleri veya davranışları aklınızda kaldı?", "İlk sözlerin ve davranışların"],
      ["Neler beklediğinizden farklı çıktı?", "Hayal ettiğim ve gerçekte olan"],
      ["Onu ne zaman sizden biri gibi hissettiniz?", "Bizden biri olduğun an"],
      ["O zaman ona söylemek isteyip de söyleyemediğiniz ne vardı?", "O gün söyleyemediklerim"],
    ],
  },
  {
    key: "you",
    title: "Seni anlatmak",
    epigraph: "İnsanı bazen en iyi küçük ayrıntılar anlatır.",
    questions: [
      ["En çok hangi özelliğine değer veriyorsunuz?", "Sende değer verdiğim şey"],
      ["Onda neye hayranlık duyuyorsunuz?", "Sende hayran olduğum şey"],
      ["Hangi alışkanlıklarını fark edip zamanla sevdiniz?", "Alışkanlıkların"],
      ["Neyi herkesten daha iyi yapar?", "En iyi yaptığın şey"],
      ["Misafirlerinize onu nasıl anlatırsınız?", "Başkalarına seni nasıl anlatırım?"],
      ["Hangi yönleri sizinkilerden farklı? Bu farklılık neden güzel?", "Farklı yanlarımız"],
    ],
  },
  {
    key: "together",
    title: "Ailemize kattıkların",
    questions: [
      ["Ailenize neler kattı?", "Evimize getirdiklerin"],
      ["Eşine, çocuklarına ve aile büyüklerine ilgisini nasıl gösterir?", "Özenin"],
      ["Onun hangi davranışını hiç unutmayacaksınız?", "Aklımda kalan bir davranışın"],
      ["O gelince evinizde ne değişti?", "Sen gelince değişenler"],
      ["En çok ihtiyaç duyduğunuz anda size nasıl yardım etti?", "Yanımızda durduğun an"],
      ["Torunlar, kardeşler, komşular onu en çok hangi yönleriyle sever?", "Neden seviliyorsun?"],
    ],
  },
  {
    key: "traditions",
    title: "Aile gelenekleri",
    epigraph: "Aileye katılan herkes, eski geleneklere kendi ışığını getirir.",
    questions: [
      ["Aile geleneklerinizden hangisini şimdiden kendisininmiş gibi benimsedi?", "Senin de benimsediğin gelenekler"],
      ["Kendi ailesinden hangi gelenekleri getirdi?", "Senin geleneklerin"],
      ["Misafirleri nasıl ağırlar, sofrayı nasıl kurar?", "Senin sofran"],
      ["Onunla birlikte katıldığınız hangi aile kutlaması aklınızda kaldı?", "Kutlamamız"],
      ["Ondan neler öğrendiniz?", "Senden öğrendiklerim"],
      ["Sonraki kuşaklara aktarması için hangi aile geleneğini ona emanet etmek istersiniz?", "Sana emanet etmek istediğim gelenek"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkür ederim",
    epigraph: "Vaktinde söylenen bir teşekkür, insanın içini yıllarca ısıtır.",
    questions: [
      ["Ona neler için teşekkür etmek istersiniz?", "Teşekkür ederim, çünkü…"],
      ["Uzun zamandır ona söylemek istediğiniz hangi sözler var?", "Söyleyemediklerim"],
      ["Hangi huyu ailenizin içini ısıtıyor?", "İçimizi ısıtan yanın"],
      ["Yanında geçirdiğiniz hangi anı hiç unutmayacaksınız?", "Aklımda kalan o an"],
      ["Bugün aileniz için ne ifade ediyor?", "Bizim için anlamın"],
      ["Onun için tek bir şey yapabilseydiniz bu ne olurdu?", "Senin için yapacağım şey"],
    ],
  },
  {
    key: "wishes",
    title: "Dilekler ve bir mektup",
    epigraph: "Güzel sözler, yıllarca saklanan bir armağandır.",
    questions: [
      ["Onun hayatı ve ailesi için neler diliyorsunuz?", "Dileklerim"],
      ["Her zaman neyi bilmesini istersiniz?", "Bilmeni isterim ki…"],
      ["Onun ve birlikte oluşturduğunuz ailenin geleceği için neler hayal ediyorsunuz?", "Bize dair hayallerim"],
      ["Ona neyin sözünü vermek istersiniz?", "Sana sözüm"],
      ["Ona içinizden geldiği gibi bir mektup yazın.", "Sana bir mektup"],
    ],
  },
];
