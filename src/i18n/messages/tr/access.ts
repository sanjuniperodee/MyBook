import type { access as ru } from "../ru/access";

const hello = (name: string) => `Merhaba${name ? ` ${name}` : ""}!`;

/** Access to your account after paying an invoice from the chat: messages to the client in the same WhatsApp chat, in the invoice language. */
export const access: typeof ru = {
  thisNumber: "bu WhatsApp numarası",
  setPassword: (i) =>
    [
      `${hello(i.name)} ${i.label} numaralı fatura için ${i.amount} tutarındaki ödemenizi aldık. Teşekkür ederiz!`,
      "MyBooks hesabınız hazır. Kitabınızı bu hesapta yazacaksınız.",
      `Şifrenizi belirleyip giriş yapın: ${i.link}`,
      `Giriş bilgileriniz: ${i.login}`,
      `Bağlantı ${i.hours} saat geçerlidir ve yalnızca bir kez kullanılabilir.`,
    ].join("\n"),
  loginAsUsual: (i) =>
    [
      `${hello(i.name)} ${i.label} numaralı fatura için ${i.amount} tutarındaki ödemenizi aldık. Teşekkür ederiz!`,
      `Hesabınıza her zamanki gibi giriş yapabilirsiniz: ${i.loginUrl}`,
      `Giriş bilgileriniz: ${i.login}`,
      i.emailMasked ? `Şifrenizi hatırlamıyorsanız ${i.emailMasked} adresine gönderdiğimiz bağlantıyla yeni bir şifre belirleyebilirsiniz.` : "Şifrenizi hatırlamıyorsanız buradan bize yazın, yardımcı olalım.",
    ].join("\n"),
  paid: (i) => `${hello(i.name)} ${i.label} numaralı fatura için ${i.amount} tutarındaki ödemenizi aldık. Teşekkür ederiz! Hesabınız: ${i.loginUrl}`,
  manager: (i) => `${hello(i.name)} ${i.label} numaralı fatura için ${i.amount} tutarındaki ödemenizi aldık. Teşekkür ederiz! Danışmanınız hesap bilgilerinizi size iletecek.`,
};
