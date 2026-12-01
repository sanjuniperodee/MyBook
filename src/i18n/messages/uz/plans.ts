import type { Messages } from "..";

/** Тарифы: названия, значки и что входит — в общем словаре и на сертификате (на языке сертификата). */
export const plans: Messages["common"]["plans"] = {
  standard: {
    name: "Standart",
    features: ["Kitobni shablon savollari bo‘yicha o‘zingiz yozasiz", "40 betgacha va 20 ta fotogacha", "Platformadagi sun’iy intellekt chat-yordamchisi", "Barcha bosqichlarda imlo tekshiruvi", "Sovg‘a qutisi", "Elektron nusxa (PDF)"],
  },
  basic: {
    name: "Bazaviy",
    badge: "Ommabop",
    features: ["O‘zingiz yozasiz, kerak bo‘lsa menejer yordam beradi", "120 betgacha va 60 ta fotogacha", "Shaxsiy menejer", "Matn bo‘yicha SI-yordamchi: uzaytiradi, qisqartiradi, yozishga yordam beradi", "SI chat-yordamchisi va imlo tekshiruvi", "Sovg‘a qutisi va elektron nusxa (PDF)"],
  },
  premium: {
    name: "Premium",
    badge: "Top",
    features: ["Muharrir kitobni hikoyangiz asosida yozadi", "Bet cheklovisiz, 140 ta fotogacha", "Shaxsiy menejer", "Matn bo‘yicha SI-yordamchi va imlo tekshiruvi", "QR-kod: kitobda musiqa yoki video", "+1 nusxa kitob sovg‘a", "Sovg‘a qutisi va elektron nusxa (PDF)"],
  },
  digital: {
    name: "Elektron",
    features: ["Yuqori sifatli PDF kitob", "Fayl istalgan bosmaxonada chop etishga tayyor", "Barcha boblar, suratlar va mundarija", "To‘lovdan so‘ng darhol mavjud"],
  },
  hardcover: {
    name: "Qattiq muqova",
    badge: "Eng ko‘p tanlanadigan",
    features: ["Qattiq muqova, tikilgan blok", "Zich qog‘oz, 150 g/m²", "Suratlar to‘liq rangli bosiladi", "PDF nusxasi sovg‘a"],
  },
};
