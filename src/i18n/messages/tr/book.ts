import type { book as ru } from "../ru/book";

/** Texts printed inside the book itself. Chosen by the book’s language (books.language), not the interface. */
export const book: typeof ru = {
  chapter: (n: number) => `Bölüm ${n}`,
  toc: "İçindekiler",
  gallery: "Birlikte geçen anlar",
  galleryByKind: { autobiography: "Aile albümünden", blank: "Fotoğraflar" },
  recordedBy: (name: string) => `Yazarın anlatımından aktarıldı: ${name}`,
  untitledChapter: "Başlıksız",
  samplePhotos: ["İlk yazımız", "O gün", "Baş başa"],
  sampleByKind: {
    autobiography: {
      chapterTitle: "Çocukluğum",
      epigraph: "Hepimiz çocukluğumuzdan izler taşırız.",
      h1: "Her şeyin başladığı ev",
      p1: "Evimiz köyün en ucunda, sulama arkının kıyısındaydı. İlkbaharda bahçedeki kayısı ve kiraz ağaçları çiçek açardı. Sabahları mis gibi ekmek kokardı; büyükannem gün ağarmadan ekmekleri fırına verirdi.",
      p2: "Yazın gün doğarken dışarı çıkar, güneş batana dek eve uğramazdık. Saklambaç oynar, ırmağa koşardık. Akşam olunca hepimiz büyük bir sofranın etrafında toplanırdık.",
      h2: "İlk hatıralarım",
      p3: "Hatırladığım ilk şey annemin sıcacık elleri ve pelin otunun kokusu. Üç yaşlarındaydım. Dünya gözüme kocaman ve iyilik dolu görünürdü.",
      p4: "Varlıklı değildik ama evimizde misafire her zaman yer, çaydanlıkta da sıcak çay bulunurdu.",
      photos: ["Bahçemiz, yaz", "Bütün aile bir arada", "En sevdiğim fotoğraf"],
    },
    blank: {
      chapterTitle: "Bölüm başlığı",
      h1: "Alt bölüm başlığı",
      p1: "Kitabınızın metni burada yer alacak. Hikâye, anı, mektup ya da şiir... İçinizden nasıl geliyorsa öyle yazın. Her parça, bir bölümün içinde yerini alacak.",
      p2: "Alt bölümlerin sırasını ve adını değiştirebilir, onları başka bölümlere taşıyabilir ve metne fotoğraf ekleyebilirsiniz.",
      h2: "Bir başka alt bölüm",
      p3: "Başlıksız bir alt bölüm, kitapta öncekinden küçük bir süslemeyle ayrılır. Böylece tek bir hikâyeyi birkaç parçaya bölebilirsiniz.",
      p4: "Sayfanız böyle görünecek. Yazı tipi, kenar boşlukları ve başlıklar seçtiğiniz tasarıma göre değişir.",
      photos: ["Fotoğraf açıklaması", "Bir başka açıklama", "Kitabınızdan bir fotoğraf"],
    },
  },
  misc: "Çeşitli yazılar",
  letters: { title: "Sevdiklerinizden mektuplar", epigraph: "Sizi sevenlerin sözleri" },
  copyright: (year: number, author: string) => `© ${year}${author ? " " + author : ""}. Tüm hakları saklıdır.`,
  colophon: (brand: string) => `Bu kitap sevgiyle yazıldı ve ${brand} tarafından tek nüsha olarak basıldı.`,
  media: {
    video: "Video",
    music: "Müzik",
    audio: "Ses kaydı",
    scan: { video: "İzlemek için telefonunuzun kamerasını koda tutun", music: "Dinlemek için telefonunuzun kamerasını koda tutun", audio: "Dinlemek için telefonunuzun kamerasını koda tutun" },
  },
  theEnd: "Devamı gelecek…",
  previewMark: "ÖNİZLEME",
  coverDoc: (title: string) => `${title} · Kapak`,
  untitled: "Başlıksız",
};
