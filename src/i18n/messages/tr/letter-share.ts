import type { LetterShareBook } from "../ru/letter-share";

/** A request to write a letter for the book — for a messenger, in the book’s language. The text depends on the book type. */
export const share = ({ kind, author, title, recipient, inviteText }: LetterShareBook, link: string) => {
  // The author’s own invitation text — as it is, with the link.
  if (inviteText?.trim()) return `${inviteText.trim()}\n${link}`;
  const who = author.trim() || "yazar";
  if (kind === "autobiography") return `${who} kendi yaşam öyküsünü yazıyor. Bir anınızı veya içinizden gelen birkaç sözü paylaşır mısınız? Yazdıklarınız kitapta yer alacak: ${link}`;
  if (kind === "blank") return `${who}, “${title}” adlı kitabı yazıyor. Bir anınızı veya içinizden gelen birkaç sözü paylaşır mısınız? Yazdıklarınız kitapta yer alabilir: ${link}`;
  return `${recipient ? `${recipient} için sürpriz bir kitap hazırlıyorum` : "Sürpriz bir kitap hazırlıyorum"}. İçinizden gelen birkaç sözü paylaşır mısınız? Yazdıklarınız kitapta yer alacak: ${link}`;
};
