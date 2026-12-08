export const env = {
  // APP_URL есть только на сервере: в браузер Next передаёт лишь NEXT_PUBLIC_*. С 26.11 кабинет, редактор и CRM
  // считаются в браузере — там адрес сайта берётся из самой страницы, иначе ссылка писем близких вела на localhost:3000.
  appUrl: (process.env.APP_URL ?? (typeof window !== "undefined" ? window.location.origin : "http://localhost:3000")).replace(/\/$/, ""),
  storageDir: process.env.STORAGE_DIR ?? "./storage",
  /** Каталог вложений своего шлюза WhatsApp (statics/media GOWA); пусто — рядом с хранилищем, как ставит deploy/sidecars.sh. */
  whatsappMediaDir: process.env.WHATSAPP_MEDIA_DIR ?? "",
  adminEmails: (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  paymentProvider: (process.env.PAYMENT_PROVIDER ?? "manual") as "manual" | "cloudpayments",
  cloudpayments: {
    publicId: process.env.CLOUDPAYMENTS_PUBLIC_ID ?? "",
    apiSecret: process.env.CLOUDPAYMENTS_API_SECRET ?? "",
  },
  ordersNotifyEmail: process.env.ORDERS_NOTIFY_EMAIL ?? "",
};

export const isSecureCookie = env.appUrl.startsWith("https://");
