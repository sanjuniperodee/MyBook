import type { answerFile as ru } from "../ru/answer-file";

export const answerFile: typeof ru = {
  meta: { video: "Китептеги видео", audio: "Китептеги жазуу" },
  fromBook: (title: string) => (title ? `«${title}» китебинен` : "Эскерүүлөр китебинен"),
  processing: "Файл али даярдалып жатат — адатта бир нече мүнөт кетет. Бир аздан кийин кайрылыңыз.",
  failed: "Бул файлды иштетүү мүмкүн болбоду. Китептин автору аны кайра жүктөй алат.",
  refresh: "Баракчаны жаңыртуу",
  download: "Жүктөп алуу",
  noPlayer: "Браузер файлды ойното албайт — аны жүктөп алыңыз.",
  madeWith: "MyBooks'та жасалган эскерүүлөр китеби",
  about: "Мындай китепти кантип жасоо керек",
};
