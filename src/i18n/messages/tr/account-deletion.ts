import type { accountDeletion as ru } from "../ru/account-deletion";

export const accountDeletion: typeof ru = {
  title: "Hesabı sil",
  intro: "Hesabınız kalıcı olarak silinir. Hesabınızı, kitaplarınızı ve mesajlarınızı geri getirmek mümkün olmaz.",
  items: [
    "Profiliniz: adınız, e-postanız, telefon numaranız ve şifreniz. Tüm cihazlardaki oturumlarınız kapatılır.",
    "Kitaplarınız: metinler, fotoğraflar, sevdiklerinizin mektupları, yüklediğiniz video ve ses kayıtları, baskı dosyaları.",
    "WhatsApp ve site sohbetindeki yazışmalarınızın bizdeki kopyası ve arama kayıtları. Telefonunuzdaki WhatsApp sohbeti silinmez.",
    "Değerlendirmeleriniz, yapay zekâ tasarımcısına gönderdiğiniz istekler ve telefon bildirimleri.",
  ],
  accounting: "Muhasebe mevzuatı gereği sipariş ve ödeme kayıtları, iletişim bilgileriniz çıkarılarak saklanır.",
  keptOrder: "{n} numaralı siparişiniz işleme alınmış. Önce siparişi teslim edecek, ardından kitabı ve alıcının adresiyle telefon numarasını sileceğiz.",
  password: "Onaylamak için şifreniz",
  forgot: "Şifrenizi unuttuysanız giriş sayfasındaki “Şifremi unuttum” seçeneğinden yeni bir şifre belirleyin.",
  next: "Hesabı sil…",
  confirmTitle: "Hesabınız kalıcı olarak silinsin mi?",
  confirm: "Evet, kalıcı olarak sil",
  cancel: "Vazgeç",
  done: "Hesabınız silindi.",
  staff: "Çalışan hesapları CRM yöneticisi tarafından devre dışı bırakılır.",
};
