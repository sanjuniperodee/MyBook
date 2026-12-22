import type { ChapterDef } from "../types";

// A book for a brother or sister. [he|she] and similar markers are the recipient’s gender (first = male); the author’s gender needs no markers in English.

export const siblingChapters: ChapterDef[] = [
  {
    key: "intro",
    title: "Önsöz yerine",
    epigraph: "Aynı çatı altında büyüdük. Bu bağ bir ömür bizimle.",
    questions: [
      [
        "Hanginiz büyük, hanginiz küçük? Yoksa ikiz misiniz? Kardeşin için bu kitabı yazmaya nasıl karar verdin?",
        "Bu kitabı neden yazıyorum?",
        "Bir iki cümleyle anlat: Bu kitabı doğum günü, düğün veya bir uğurlama için mi yazıyorsun, yoksa içinden geldiği için mi?",
      ],
      ["Kardeşini üç kelimeyle nasıl anlatırsın?", "Üç kelimeyle sen"],
      ["Aranızda kaç yaş var? Bu yaş farkını yıllar içinde nasıl hissettiniz?", "Aramızdaki yaş farkı"],
      ["Evde birbirinize nasıl seslenirsiniz? Takma adlarınız nereden geliyor?", "Birbirimize taktığımız adlar"],
    ],
  },
  {
    key: "childhood",
    title: "Çocukluğumuz",
    questions: [
      ["Kardeşinle ilgili hatırladığın ilk anı ne?", "Seninle ilk anım"],
      ["Odanızı, oyuncaklarınızı, anne babanızın ilgisini nasıl paylaşırdınız?", "İki kişilik bir oda"],
      ["Birlikte hangi oyunları oynardınız?", "Oyunlarımız"],
      ["Nasıl kavga eder, sonra nasıl barışırdınız?", "Kavgalarımız, barışmalarımız"],
      ["Birlikte yapıp anne babanızdan sakladığınız yaramazlık neydi?", "Anne babamızdan sakladığımız sır"],
      ["Mahallede ya da okulda kim kimin arkasında dururdu?", "Birbirimizi kollarken"],
      ["Çocukluğunuzdan en iyi hangi yazı, yolculuğu ya da tatili hatırlıyorsun?", "O yaz"],
      ["Çocukken kardeşinin sana verdiği hangi hediyeyi hâlâ hatırlıyorsun?", "Çocukluğumdan bir hediye"],
    ],
  },
  {
    key: "family",
    title: "Ailemiz",
    questions: [
      ["Anne babanızın gözünde kardeşin nasıldı: Gözde çocuk mu, asi mi, yardıma ilk koşan mı?", "Sen ve anne babamız"],
      ["Çocukluğunuzdan hangi aile gelenekleri aklında?", "Geleneklerimiz"],
      ["Birlikte anlatırken birbirinizin sözünü kestiğiniz aile hikâyeleri hangileri?", "Birlikte anlattığımız hikâyeler"],
      ["Anne babanızın hangi sözlerini ikiniz de hâlâ tekrarlıyorsunuz?", "Anne babamızın dediği gibi"],
      ["Anne babanız için birlikte nasıl bir sürpriz hazırladınız?", "Anne babamıza sürpriz"],
      ["Aileniz zor bir dönemden geçerken birbirinize nasıl tutundunuz?", "Zor günlerde"],
      ["Hangi yönlerden birbirinize benziyorsunuz, hangi yönlerden bambaşkasınız?", "Benzerliklerimiz ve farklarımız"],
    ],
  },
  {
    key: "you",
    title: "Benim gözümden sen",
    questions: [
      ["Sence nasıl bir kardeş?", "Kardeşim olarak sen"],
      ["Onun en çok hangi yönüne değer veriyorsun?", "Sende değer verdiğim şeyler"],
      ["Hangi konuda özel bir yeteneği var?", "Yeteneğin"],
      ["Hangi sözleri ve alışkanlıkları seni güldürür?", "Sözlerin ve alışkanlıkların"],
      ["Seni nasıl şaşırtıyor?", "Beni şaşırtan yanların"],
      ["Ne zaman onunla gurur duydun?", "Seninle gurur duyduğum an"],
      ["Ondan ne öğrendin?", "Senden öğrendiklerim"],
    ],
  },
  {
    key: "grownup",
    title: "Büyüdük",
    questions: [
      ["Büyüdükçe ilişkiniz nasıl değişti?", "Büyürken biz"],
      ["Birbirinizden uzaklaştığınız bir dönem oldu mu? Yeniden nasıl yakınlaştınız?", "Yeniden yakınlaşmamız"],
      ["Zor bir anında sana nasıl destek oldu?", "Yanımda olduğun zaman"],
      ["Hangi öğüdü aklında kaldı?", "Öğüdün"],
      ["Hayatındaki kişiyle ilk kez nasıl tanıştın? İlk izlenimin neydi?", "Hayatındaki kişi"],
      ["Çocuklarınla nasıl bir bağı var? Henüz çocukların yoksa onları birlikte nasıl hayal ediyorsun?", "Sen ve çocuklarım"],
      ["Büyüdükten sonra birlikte yaşadığınız en komik olay neydi?", "En komik hikâye"],
    ],
  },
  {
    key: "future",
    title: "Geleceğe bakarken",
    questions: [
      ["Birlikte nelerin hayalini kuruyorsunuz?", "Hayallerimiz"],
      ["Birlikte mutlaka yapmak istediğiniz şey ne?", "Birlikte yapacaklarımız"],
      ["Birlikte nereye yolculuk etmeyi hayal ediyorsunuz?", "Yolculuğumuz"],
      ["Hangi geleneği başlatmak ya da sürdürmek isterdiniz?", "Geleceğe taşıyacağımız gelenek"],
      ["Yirmi yıl sonra kendinizi nasıl hayal ediyorsunuz?", "Yirmi yıl sonra biz"],
      ["Ona nasıl bir söz vermek istersin?", "Sözüm"],
    ],
  },
  {
    key: "thanks",
    title: "Teşekkür",
    questions: [
      ["Kardeşine neler için minnettarsın?", "Sana teşekkür ederim, çünkü…"],
      ["Çocukluğunuzdan ya da yetişkinlik yıllarınızdan, ne için özür dilemek istersin?", "Beni bağışla, çünkü…"],
      ["Onun neyi bilmesini istersin?", "Bilmeni istediğim"],
      ["Onun için ne dilersin?", "Dileklerim"],
      ["Onu neden seviyorsun? İçinden geçenleri tek tek say.", "Seni neden seviyorum?"],
      ["Kardeşine yüreğinden geçenleri anlatan bir mektup yazar mısın?", "Sana mektup"],
    ],
  },
];
