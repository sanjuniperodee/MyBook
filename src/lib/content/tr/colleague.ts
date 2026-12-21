import type { ChapterDef } from "../types";

// Turkish edition: stable chapter keys, question order and tuple shape.

export const colleagueChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Ömrümüzün yarısı, birlikte çalıştığımız insanların yanında geçer.",
    questions: [
      [
        "Kendinizi tanıtın: Aynı bölümde mi çalışıyorsunuz, yan masada mı oturuyorsunuz, yoksa bütün ekip adına mı yazıyorsunuz? Bu kitabı yazmaya nasıl karar verdiniz?",
        "Bu kitap neden yazıldı?",
        "Birkaç sıcak cümleyle anlatın: Bu kitap doğum günü, yıl dönümü, tatile çıkış, yeni bir iş, terfi ya da meslek günü için mi?",
      ],
      ["İş arkadaşınızı üç kelimeyle anlatır mısınız?", "Üç kelimeyle sen"],
      ["Ona nasıl seslenirsiniz? Ekipte kullanılan bir lakabı var mı?", "Sana nasıl sesleniyoruz?"],
      ["Nerede, hangi görevde çalışıyor? Kaç yıldır aynı ekiptesiniz?", "Görevin ve birlikte geçen yıllar"],
    ],
  },
  {
    key: "meet",
    title: "Nasıl tanıştık?",
    questions: [
      ["Onu ilk kez nerede gördünüz: ofiste mi, ekip sohbetinde mi?", "İlk karşılaşmamız"],
      ["Size nasıl bir ilk izlenim bıraktı?", "İlk izlenimim"],
      ["Tanışmadan önce onun hakkında size neler anlatılmıştı?", "Seni tanımadan önce duyduklarım"],
      ["İlk kez ne zaman birlikte çalıştınız? Üstlendiğiniz iş neydi?", "İlk ortak işimiz"],
      ["Onunla gönül rahatlığıyla çalışabileceğinizi ilk ne zaman anladınız?", "Sana güvenebileceğimi anladığım an"],
      ["O aranıza katılınca ekipte neler değişti?", "Sen gelince değişenler"],
    ],
  },
  {
    key: "work",
    title: "İşte yan yana",
    epigraph: "Yanınızda güvenebileceğiniz biri varsa en zor iş bile kolaylaşır.",
    questions: [
      ["Onun yanında sıradan bir iş günü nasıl geçer?", "Sıradan bir günümüz"],
      ["Ekipte hangi işi herkesten daha iyi yapıyor?", "En güçlü yönün"],
      ["Birlikte hangi işi çözdünüz? Sonuç ne oldu?", "Birlikte çözdüğümüz iş"],
      ["Teslim tarihi yaklaşınca nasıl çalışır? Önceden mi bitirir, son dakikaya mı bırakır, yoksa duruma göre mi ilerler?", "Sen ve teslim tarihleri"],
      ["Çalışma biçiminin en sevdiğiniz yanı ne?", "Çalışma tarzın"],
      ["Hangi kararı veya fikri sizi beklenmedik biçimde sevindirdi?", "Aklımda kalan bir fikrin"],
      ["Bildiklerini nasıl paylaşır, yeni başlayanlara nasıl destek olur?", "Yardım ederken"],
    ],
  },
  {
    key: "you",
    title: "Seni anlatmak",
    questions: [
      ["Nasıl bir iş arkadaşı? Onu başkalarından ayıran şey ne?", "Nasıl bir iş arkadaşısın?"],
      ["Bir insan olarak onda en çok neye değer veriyorsunuz?", "Sende değer verdiğim şey"],
      ["Nasıl bir mizah anlayışı var? Hangi esprisini bütün ekip hatırlıyor?", "Mizah anlayışın"],
      ["Ofiste ne içmeyi sever? Çayın yanına ne getirir?", "Çayın, kahven"],
      ["Bütün ekip onun hangi alışkanlıklarını veya sık kullandığı sözleri bilir?", "Alışkanlıkların"],
      ["İş dışında nasıl biri? Öğle aralarında hangi meraklarını keşfettiniz?", "İş dışında sevdiklerin"],
    ],
  },
  {
    key: "moments",
    title: "Hikâyelerimiz",
    epigraph: "Sıradan günlerden geriye böyle hikâyeler kalır.",
    questions: [
      ["Hangi iş gününü hatırlayınca gülümsüyorsunuz?", "Aklımda kalan gün"],
      ["Hangi ofis eğlencesi, gezi veya kutlama aklınızda kaldı?", "Kutlamamız"],
      ["Onun ya da ikinizin başına gelen komik bir olayı anlatır mısınız?", "Gülümseten bir hikâye"],
      ["Çay içerken veya molada yaptığınız hangi sohbeti en iyi hatırlıyorsunuz?", "Unutamadığım sohbetimiz"],
      ["Ekipçe ofis dışında neler yaptınız?", "Ofis dışında"],
      ["Yalnızca sizin ekibin anlayacağı şaka, esprili görsel veya söz hangisi?", "Aramızdaki şakalar"],
    ],
  },
  {
    key: "hard",
    title: "Zor günler",
    questions: [
      ["İşte birlikte geçirdiğiniz en zor dönem hangisiydi? O günlerde nasıl davrandı?", "Zorlu bir dönem"],
      ["Sizin veya bütün ekibin imdadına ne zaman yetişti?", "İmdadımıza yetiştiğin an"],
      ["Kendi hatalarını ve başkalarının hatalarını nasıl karşılar?", "Hatalara yaklaşımın"],
      ["Zorlandığınızda size nasıl destek oldu?", "Desteğin"],
      ["Verdiği hangi öğüt aklınızda kaldı?", "Unutmadığım bir öğüdün"],
    ],
  },
  {
    key: "lessons",
    title: "Senden öğrendiklerim",
    questions: [
      ["İşte ondan neler öğrendiniz?", "Senden öğrendiklerim"],
      ["Ondan size hangi alışkanlık, yaklaşım veya söz geçti?", "Senden bana geçenler"],
      ["Birbirinizden hangi yönlerden farklısınız? Bu fark ekibe ne katıyor?", "Farklı yanlarımız"],
      ["Onun yanında çalışmak işe bakışınızı nasıl değiştirdi?", "Beni nasıl değiştirdin?"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkürler ve dilekler",
    epigraph: "İş telaşında bir teşekkür bazen yazılmadan kalır. Burada söyleyelim.",
    questions: [
      ["Ona neler için teşekkür etmek istersiniz?", "Teşekkür ederim, çünkü…"],
      ["İşin koşuşturmasında ona söylemeye bir türlü fırsat bulamadığınız ne var?", "Söyleyemediklerim"],
      ["İşinde ve hayatında onun için neler diliyorsunuz?", "Dileklerim"],
      ["Kendiniz ve ekibiniz adına ona hangi sözü vermek istersiniz?", "Sana sözüm"],
      ["Ona içinizden geldiği gibi bir mektup yazın.", "Sana bir mektup"],
    ],
  },
];
