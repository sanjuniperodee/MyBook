import type { Locale } from "@/i18n/config";

/**
 * Подсказки распознавания для диктовки ответа автором книги. system — для мультимодальной модели (Gemini), glossary —
 * короткая подсказка Whisper (≤ 400 знаков): она же задаёт язык и тон (воспоминания, имена, разговорная речь).
 */
export function dictationPrompt(language: Locale): { system: string; glossary: string } {
  if (language === "tr") {
    return {
      system: "Ses kaydında kitabın yazarı anılarını anlatıyor. Söylediklerini olduğu gibi yaz. Özel adları ve başka dillerdeki sözcükleri koru; noktalama işaretlerini ekle ve cümleleri ayır. Açıklama yapma, yalnızca metni ver.",
      glossary: "Bir kitap için anlatılan anılar: aile, çocukluk, büyükanne ve büyükbaba, memleket.",
    };
  }
  if (language === "kk") {
    return {
      system:
        "Аудиода — кітап авторы өз естеліктерін айтып тұр. Сөзбе-сөз мәтінге айналдыр: тілін сақта (қазақша, орысша сөздер болса — сол күйі), тыныс белгілерін қой, сөйлемдерді бөл. Ештеңе қоспа, түсіндірме жазба, тек мәтінді бер.",
      glossary: "Кітапқа арналған естеліктер: отбасы, балалық шақ, ата-әже, туған жер.",
    };
  }
  return {
    system:
      "В аудио автор книги рассказывает свои воспоминания. Перепиши речь дословно: сохрани язык (если есть казахские слова — как есть), расставь знаки препинания, разбей на предложения. Ничего не добавляй и не поясняй — только текст.",
    glossary: "Воспоминания для книги: семья, детство, бабушка и дедушка, родной город.",
  };
}
