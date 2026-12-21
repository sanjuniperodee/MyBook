import type { ChapterDef } from "../types";

// A book for Mum and Dad together — from their child. The recipient is plural, so no [..|..] markers are needed;
// the recipient’s gender plays no part in the text. Chapter keys and question counts are identical to the Russian original.
// Chapter keys must not be changed after launch: language switching, analytics and the CRM rely on them.

export const parentsChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Sahip olduğum her şeyin başında ikiniz varsınız.",
    questions: [
      [
        "Biraz kendini tanıtır mısın? Anne baban için bu kitabı yazmaya nasıl karar verdin?",
        "Bu kitabı neden yazıyorum?",
        "Kim olduğunu, bu kitabı hangi vesileyle yazdığını ve onlara ne söylemek istediğini içinden geldiği gibi anlat.",
      ],
      ["Anne babanı üç kelimeyle nasıl anlatırsın?", "Üç kelimeyle siz"],
      ["Onlara nasıl seslenirsin: Anne, baba; ana, äke; anneciğim, babacığım? Bu hitaplara nasıl alıştın?", "Size nasıl seslenirim?"],
      ["Kaç çocukları ve torunları var? Bizi onlarla tanıştırır mısın?", "Çocuklarınız ve torunlarınız"],
      ["Sen çocukken ailen nasıldı?", "O zamanki ailemiz"],
    ],
  },
  {
    key: "home",
    title: "Evimiz",
    epigraph: "Yuva, ikinizin birlikte kurduğu şeydi.",
    questions: [
      ["Çocukluğundaki eviniz nasıldı? Neredeydi, odan neye benzerdi?", "Bizim evimiz"],
      ["Evinizin kendine has bir kokusu var mıydı? Hangi sesler, eşyalar ve kokular aklında kaldı?", "Çocukluğumun kokuları"],
      ["Bayram günleri sofraya neler gelirdi? Peki, sıradan bir günde?", "Sofranız"],
      ["Anne baban ev işlerini nasıl bölüşürdü? Kim neyi üstlenirdi?", "Evde iş bölümü"],
      ["Evinizdeki en önemli kural neydi?", "Evimizin ilk kuralı"],
      ["Evin ya da bahçenin en çok hangi köşesini severdin?", "En sevdiğim köşe"],
    ],
  },
  {
    key: "story",
    title: "Hikâyeniz",
    questions: [
      ["Annenle baban nerede, ne zaman doğmuşlar? Çocuklukları hakkında neler biliyorsun?", "Her şeyin başladığı yer"],
      ["Nasıl tanışmış, birlikte olmaya nasıl karar vermişler?", "Tanışmanız"],
      ["Küçükken ne olmak isterlermiş? Yaptıkları işi nasıl seçmişler?", "Mesleğe giden yolunuz"],
      ["Birlikte hangi zor zamanları atlatmışlar?", "Birlikte aştığınız zorluklar"],
      ["Aldıkları hangi karar ailenizin hayatını değiştirdi?", "Hayatınızı değiştiren karar"],
      ["Gençliklerinden anlattıkları en sevdiğin hikâye hangisi?", "Gençliğinizden bir hikâye"],
      ["Hangi davranışlarına hayranlık duyuyorsun?", "Sizde hayran olduğum şeyler"],
    ],
  },
  {
    key: "you",
    title: "Benim gözümden siz",
    questions: [
      ["Nasıl huyları var? Hangi yönleri birbirinden farklı?", "Sizi siz yapan"],
      ["Hangisi daha katı, hangisi daha yumuşak huyluydu? Bunu nasıl anlardın?", "Biri daha katı, diğeri daha yumuşak"],
      ["Sık söyledikleri hangi sözler, deyimler ve şakalar aklında?", "Dilinizden düşmeyen sözler"],
      ["Hangi alışkanlıklarını düşününce için ısınıyor?", "O alışkanlığınız"],
      ["Her birinin en çok hangi yönüne değer veriyorsun?", "Sizde değer verdiğim şeyler"],
      ["İkisiyle birden ne zaman gurur duydun?", "Sizinle gurur duyduğum an"],
    ],
  },
  {
    key: "lessons",
    title: "Bana öğrettikleriniz",
    epigraph: "Öğütleriniz bugün bile kulağımda.",
    questions: [
      ["Sana neyi bizzat göstererek öğrettiler? Yemek yapmayı, bir şeyleri onarmayı, hesap yapmayı ya da araba kullanmayı mı?", "Bana öğrettikleriniz"],
      ["Verdikleri hangi öğüt hâlâ aklında?", "Öğüdünüz"],
      ["Canın acıdığında ya da üzüldüğünde seni nasıl teselli ederlerdi?", "Beni teselli ettiğinizde"],
      ["Seni nasıl şımartırlardı? Başkalarının izin vermediği neleri yapmana izin verirlerdi?", "Bir tek sizinle"],
      ["Ailenizde para, iş ve okul hakkında nasıl konuşulurdu?", "Para ve okul üzerine"],
      ["Onlardan öğrendiklerinden hangilerini kendi çocuklarına aktardın?", "Çocuklarıma aktaracaklarım"],
    ],
  },
  {
    key: "family",
    title: "Ailemiz",
    questions: [
      ["Ailenizde hangi gelenekler anne baban sayesinde yaşatılıyor?", "Yaşattığınız gelenekler"],
      ["Aile kutlamalarından en iyi hangisini hatırlıyorsun?", "O unutulmaz kutlama"],
      ["Mezuniyet, düğün ya da bir çocuğun doğumu gibi önemli anlarda sana nasıl hayır duaları ettiler?", "Hayır duanız"],
      ["Ailenizin geçmişi, atalarınız ve nereden geldiğiniz hakkında neler anlattılar?", "Nereden geldik?"],
      ["Kendi anne babalarına nasıl bakarlardı?", "Büyükleri gözetmek"],
      ["Onlarla yaşadığın en komik olay neydi?", "En komik hikâye"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkür",
    questions: [
      ["Anne babana neler için minnettarsın?", "Size teşekkür ederim, çünkü…"],
      ["Onlara söylemek isteyip de hiç söyleyemediğin ne var?", "Söyleyemediklerim"],
      ["Onlar için ne dilersin?", "Dileklerim"],
      ["Onlara nasıl bir söz vermek istersin?", "Sözüm"],
      ["Onları neden seviyorsun? İçinden geçenleri tek tek say.", "Sizi neden seviyorum?"],
      ["Anne babana yüreğinden geçenleri anlatan bir mektup yazar mısın?", "Size mektup"],
    ],
  },
];
