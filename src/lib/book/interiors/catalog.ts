import { approvedDesignEditions, availableDesignEditions } from "../approved-design-editions";
import { isEditionCover, type ApprovedInteriorId } from "../design-edition-ids";
/** Каталог оформлений: порядок в выборе, поиск по id, пары к обложкам. */
import { airmail } from "./collection/airmail";
import { airmailOpenletter } from "./collection/airmail-openletter";
import { APPROVED_DESIGNS_V1, canChooseOpenLetter, OPEN_LETTER_INTERIOR, type DesignEdition } from "../covers/openletter-rollout";
import { customCover } from "../cover-registry";
import { airy } from "./collection/airy";
import { album } from "./collection/album";
import { amour } from "./collection/amour";
import { antique } from "./collection/antique";
import { arches } from "./collection/arches";
import { artbook } from "./collection/artbook";
import { cinema } from "./collection/cinema";
import { confetti } from "./collection/confetti";
import { contemporary } from "./collection/contemporary";
import { deco } from "./collection/deco";
import { editorial } from "./collection/editorial";
import { gallery } from "./collection/gallery";
import { herbarium } from "./collection/herbarium";
import { journal } from "./collection/journal";
import { kids } from "./collection/kids";
import { lens } from "./collection/lens";
import { luna } from "./collection/luna";
import { luxe } from "./collection/luxe";
import { magazine } from "./collection/magazine";
import { masterInteriors } from "./collection/masters";
import { memories } from "./collection/memories";
import { mountains } from "./collection/mountains";
import { novel } from "./collection/novel";
import { oyu } from "./collection/oyu";
import { photobook } from "./collection/photobook";
import { romance } from "./collection/romance";
import { scrapbook } from "./collection/scrapbook";
import { sea } from "./collection/sea";
import { shanyrak } from "./collection/shanyrak";
import { stars } from "./collection/stars";
import { vintage } from "./collection/vintage";
import { watercolor } from "./collection/watercolor";
import { classic, minimal, modern } from "./legacy";
import type { InteriorDesign, InteriorId, MasterInteriorId, StyleDirection } from "./types";

export const byId: Record<InteriorId, InteriorDesign> = {
  ...Object.fromEntries(approvedDesignEditions.map(({ interior }) => [interior.id, interior])) as Record<ApprovedInteriorId, InteriorDesign>,
  ...(Object.fromEntries(masterInteriors.map((d) => [d.id, d])) as Record<MasterInteriorId, InteriorDesign>),
  classic,
  modern,
  minimal,
  romance,
  stars,
  oyu,
  herbarium,
  deco,
  editorial,
  airmail,
  "airmail-openletter": airmailOpenletter,
  watercolor,
  shanyrak,
  mountains,
  sea,
  vintage,
  album,
  confetti,
  photobook,
  memories,
  gallery,
  arches,
  cinema,
  luna,
  novel,
  journal,
  airy,
  luxe,
  amour,
  scrapbook,
  lens,
  magazine,
  artbook,
  antique,
  contemporary,
  kids,
};

/**
 * Порядок в выборе: сначала стили на музейных работах (в пару к таким же обложкам), за ними библиотека стилей дизайнера (двенадцать направлений), затем прежние дизайны —
 * спокойная классика и дальше чередуем настроения.
 */
export const interiorDesigns: InteriorDesign[] = (
  [
    "art-magnolia", "art-mist", "art-morris", "art-lilies", "art-fern", "art-poppy", "art-wave", "art-maple",
    "novel", "journal", "airy", "luxe", "amour", "scrapbook", "lens", "magazine", "artbook", "antique", "contemporary", "kids",
    "classic", "photobook", "gallery", "romance", "cinema", "stars", "memories", "arches", "herbarium", "oyu", "luna", "editorial",
    "watercolor", "shanyrak", "mountains", "deco", "album", "sea", "airmail", "vintage", "confetti", "modern", "minimal",
  ] as const
).map((id) => byId[id]);

/**
 * Стили, рисунок которых сделан кодом и заменён картиной: из выбора убраны, но книги с ними открываются и печатаются как
 * раньше (пятна «Акварели», волны «Моря», хребты «Гор», веточка «Гербария»).
 */
const retiredInteriors = new Set<string>(["watercolor", "sea", "mountains", "herbarium"]);
export const isRetiredInterior = (id: string) => retiredInteriors.has(id);

/** Temporary rollout override for the synchronized web/mobile readers; default order stays byte-for-byte unchanged. */
export function pickerInteriorDesigns(edition?: DesignEdition): InteriorDesign[] {
  const letter = canChooseOpenLetter(edition) && !customCover("openletter");
  const shown = interiorDesigns.filter((d) => !isRetiredInterior(d.id));
  const base = letter ? shown.flatMap((d) => d.id === "airmail" ? [d, byId[OPEN_LETTER_INTERIOR]] : [d]) : shown;
  return edition === APPROVED_DESIGNS_V1 ? [...availableDesignEditions().map(({ interior }) => interior), ...base] : base;
}

export const DEFAULT_INTERIOR: InteriorId = "classic";

export function isInteriorId(id: string): id is InteriorId {
  return Object.hasOwn(byId, id);
}

export function getInteriorDesign(id: string): InteriorDesign {
  return isInteriorId(id) ? byId[id] : byId[DEFAULT_INTERIOR];
}

/**
 * Пары у обложек с фото клиента (covers/keepsake) — как у прежних обложек того же характера. Не в pairsWith самих
 * дизайнов: он входит в отпечаток книги, и правка пересобрала бы превью всех начатых книг.
 */
const PAIRED_LIKE: Record<string, string[]> = {
  phlinen: ["linen", "arch"],
  phcase: ["leather", "retro"],
  phlocket: ["velvet", "medallion"],
  phnavy: ["midnight", "indigo"],
  phwine: ["glow", "saddle"],
  phsilk: ["heart", "roses"],
  phmorris: ["passepartout", "retro"],
  phmaple: ["autumn"],
  phhalf: ["split", "terracotta"],
  phfull: ["photo", "fade"],
  phmono: ["mono", "duotone"],
  phpair: ["diptych", "sage"],
  phtrio: ["strips", "film"],
  phfour: ["mosaic", "collage"],
  phsix: ["grid", "film"],
};

/** Дизайны в пару к обложке — для подсказки «к вашей обложке». */
export function interiorsForCover(coverId: string, edition?: DesignEdition): InteriorDesign[] {
  if (isEditionCover(coverId) && customCover(coverId)) return [];
  const like = Object.hasOwn(PAIRED_LIKE, coverId) ? PAIRED_LIKE[coverId] : [];
  return pickerInteriorDesigns(edition).filter((d) => [coverId, ...like].some((id) => d.pairsWith.includes(id)));
}

/**
 * Раздел библиотеки стилей у прежних дизайнов. Не полем в самом дизайне: дизайн целиком входит в отпечаток содержимого
 * книги (кэш превью), и новое поле у прежних дизайнов пересобрало бы превью всех уже начатых книг.
 */
const LEGACY_DIRECTIONS: Partial<Record<InteriorId, StyleDirection>> = {
  ...Object.fromEntries(approvedDesignEditions.map(({ interior, direction }) => [interior.id, direction])),
  classic: "literature",
  modern: "editorial",
  minimal: "minimal",
  romance: "romantic",
  stars: "art",
  oyu: "luxury",
  herbarium: "romantic",
  deco: "luxury",
  editorial: "editorial",
  airmail: "scrapbook",
  "airmail-openletter": "romantic",
  watercolor: "art",
  shanyrak: "vintage",
  mountains: "art",
  sea: "contemporary",
  vintage: "vintage",
  album: "scrapbook",
  confetti: "kids",
  photobook: "photo",
  memories: "scrapbook",
  gallery: "photo",
  arches: "photo",
  cinema: "photo",
  luna: "photo",
};

/** Раздел библиотеки стилей — для фильтра в каталоге оформлений. */
export function interiorDirection(design: InteriorDesign): StyleDirection {
  return design.direction ?? LEGACY_DIRECTIONS[design.id] ?? "literature";
}
