import type { LegalBlock, LegalFacts, legal as ru } from "../ru/legal";

export const legal: typeof ru = {
  updated: "3 Aralık 2026",
  offer: {
    meta: "Kamuya açık teklif",
    metaDescription: "MyBooks’ta kişiye özel kitap siparişi koşulları: sipariş, ödeme, üretim ve teslimat süreleri, iadeler.",
    title: "Kamuya açık teklif",
    blocks: (f: LegalFacts): LegalBlock[] => [
      {
        p: `Bu belge, ${f.legalName} (işletme kimlik numarası [BIN]: ${f.bin}; bundan böyle “Yüklenici”) tarafından aşağıdaki koşullarla kişiye özel kitap üretimine ilişkin bir sözleşme kurulması için sunulan resmî tekliftir. ${f.url} üzerinden sipariş verilmesi, bu teklifin tüm koşullarının kayıtsız şartsız kabulü anlamına gelir.`,
      },
      {
        h: "1. Sözleşmenin konusu",
        p: "Yüklenici, Müşteriye kişiye özel kitap (bundan böyle “Kitap”) oluşturmak için çevrimiçi bir hizmet sunar ve Müşterinin siparişi üzerine Kitabı dijital (PDF) ve/veya basılı olarak üretir. Müşteri sipariş bedelini öder.",
      },
      {
        h: "2. Kitabın içeriği",
        ul: [
          "Kitabın metinleri, fotoğrafları ve diğer materyalleri Müşteri tarafından sağlanır. Müşteri, bunları kullanma haklarına sahip olduğunu taahhüt eder.",
          "Yüklenici metinler üzerinde içerik düzenlemesi yapmaz; içerikten, yazımdan veya noktalamadan sorumlu değildir. Yüklenicinin editörünün Müşterinin anlattıklarından yola çıkarak Kitabın metnini yazdığı paket bu kuralın dışındadır. Müşteri bu metni sipariş vermeden önce onaylar.",
          "Yüklenici, Kazakistan Cumhuriyeti mevzuatına aykırı materyal içeren bir Kitabı üretmeyi reddedebilir.",
        ],
      },
      {
        h: "3. Sipariş ve ödeme",
        ul: [
          "Müşteri sipariş vermeden önce “Önizleme” bölümünde Kitabın baskı düzenini incelemelidir. Sipariş vermesi, baskı düzenini kabul ettiğini gösterir.",
          "Fiyat, sitede yayımlanan paketlere göre belirlenir. Paket, Kitap üzerinde çalışmaya başlamadan önce seçilir ve paketin ön ödemesi yapıldığında Kitaba tanımlanır. Güncel paketler yürürlüğe girmeden önce bir danışmanla farklı koşullar kararlaştırıldıysa sipariş bu koşullarla verilir. Ödeme, sitede belirtilen yöntemlerle (Kaspi Red ve Kaspi taksitleri dâhil) tenge cinsinden yapılır.",
          "Paket, Kitabın kapsamını (iç kapak, ithaf, içindekiler ve kapanış sayfası hariç içerik sayfalarının sayısı ve fotoğraf sayısı) ve sunulan hizmetleri belirler: kişisel danışman, yapay zekâ yazı asistanı, müzik veya video için QR kodlar, metnin editör tarafından yazılması, hediye ek nüsha. Her pakete sert kapaklı Kitap, hediye kutusu ve dijital sürüm dâhildir. Her paketin içeriği ve sınırları sitede belirtilir.",
          "Kitap seçilen paketin sınırlarını aşıyorsa, Müşteri içeriği kısaltana veya başka bir pakete geçene kadar sipariş verilemez. Paket değişikliği, fiyat farkı ödenerek danışman aracılığıyla yapılır.",
          "Aynı Kitabın ek nüshaları için sitede yayımlanan ücret alınır.",
          "Üretim, ödemenin tamamı alındıktan sonra başlar.",
        ],
      },
      {
        h: "4. Süreler ve teslimat",
        ul: [
          `Basılı Kitabın üretim süresi ödeme tarihinden itibaren ${f.standardDays} iş günüdür (ekspres baskı siparişinde ${f.premiumDays} iş günü).`,
          "Dijital nüshaya, ödeme onaylanır onaylanmaz hesabınızdan erişebilirsiniz.",
          "Teslimat süresi, seçilen teslimat yöntemine ve taşıyıcıya bağlıdır.",
        ],
      },
      {
        h: "5. İadeler ve talepler",
        ul: [
          "Kitap kişiye özel olarak üretildiğinden, kusursuz bir Kitap iade edilemez.",
          "Paket için yapılan ön ödeme iade edilmez. Müşteri üretim başlamadan önce siparişi iptal edebilir; ön ödeme dışındaki tutarın tamamı iade edilir.",
          "Üretim kusuru (baskı veya ciltleme hatası) varsa Yüklenici Kitabı ücretsiz olarak yeniden üretir. Bu konudaki talepler teslim alındığı tarihten itibaren 14 gün içinde iletilmelidir.",
        ],
      },
      {
        h: "6. Hediye sertifikaları",
        ul: [
          "Sertifika, sahibine Kitap siparişinde üzerinde yazan tutar kadar indirim hakkı verir. Sertifika tek kullanımlıktır ve ödeme tarihinden itibaren 12 ay geçerlidir.",
          "Sipariş bedeli sertifika tutarını aşarsa Müşteri aradaki farkı öder. Sipariş bedeli daha düşükse kalan tutar iade edilmez veya başka bir siparişe aktarılmaz.",
          `Kullanılmamış bir sertifika, ödeme tarihinden itibaren 14 gün içinde ${f.email} adresine yazılarak iade edilebilir.`,
        ],
      },
      { h: "7. Kişisel veriler", p: "Kişisel veriler, sitede yayımlanan Gizlilik Politikası uyarınca işlenir." },
      { h: "8. Belgenin dili", p: "Bu Türkçe metin, kolaylık sağlamak amacıyla sunulan bir çeviridir. Teklifin aslı Rusça ve Kazakça yayımlanmıştır ve her ikisi de eşit hukuki geçerliliğe sahiptir. Bu çeviri ile asıl metin arasında farklılık olması hâlinde Rusça metin esas alınır." },
      { h: "9. İletişim ve şirket bilgileri", p: `${f.legalName}, BIN: ${f.bin}, ${f.address}. E-posta: ${f.email}, telefon: ${f.phone}.` },
    ],
  },
  privacy: {
    meta: "Gizlilik politikası",
    metaDescription: "MyBooks hangi verileri toplar, bunlara neden ihtiyaç duyar, kimlerle paylaşır ve nerede saklar? Hesaplar, kitaplar, siparişler, sohbetler ve yapay zekâ hizmetleri hakkında bilgi.",
    title: "Gizlilik politikası",
    updated: "25 Kasım 2026",
    blocks: (f: LegalFacts): LegalBlock[] => [
      {
        p: `Bu politika, ${f.brand} hizmetini kullandığınızda ${f.legalName} tarafından hangi verilerin toplandığını, neden gerekli olduklarını, kimlerle paylaşıldıklarını ve nerede saklandıklarını açıklar. Kitabınızdaki metinler ve fotoğraflar yayımlanmaz. Bunları siz, bizzat kitaba davet ettiğiniz kişiler (örneğin mektup yazmak için) ve kitapla ilgili destek verirken veya kitabı baskıya hazırlarken ${f.brand} çalışanları görür.`,
      },
      {
        h: "Hangi verileri topluyoruz?",
        ul: [
          "Hesap bilgileri: ad, e-posta adresi veya telefon numarası, parola (yalnızca kriptografik özet olarak saklanır) ve seçilen dil.",
          "Kitap içeriği: sorulara yanıtlar, fotoğraflar, QR kodlar için ses ve video, sevdiklerinizden gelen mektuplar ve tasarım ayarları.",
          "Sipariş bilgileri: irtibat kişisinin adı, telefon numarası, teslimat adresi, sipariş durumları ve ödeme geçmişi.",
          "Bize gönderdiğiniz mesajlar: WhatsApp’tan veya sitedeki sohbetten gönderdiğiniz metinler, sesli mesajlar, fotoğraflar ve dosyalar; danışmanla yaptığınız WhatsApp aramalarının kayıtları.",
          "Teknik veriler: hesabınıza giriş için gerekli oturum çerezi, dil çerezi, site sohbet çerezi ve hangi kaynaktan geldiğiniz (örneğin hangi reklamdan). Bunları hizmeti işletmek ve kendi istatistiklerimizi oluşturmak için kullanırız.",
        ],
      },
      {
        h: "Verileri nasıl kullanıyoruz?",
        ul: [
          "Hizmeti sunmak için: kitabınızı kaydetmek ve sayfa düzenini hazırlamak.",
          "Siparişinizi yerine getirmek için: baskı, teslimat ve siparişle ilgili sizinle iletişim.",
          "WhatsApp’ta, sitedeki sohbette ve kitabınızın çalışma alanında sorularınızı yanıtlamak için.",
          "Verileri satmıyor, kitapların metinlerini reklam veya başka amaçlarla kullanmıyoruz.",
        ],
      },
      {
        h: "Veriler kimlerle paylaşılır?",
        ul: [
          "Matbaalarla: yalnızca siparişinizi basmaları için baskıya hazır kitap dosyaları.",
          "Teslimat hizmetiyle: alıcının adı, telefon numarası ve adresi.",
          "Ödeme hizmeti sağlayıcısıyla: ödemenin işlenmesi için gereken veriler. Banka kartı bilgilerinizi almayız veya saklamayız.",
          "E-posta hizmetiyle: kitabınız ve siparişiniz hakkında e-posta gönderebilmek için e-posta adresiniz ve iletinin metni.",
          "WhatsApp (Meta) ile: WhatsApp’tan bize gönderdiğiniz mesajlar, uygulamanın kendi kurallarına göre WhatsApp üzerinden geçer.",
          "Yapay zekâ hizmetleriyle: aşağıdaki bölümde açıklanan durumlarda.",
        ],
      },
      {
        h: "Yapay zekâ hizmetleri",
        p: "MyBooks’un bazı özellikleri başka şirketlerin işlettiği yapay zekâ hizmetlerinden (dil modellerinden) yararlanır. Bir yanıt almak için ilgili hizmete yalnızca o istek için gerekli metni veya dosyayı göndeririz.",
        ul: [
          "WhatsApp ve site sohbeti: botun size yanıt verebilmesi, danışmanın da bir yanıt önerisi ve görüşmenin kısa bir özetini alabilmesi için mesajlar bir yapay zekâ hizmetine iletilir. Sesli mesajlar ve sohbet fotoğrafları, botun içeriklerini anlayabilmesi için tanıma işlemine gönderilir.",
          "Kitabın çalışma alanı: yapay zekâ asistanı, düzeltmeni, tasarımcısı veya çalışma alanı yardımcısı gibi bir özelliği kendiniz kullandığınızda, isteğiniz ve kitabınızdaki ilgili metin hizmete gönderilir.",
          "Şu anda DeepSeek (Çin merkezli), OpenRouter (ABD; Google Gemini gibi başka şirketlerin modellerine erişim sağlar) ve Groq (ABD; sesli mesajları yazıya döker) hizmetlerini kullanıyoruz. Kullandığımız hizmetler değişirse bu listeyi güncelleriz.",
          "Bu hizmetler Kazakistan dışında bulunduğundan, veriler yurt dışına aktarılır. Sohbetleri ve yapay zekâ özelliklerini kullanarak bu aktarıma onay verirsiniz. Mesajlarınızın yapay zekâ ile işlenmesini istemiyorsanız danışmanınıza bildirin: sohbetinizde botu durdururuz ve o andan itibaren size yalnızca bir danışman yanıt verir.",
        ],
      },
      {
        h: "Veriler nerede saklanır?",
        p: "Hizmetin veritabanı ve dosyaları (kitaplar, fotoğraflar, sohbetler ve arama kayıtları) Kazakistan’da, PS Cloud (ps.kz) bulut sağlayıcısının sunucusunda ve nesne depolama alanında saklanır. Veriler bu alandan yalnızca yukarıda belirtilen hizmetlere iletilmek üzere çıkar.",
      },
      {
        h: "Saklama ve silme",
        p: `Bir kitabı istediğiniz zaman kitap sayfasından silebilirsiniz. Hesabınızı da hesap ayarlarında (“Hesap” → “Veriler ve silme”) veya uygulamada parolanızla onaylayarak silebilirsiniz. Tüm cihazlardaki oturumlarınız hemen kapatılır; adınız, e-posta adresiniz, telefonunuz ve parolanız silinir. Bir gün içinde kitaplarınızı (metinler, fotoğraflar, sevdiklerinizin mektupları, kendi ses ve videolarınız, baskı dosyaları), WhatsApp ve site sohbetlerinizin ekleriyle birlikte bizde bulunan kopyalarını, arama kayıtlarını, yorumları ve yapay zekâ tasarımcısına gönderdiğiniz istekleri sileriz. Ödemesi yapılmış ancak henüz teslim edilmemiş bir siparişiniz varsa, siparişin kitabını, baskı dosyalarını ve alıcının adresi ile telefonunu teslimata veya iptale kadar saklar, hemen ardından sileriz. Siparişler, ödemeler ve makbuzlar, iletişim bilgileriniz olmadan, muhasebe mevzuatında belirtilen süreler boyunca (en az beş yıl) saklanır. Telefonunuzdaki WhatsApp sohbeti silinmez; bu, bizde bulunan kopya değildir. Verilerinizle ilgili sorularınız için: ${f.email}.`,
      },
      { h: "İletişim", p: `Verilerin işlenmesiyle ilgili sorularınız için: ${f.email}.` },
    ],
  },
};
