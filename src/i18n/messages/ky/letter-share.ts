import type { LetterShareBook } from "../ru/letter-share";

/** Просьба написать письмо в книгу — для мессенджера, на языке книги. Текст зависит от вида книги. */
export const share = ({ kind, author, title, recipient, inviteText }: LetterShareBook, link: string) => {
  // Свой текст приглашения автора — как есть, со ссылкой.
  if (inviteText?.trim()) return `${inviteText.trim()}\n${link}`;
  const who = author.trim() || "автор";
  if (kind === "autobiography") return `Биз өмүр китебин даярдап жатабыз — автору: ${who}. Бир нече жылуу сөз же эскерүү жазып жибериңизчи — алар китепке кирет: ${link}`;
  if (kind === "blank") return `${who} «${title}» китебин жазып жатат. Бир нече жылуу сөз же эскерүү жазып жибериңизчи — алар китепке кириши мүмкүн: ${link}`;
  return `Мен сюрприз-китеп даярдап жатам${recipient ? ` — аны ${recipient} алат` : ""}. Бир нече жылуу сөз жазып жибериңизчи — алар китепке кирет: ${link}`;
};
