import type { ChapterDef } from "../types";

// Turkish edition: stable chapter keys, question order and tuple shape.

export const childChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Başıma gelen en güzel hikâye sensin.",
    questions: [
      [
        "Kendinizi tanıtın: Çocuğunuzun hayatındaki yeriniz ne? Bu kitabı neden yazmaya karar verdiniz?",
        "Bu kitabı neden yazıyorum?",
        "Birkaç sıcak cümleyle anlatın: Bu kitap bir doğum günü, mezuniyet, yetişkinliğe ilk adım ya da düğün için mi?",
      ],
      ["Çocuğunuzu üç kelimeyle anlatır mısınız?", "Üç kelimeyle sen"],
      ["Ona hangi sevgi sözcükleriyle seslenirsiniz? Bu adların hikâyesi nedir?", "Sana nasıl seslenirim?"],
      ["Şimdi kaç yaşında? Bu yaşında nasıl biri?", "Bugünkü sen"],
    ],
  },
  {
    key: "waiting",
    title: "Seni beklerken",
    questions: [
      ["Çocuğunuz olacağını nasıl öğrendiniz? O anda ne hissettiniz?", "Varlığını öğrendiğim gün"],
      ["Onu doğmadan önce nasıl hayal ederdiniz?", "Seni nasıl hayal ederdim?"],
      ["Adını nasıl seçtiniz? Ne anlama geliyor?", "Adının hikâyesi"],
      ["Gelişine nasıl hazırlandınız? Neler aldınız, neler hazırladınız? En çok kim heyecanlıydı?", "Gelişine hazırlanırken"],
      ["Doğduğu gün neler yaşandı?", "Doğduğun gün"],
      ["Onu ilk kez kucağınıza aldığınızda ne hissettiniz?", "İlk buluşmamız"],
    ],
  },
  {
    key: "baby",
    title: "İlk yılların",
    questions: [
      ["Bebekken nasıldı? Nasıl uyur, nasıl yer, huysuzlandığında ne yapardı?", "Küçücükken sen"],
      ["İlk gülüşünü, ilk kelimesini, ilk adımlarını hatırlıyor musunuz?", "İlk gülüşün, ilk kelimen"],
      ["En sevdiği oyuncak, masal veya şarkı hangisiydi?", "En sevdiğin masal"],
      ["Küçükken hangi komik kelime ve sözleri söylerdi?", "Gülümseten sözlerin"],
      ["Küçüklüğünden hangi anıyı herkese anlatırsınız?", "Herkese anlattığım anı"],
      ["Uykusuz geceleri hatırlıyor musunuz? Sizi ne uyutmazdı, ne iyi gelirdi?", "Uykusuz geceler"],
      ["O günlerde uyku öncesi ya da hafta sonları için hangi aile alışkanlıkları başladı?", "Bize özgü alışkanlıklar"],
    ],
  },
  {
    key: "growing",
    title: "Büyürken",
    questions: [
      ["Kreşteki veya okuldaki ilk günü nasıl geçti?", "Okulun ilk günü"],
      ["Büyürken hangi dönemlerde nelere merak saldı?", "Merakların"],
      ["Arkadaşlarından kimleri hatırlıyorsunuz?", "Arkadaşların"],
      ["Hangi davranışı sizi şaşırttı veya duygulandırdı?", "Beni şaşırttığın an"],
      ["Onunla özellikle ne zaman gurur duydunuz?", "Seninle gurur duyduğum an"],
      ["Hangi güçlükleri aştı? O sırada nasıl yanında oldunuz?", "Bunun da üstesinden geldin"],
      ["Başına gelen en komik olay neydi?", "En komik hikâye"],
      ["Ergenlikte nasıldı? Bu dönemde onun için ne zordu, sizin için ne zordu?", "Gençliğe adım atarken"],
    ],
  },
  {
    key: "family",
    title: "Ailemiz",
    questions: [
      ["Aile geleneklerinizden en çok hangilerini seviyor?", "Geleneklerimiz"],
      ["Birlikte nerelere gittiniz? Aklınızda en çok hangi yolculuk kaldı?", "Yolculuklarımız"],
      ["En iyi hatırladığınız doğum günü ya da kutlama hangisi?", "O özel kutlama"],
      ["Birlikte yapmayı en çok sevdiğiniz şey nedir?", "İkimize özgü bir şey"],
      ["Hangi yönleri size benziyor, hangileri tümüyle kendine özgü?", "Bana benzeyen, yalnız sana ait olan"],
      ["O size ne öğretti?", "Bana öğrettiklerin"],
    ],
  },
  {
    key: "you",
    title: "Benim gözümden sen",
    questions: [
      ["Nasıl biri? Huyunu, yüreğini nasıl anlatırsınız?", "Nasıl birisin?"],
      ["Onda en çok neye değer veriyorsunuz?", "Sende değer verdiğim şey"],
      ["Herkesin fark ettiği ya da belki yalnızca sizin bildiğiniz bir yeteneği var mı?", "Yeteneğin"],
      ["Hangi alışkanlığını gördüğünüzde içiniz ısınır?", "O tatlı alışkanlığın"],
      ["Onun söylediği hangi sözler ailede herkesin diline yerleşti?", "Dillerimize yerleşen sözlerin"],
    ],
  },
  {
    key: "advice",
    title: "Sana aktarmak istediklerim",
    questions: [
      ["Ona vermek istediğiniz en önemli öğüt ne?", "En önemli öğüdüm"],
      ["Hayata dair öğrendiğiniz nelerin ona faydası olabilir?", "Hayattan öğrendiklerim"],
      ["Sizin yaptığınız hangi hataları onun tekrarlamamasını istersiniz?", "Hatalarım"],
      ["Ona sevgi ve aile hakkında ne söylemek istersiniz?", "Sevgi üzerine"],
      ["Ailenizin kökleri, büyükanneler, büyükbabalar ve önceki kuşaklar hakkında ona ne anlatmak istersiniz?", "Nereden geliyoruz?"],
      ["Zor zamanlarda hatırlaması için ona hangi sözleri bırakmak istersiniz?", "İşler zorlaştığında"],
    ],
  },
  {
    key: "future",
    title: "Geleceğe bakarken",
    questions: [
      ["Onun için neler hayal ediyorsunuz?", "Sana dair hayallerim"],
      ["Onu on yıl sonra nasıl hayal ediyorsunuz?", "On yıl sonra sen"],
      ["Birlikte mutlaka ne yapmak istiyorsunuz?", "Birlikte yapacaklarımız"],
      ["Ona neyin sözünü vermek istersiniz?", "Sana sözüm"],
    ],
  },
  {
    key: "thanks",
    title: "İyi ki varsın",
    questions: [
      ["Ona neler için teşekkür etmek istersiniz?", "Teşekkür ederim, çünkü…"],
      ["Ne olursa olsun hep neyi bilmesini istersiniz?", "Hep bilmeni istediğim şey"],
      ["Onu neden seviyorsunuz? Sebeplerini yazın.", "Seni neden seviyorum?"],
      ["Çocuğunuza içinizden geldiği gibi bir mektup yazın.", "Sana bir mektup"],
    ],
  },
];
