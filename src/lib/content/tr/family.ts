import type { ChapterDef } from "../types";

// A book for the family — from one of its members. The recipient is the whole family, so no [..|..] markers are needed.
// Chapter keys and question counts are identical to the Russian original.
// Chapter keys must not be changed after launch: language switching, analytics and the CRM rely on them.

export const familyChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Aile, yola çıktığımız yer, sırtımızı yasladığımız dayanaktır.",
    questions: [
      [
        "Biraz kendini tanıtır mısın? Ailen hakkında bir kitap yazmaya nasıl karar verdin?",
        "Bu kitabı neden yazıyorum?",
        "Kim olduğunu, bu kitabı hangi vesileyle yazdığını ve neleri hatırlamak istediğini içinden geldiği gibi anlat.",
      ],
      ["Aileni üç kelimeyle anlatsan hangilerini seçerdin?", "Üç kelimeyle biz"],
      ["Anne babalar, çocuklar, nineler, dedeler… Ailenizde kaç kişisiniz? Bizi herkesle tanıştırır mısın?", "Ailede kim kimdir?"],
      ["Evde birbirinize nasıl seslenirsiniz? Bu takma adlar nereden geliyor?", "Birbirimize taktığımız adlar"],
    ],
  },
  {
    key: "roots",
    title: "Köklerimiz",
    epigraph: "Ağacı kökleri ayakta tutar, insanı geçmişi.",
    questions: [
      ["Ailenin kökleri nerede? Nereyi memleketin sayarsın?", "Nereden geldik?"],
      ["Anneannenin, babaannenin ve dedelerinin anne babaları hakkında neler biliyorsun?", "Bizden önceki kuşaklar"],
      ["Soyadınız nereden geliyor, bir anlamı var mı?", "Soyadımız"],
      ["Ailende kuşaktan kuşağa anlatılan hangi hikâyeler var?", "Aile hikâyelerimiz"],
      ["Ailen bugün yaşadığı yere nasıl gelmiş?", "Buraya nasıl geldik?"],
      ["Hangi akrabalarını anarken için ısınıyor?", "Adını sevgiyle andıklarım"],
    ],
  },
  {
    key: "home",
    title: "Evimiz",
    epigraph: "Evi yuva yapan duvarları değil, içindeki insanlardır.",
    questions: [
      ["Büyüdüğün ev nasıldı? Neredeydi, odan neye benzerdi?", "Bizim evimiz"],
      ["Evinizin kendine has bir kokusu var mıydı? Hangi sesler, eşyalar ve kokular aklında kaldı?", "Çocukluğumun kokuları"],
      ["Sıradan bir günde aile sofranız nasıldı? Ya bayramlarda?", "Soframız"],
      ["Evinizdeki en önemli kural neydi?", "Evimizin ilk kuralı"],
      ["Ev işlerinden, kutlamalardan, bütçeden kim sorumluydu?", "Evde iş bölümü"],
      ["Evin ya da bahçenin en çok hangi köşesini severdin?", "En sevdiğim köşe"],
    ],
  },
  {
    key: "traditions",
    title: "Geleneklerimiz ve bayramlarımız",
    epigraph: "Gelenekler, tekrar tekrar yaşattığımız anılardır.",
    questions: [
      ["Aileniz hangi bayramları ve özel günleri hiç atlamaz?", "Özel günlerimiz"],
      ["Nevruz’u ya da senin için ayrı bir yeri olan başka bir bayramı nasıl kutlarsınız?", "En sevdiğimiz bayram"],
      ["Aile sofranızdan hangi yemek eksik olmaz? O yemeğin tarifini en iyi kim bilir?", "Aile soframız"],
      ["Aileniz hangi âdetleri yaşatıyor?", "Âdetlerimiz"],
      ["Evinize misafir geldiğinde onu nasıl karşılarsınız?", "Evimizde misafir"],
      ["Ailenizin hangi geleneklerini sürdürmek istiyorsun?", "Yaşatmak istediklerimiz"],
    ],
  },
  {
    key: "people",
    title: "Sevdiklerimiz",
    questions: [
      ["Sence ailenin kalbi kim? Neden?", "Ailemizin kalbi"],
      ["Aile albümündeki hangi fotoğrafların yeri ayrı?", "En kıymetli fotoğraflar"],
      ["Ailenizde kimin elinden ne gelir? Güzel yemek yapan, bozulanı onaran, herkesin gönlünü alan kim?", "Marifetli eller"],
      ["Kardeşlerin nasıl insanlar? Birlikte nasıl büyüdünüz?", "Birlikte büyürken"],
      ["Ailende kime, hangi yönünle benziyorsun?", "Ortak yanlarımız"],
      ["Ailenizden artık aranızda olmayan kimler var? Onlarla ilgili neler hatırlıyorsun?", "Özlemle andıklarımız"],
      ["Aileniz en çok neyle gurur duyuyor?", "Gurur kaynağımız"],
    ],
  },
  {
    key: "lessons",
    title: "Ailemden öğrendiklerim",
    questions: [
      ["Aile büyüklerin sana sözlerinden çok davranışlarıyla neler öğretti?", "Büyüklerimden öğrendiklerim"],
      ["Ailenden duyduğun hangi öğüt hâlâ aklında?", "Aileden bir öğüt"],
      ["Ailende onur ve sözünde durmak hakkında neler söylenir?", "Onur ve verilen söz"],
      ["Ailenizde para ve iş üzerine nasıl konuşulur?", "Para ve çalışma hayatı"],
      ["Zor anlarda birbirinize nasıl destek olursunuz?", "Yaslanacak bir omuz"],
      ["Bunlardan hangilerini kendi çocuklarına aktarmak istersin?", "Çocuklarıma aktaracaklarım"],
    ],
  },
  {
    key: "hard",
    title: "Zor zamanlar",
    questions: [
      ["Ailen hangi sınavlardan geçti?", "Geçtiğimiz sınavlar"],
      ["Bunları atlatmanıza kimler yardım etti?", "Bize el uzatanlar"],
      ["Sonrasında neler değişti?", "Değişenler"],
      ["Ailenden birinin hangi davranışını hiç unutmayacaksın?", "Unutamadığım bir davranış"],
      ["O yıllar ailenize neler öğretti?", "Birlikte öğrendiklerimiz"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkür",
    epigraph: "En kıymetli sözleri bazen söylemeden bırakırız.",
    questions: [
      ["Ailene neler için minnettarsın?", "Aileme teşekkür ederim, çünkü…"],
      ["Sevdiklerine söylemek isteyip de hiç söyleyemediğin ne var?", "Söyleyemediklerim"],
      ["Sizden sonrakilere ne kalsın istersin?", "Bizden sonrakilere"],
      ["Ailene nasıl bir söz vermek istersin?", "Sözüm"],
      ["Ailendeki herkes için, ayrı ayrı, ne dilersin?", "Dileklerim"],
      ["Ailene yüreğinden geçenleri anlatan bir mektup yazar mısın?", "Aileme mektup"],
    ],
  },
];
