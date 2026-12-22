import type { ChapterDef } from "../types";

// Turkish edition: stable chapter keys, question order and tuple shape.

export const friendChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Dost dediğin, seni her hâlinle tanır ve yine de yanında kalır.",
    questions: [
      [
        "Kendinizi tanıtın. Arkadaşınız için bu kitabı yazmaya neden karar verdiniz?",
        "Bu kitabı neden yazıyorum?",
        "Kim olduğunuzu ve bu kitabı hangi vesileyle yazdığınızı birkaç sıcak cümleyle anlatın.",
      ],
      ["Arkadaşınızı üç kelimeyle anlatır mısınız?", "Üç kelimeyle sen"],
      ["Kaç yıldır arkadaşsınız? Bunca yılda neler değişti?", "Dostluğumuz kaç yaşında?"],
      ["Birbirinize hangi lakapları taktınız?", "Lakaplarımız"],
    ],
  },
  {
    key: "meet",
    title: "Nasıl arkadaş olduk?",
    questions: [
      ["Nerede ve nasıl tanıştınız?", "Tanışmamız"],
      ["Size nasıl bir ilk izlenim bıraktı?", "İlk izlenimim"],
      ["Bunun gerçek bir dostluk olduğunu ne zaman anladınız?", "Dost olduğumuzu anladığım an"],
      ["Hangi an sizi birbirinize iyice yakınlaştırdı?", "Bizi yakınlaştıran an"],
      ["Sizi bir araya getiren neydi?", "Bizi bir araya getiren şey"],
      ["İlk tanıştığınızda nasıl biriydi?", "O günkü sen ve bugünkü sen"],
    ],
  },
  {
    key: "you",
    title: "Benim gözümden sen",
    questions: [
      ["Nasıl bir arkadaş?", "Nasıl bir dostsun?"],
      ["Onda en çok neye değer veriyorsunuz?", "Sende değer verdiğim şey"],
      ["Onun hangi sözlerini siz de sık sık söylüyorsunuz?", "Dilimden düşmeyen sözlerin"],
      ["Sizi ne yaparak şaşırtır?", "Beni şaşırtan yanın"],
      ["Hangi yeteneğiyle öne çıkar?", "Yeteneğin"],
      ["Neyi herkesten daha iyi yapar?", "Bu işte üstüne yok"],
      ["Hangi alışkanlığı sizi güldürür?", "O alışkanlığın"],
      ["Onunla ne zaman gurur duydunuz?", "Seninle gurur duyduğum an"],
    ],
  },
  {
    key: "adventures",
    title: "Maceralarımız",
    questions: [
      ["Birlikte atıldığınız en çılgın macera neydi?", "Çılgın maceramız"],
      ["Birlikte nerelere yolculuk ettiniz?", "Gezilerimiz"],
      ["En iyi hatırladığınız parti veya kutlama hangisi?", "Aklımda kalan kutlama"],
      ["Hangi planınız ters gitti ama sonunda harika bir hikâyeye dönüştü?", "Hiçbir şey planladığımız gibi gitmedi"],
      ["Neresi ikiniz için “bizim yerimiz”dir?", "Bizim yerimiz"],
      ["Birlikte hangi müzikleri dinlerdiniz?", "Bizim şarkılarımız"],
      ["İkinize özgü hangi gelenekleriniz var?", "Geleneklerimiz"],
      ["Uzun zamandır aklınızda olan ama henüz atılmadığınız macera ne?", "Sıradaki maceramız"],
    ],
  },
  {
    key: "fun",
    title: "Gülümseten hikâyeler",
    questions: [
      ["İkinizin başına gelen en komik olay neydi?", "En komik hikâye"],
      ["Yalnızca ikinizin anladığı şakalar neler?", "Aramızdaki şakalar"],
      ["Birlikte yaşadığınız en tuhaf an hangisiydi?", "Akıl almaz bir an"],
      ["Neye gözlerinizden yaş gelene kadar güldünüz?", "Gülmekten ağladığımız an"],
      ["Onun hangi yaptığını yıllar geçse de hatırlatmadan duramıyorsunuz?", "Bunu sana hiç unutturmayacağım"],
    ],
  },
  {
    key: "support",
    title: "Hep yanımda",
    questions: [
      ["Zor bir anda size nasıl destek oldu?", "Yanımda olduğun an"],
      ["Verdiği hangi öğüt aklınızda kaldı?", "Öğüdün"],
      ["Birbirinize ne tür sırlar emanet ettiniz? Ayrıntı vermeniz gerekmez.", "Sırlarımız"],
      ["Sonunda sizi daha da yakınlaştıran bir tartışmanız oldu mu?", "Bizi yakınlaştıran tartışma"],
      ["Ondan neler öğrendiniz?", "Senden öğrendiklerim"],
      ["Dostluğunuz yıllar içinde nasıl değişti?", "Dostluğumuzun yolculuğu"],
    ],
  },
  {
    key: "future",
    title: "Geleceğe bakarken",
    questions: [
      ["Hangi hayalleri paylaşıyorsunuz?", "Hayallerimiz"],
      ["On yıl sonra dostluğunuzu nasıl hayal ediyorsunuz?", "On yıl sonra biz"],
      ["Birlikte mutlaka ne yapmalısınız?", "İkimizin yapılacaklar listesi"],
      ["Ona neyin sözünü vermek istersiniz?", "Sana sözüm"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkür ederim",
    questions: [
      ["Ona neler için teşekkür etmek istersiniz?", "Teşekkür ederim, çünkü…"],
      ["Onun neyi bilmesini istersiniz?", "Bilmeni istediğim şey"],
      ["Onu neden seviyorsunuz? Sebeplerini yazın.", "Seni neden seviyorum?"],
      ["Arkadaşınıza içinizden geldiği gibi bir mektup yazın.", "Sana bir mektup"],
    ],
  },
];
