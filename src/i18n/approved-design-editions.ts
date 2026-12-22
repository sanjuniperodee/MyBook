import { designEditionIds, type ApprovedCoverId, type ApprovedInteriorId } from "@/lib/book/design-edition-ids";
import type { Locale } from "./config";

/** Display names of new editions, not replacement labels for their previous catalogue identities. */
const titles = {
  ru: {
    herbariumopalv1: "Гербарий · На свету",
    polaroidsunv1: "Полароид Б · Солнечный отпечаток",
    oyuinlayv1: "Ою · Встречный крой",
    mountainslightv1: "Горы · Световой рельеф",
    gatsbyfoyerv1: "Гэтсби · Фойе",
    oceanbreakerv1: "Океан · Гребень прилива",
    terrazzohonedv1: "Терраццо · Каменный срез",
    sunrisequietv1: "Рассвет · Тихое небо",
    filmprojectionv1: "Плёнка · Дневной сеанс",
    velvetrubyv1: "Бархат · Рубиновый просвет",
  },
  kk: {
    herbariumopalv1: "Гербарий · Жарықта",
    polaroidsunv1: "Полароид Б · Күн ізі",
    oyuinlayv1: "Ою · Қос киіз",
    mountainslightv1: "Таулар · Жарық бедері",
    gatsbyfoyerv1: "Гэтсби · Фойе",
    oceanbreakerv1: "Мұхит · Тасқын толқын",
    terrazzohonedv1: "Терраццо · Тас қиындысы",
    sunrisequietv1: "Таң · Тынық аспан",
    filmprojectionv1: "Үлдір · Күндізгі сеанс",
    velvetrubyv1: "Барқыт · Лағыл сәуле",
  },
  ky: {
    herbariumopalv1: "Гербарий · Жарыкта",
    polaroidsunv1: "Полароид Б · Күндүн изи",
    oyuinlayv1: "Оюу · Айкалышкан кесим",
    mountainslightv1: "Тоолор · Жарыктын бедери",
    gatsbyfoyerv1: "Гэтсби · Фойе",
    oceanbreakerv1: "Океан · Толкундун жалы",
    terrazzohonedv1: "Терраццо · Таш кесими",
    sunrisequietv1: "Таң · Тынч асман",
    filmprojectionv1: "Тасма · Күндүзгү сеанс",
    velvetrubyv1: "Баркыт · Жакут шооласы",
  },
  uz: {
    herbariumopalv1: "Gerbariy · Yorug‘likda",
    polaroidsunv1: "Polaroid B · Quyosh izi",
    oyuinlayv1: "Oyu · Tutash qirqim",
    mountainslightv1: "Tog‘lar · Yorug‘lik relyefi",
    gatsbyfoyerv1: "Getsbi · Foye",
    oceanbreakerv1: "Okean · To‘lqin qirrasi",
    terrazzohonedv1: "Terratso · Tosh kesimi",
    sunrisequietv1: "Tong · Sokin osmon",
    filmprojectionv1: "Fotoplyonka · Kunduzgi seans",
    velvetrubyv1: "Baxmal · Yoqut yog‘dusi",
  },
  tr: {
    herbariumopalv1: "Herbaryum · Işığa doğru",
    polaroidsunv1: "Polaroid B · Güneş izi",
    oyuinlayv1: "Oyu · Geçmeli desen",
    mountainslightv1: "Dağlar · Işığın çizgileri",
    gatsbyfoyerv1: "Gatsby · Fuaye",
    oceanbreakerv1: "Okyanus · Dalgaların doruğu",
    terrazzohonedv1: "Terrazzo · Taş kesiti",
    sunrisequietv1: "Gün doğumu · Dingin gökyüzü",
    filmprojectionv1: "Film · Matine",
    velvetrubyv1: "Kadife · Yakut ışıltısı",
  },
  en: {
    herbariumopalv1: "Herbarium · In the light",
    polaroidsunv1: "Polaroid B · Sun print",
    oyuinlayv1: "Oyu · Interlocking cut",
    mountainslightv1: "Mountains · Light relief",
    gatsbyfoyerv1: "Gatsby · Foyer",
    oceanbreakerv1: "Ocean · Tide crest",
    terrazzohonedv1: "Terrazzo · Stone section",
    sunrisequietv1: "Sunrise · Quiet sky",
    filmprojectionv1: "Film · Matinee",
    velvetrubyv1: "Velvet · Ruby light",
  },
} satisfies Record<Locale, Record<ApprovedCoverId, string>>;

const description: Record<Locale, string> = {
  ru: "Начало главы в стиле одноимённой обложки.",
  kk: "Тарау сол атаудағы мұқаба стилінде ашылады.",
  ky: "Бөлүм ушул аталыштагы мукабанын стилинде ачылат.",
  uz: "Bob shu nomdagi muqova uslubida ochiladi.",
  tr: "Bölüm açılışları, aynı adlı kapağın tasarımıyla uyumludur.",
  en: "Chapter openers in the style of the matching cover.",
};

export const approvedCoverNames = (lang: Locale) => titles[lang];

export function approvedInteriorNames(lang: Locale) {
  return Object.fromEntries(designEditionIds.map(({ cover, interior }) => [interior, {
    name: titles[lang][cover],
    description: description[lang],
  }])) as Record<ApprovedInteriorId, { name: string; description: string }>;
}
