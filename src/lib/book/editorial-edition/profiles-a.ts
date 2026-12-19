/** Book-specific printer's ornaments, in a 100 × 100 local plate.
 * All colours direct sRGB; each stroke remains vector ink in either renderer.
 * No reference to the cover, opening page or to any customer's artwork. */
import type { EditorialProfile } from "./types";

type Plate = EditorialProfile["title"]["ornament"];
type Mark = Plate[number];
const pen = (d: string, stroke: string, strokeWidth=1): Mark => ({d, fill:"none", stroke, strokeWidth});
const ink = (d: string, fill: string): Mark => ({d, fill});

// A sunprint, not another cassette or generic camera icon: a pale grass negative
// on the contact strip, followed by an overexposed edge. Halves are hand offset.
const pine="#244746", citron="#B8AA29", sage="#769387";
function sunprint(variant:0|1|2):Plate {
  const lines=[
    pen("M17 84 C29 74 45 57 63 29 M38 65 C36 52 39 43 45 34 M50 50 C60 46 68 39 76 28",pine,1.8),
    ink("M29 73 C19 71 15 62 12 58 C19 58 29 64 29 73 Z M35 68 C30 59 31 50 33 44 C39 51 40 59 35 68 Z M41 60 C42 49 47 39 54 35 C54 46 49 54 41 60 Z M49 51 C45 43 48 31 52 26 C55 36 55 44 49 51 Z M57 39 C56 30 60 20 68 15 C67 27 63 34 57 39 Z M61 31 C65 21 70 15 78 13 C74 23 68 28 61 31 Z",sage),
    ink("M27 75 C36 69 43 70 51 72 C44 78 35 80 27 75 Z M38 64 C45 58 55 55 63 57 C58 65 48 67 38 64 Z M48 54 C58 51 67 49 75 42 C65 44 55 44 48 54 Z",pine),
  ];
  if(variant===0)return [...lines,pen("M8 23 L8 8 L24 8 M76 92 L92 92 L92 76",citron,1.2),pen("M29 8 H39 M42 8 H45",sage,.9)];
  if(variant===1)return [pen("M9 14 V78 H81 M14 9 V73 H86",sage,1.2),ink("M10 79 H81 L88 86 H16 Z",pine),pen("M29 86 H53 M59 86 H73",citron,1.9)];
  return [pen("M8 80 C27 70 56 55 85 23",pine,1.7),ink("M41 60 C33 51 35 40 37 37 C43 46 46 53 41 60 Z M47 57 C58 48 69 48 75 49 C67 57 56 60 47 57 Z M64 42 C58 33 61 26 64 23 C68 30 69 36 64 42 Z",sage),pen("M8 88 H48 M55 88 H76",citron,1.6)];
}

// Two edges from the same cut: never mirror a generic arabesque over a grid.
// The rounded horn retains the felt's broad terminal and the dark/light seam.
const felt="#24493B", moss="#62816A", thread="#B19870";
const hornA="M11 69 C19 67 27 59 31 49 C36 37 43 32 53 31 C64 29 72 35 73 43 C74 51 69 57 62 57 C56 57 52 53 53 48 C54 44 57 42 61 43 C58 43 56 44 56 47 C56 50 59 52 62 51 C68 50 67 41 62 39 C54 36 45 42 41 51 C34 66 25 75 11 77 Z";
const hornB="M89 31 C81 33 73 41 69 51 C64 63 57 68 47 69 C36 71 28 65 27 57 C26 49 31 43 38 43 C44 43 48 47 47 52 C46 56 43 58 39 57 C42 57 44 56 44 53 C44 50 41 48 38 49 C32 50 33 59 38 61 C46 64 55 58 59 49 C66 34 75 25 89 23 Z";
function inlay(variant:0|1|2):Plate {
  if(variant===0)return [ink(hornA,felt),ink(hornB,moss),pen("M14 79 C32 77 38 60 45 49 M54 50 C64 40 72 22 86 21",thread,1)];
  if(variant===1)return [ink(hornA,moss),pen("M9 82 C26 81 36 67 44 52 C49 42 56 39 61 41",thread,1.4),pen("M12 88 C27 86 37 73 42 64",felt,1)];
  return [ink(hornB,felt),pen("M88 19 C65 23 60 47 47 57",thread,1.6),pen("M85 13 C71 15 61 28 58 36",moss,1.2)];
}

// Two contours of the same massif, the breaks separating near and distant
// relief rather than literal decorative triangles.
const ridge="#78596C", rock="#A78C97", snow="#D6C6C8";
const m1="M3 65 C14 58 21 61 27 52 C32 45 37 39 42 41 C46 43 50 47 56 42 C61 36 66 33 71 37 C77 41 81 29 87 31 C92 32 95 39 98 41";
const m2="M2 75 C13 73 17 64 25 65 C33 66 39 55 48 54 C53 52 57 57 64 52 C73 45 81 44 87 47 C90 49 93 46 98 44";
function relief(v:0|1|2):Plate {
 if(v===0)return [ink(m1+" L98 71 C85 66 78 66 64 70 C52 74 42 68 32 72 C23 77 13 77 3 80 Z",snow),pen(m1,ridge,1.6),pen(m2,rock,1.1),pen("M4 84 C19 82 24 77 34 78 C47 80 55 70 68 68 M75 66 C86 62 91 63 97 60",ridge,.85),pen("M35 45 L38 46 M59 40 L62 41 M83 36 L86 37",rock,.8)];
 if(v===1)return [pen("M9 79 C19 56 29 62 40 50 C50 40 60 44 69 36 C77 29 81 32 89 23",ridge,1.6),pen("M14 86 C23 70 32 67 42 58 C52 48 64 52 74 41 C82 33 89 35 94 27",rock,1.2),pen("M22 89 C31 78 40 75 47 66 C58 57 68 59 79 49",rock,.85)];
 return [pen("M7 65 C22 70 26 57 40 58 C49 59 57 42 71 43 C83 44 85 32 94 31",ridge,1.7),pen("M8 73 C23 78 29 64 42 66 C54 65 61 49 74 51 C85 50 89 40 95 39",rock,1.1),pen("M9 82 C22 85 35 73 45 74 M55 67 C62 62 68 58 74 59",snow,1.5)];
}

// Foyer: recessed screen, not a metallic box frame. Bronze outlines touch at
// the spring of the arch; moulding reduced to a single fragment in captions.
const brass="#8C7651",hall="#344041",shade="#B2A488";
function foyer(v:0|1|2):Plate{
 if(v===0)return [pen("M17 86 V51 C17 28 30 15 50 15 C70 15 83 28 83 51 V86 M24 86 V52 C24 34 34 23 50 23 C66 23 76 34 76 52 V86 M31 86 V53 C31 39 38 31 50 31 C62 31 69 39 69 53 V86",brass,1.5),pen("M39 85 V53 C39 44 43 39 50 39 C57 39 61 44 61 53 V85 M50 16 V31",hall,1.25),pen("M10 88 H90 M21 92 H79 M15 50 L23 50 M77 50 L86 50",shade,1.5)];
 if(v===1)return [pen("M14 78 V34 Q14 23 26 23 H82 M23 78 V39 Q23 32 32 32 H82",brass,2),pen("M32 78 V42 Q32 40 35 40 H73",hall,1.3),pen("M14 84 H57 M60 84 H74",shade,1.1)];
 return [pen("M19 81 V56 Q19 30 50 20 Q81 30 81 56 V81 M28 81 V57 Q28 39 50 30 Q72 39 72 57 V81",brass,1.6),pen("M39 80 V57 Q39 48 50 42 Q61 48 61 57 V80",hall,1.1),pen("M11 85 H89 M50 20 V12",shade,1.3)];
}

// The breaker leaves an asymmetric curling crest. The smaller ornaments only
// show the backwash: photos and the contents number column get uninterrupted ink.
const sea="#315E65", wash="#72918C",foam="#B7C9BB";
function tide(v:0|1|2):Plate{
 if(v===0)return [ink("M3 73 C20 74 30 67 42 54 C51 44 59 28 71 23 C80 20 88 24 90 31 C87 27 82 27 78 29 C69 34 68 43 72 48 C75 52 81 52 85 50 C80 59 66 59 59 51 C49 61 40 70 27 75 C18 79 10 77 3 77 Z",sea),pen("M3 83 C22 86 39 77 51 66 C55 62 58 62 63 63 C73 67 84 64 94 57 M11 89 C26 90 39 82 49 76",wash,1.3),pen("M61 33 C67 25 74 19 82 20 M73 24 C76 22 80 22 83 23 M77 43 C78 49 84 48 88 45",foam,1.35)];
 if(v===1)return [pen("M6 69 C23 73 41 63 51 51 C59 41 66 39 77 42 C83 44 89 43 94 39",sea,1.8),pen("M7 75 C24 79 43 69 54 57 C63 47 69 46 77 49 C84 51 89 49 94 46",wash,1.2),pen("M11 82 C27 85 44 76 54 66",foam,1.45)];
 return [pen("M8 72 C20 76 31 69 42 58 C53 46 61 38 73 40 C83 42 88 36 92 32",sea,1.7),pen("M9 80 C24 84 37 72 47 63 C60 50 67 47 78 48 C84 48 90 44 93 41",wash,1.1),pen("M16 87 C32 87 41 79 49 71 M66 56 Q79 55 85 51",foam,1.7)];
}
export const profilesA: readonly EditorialProfile[] = [
 {interior:"polaroidsunv1-pages",palette:{ground:"#F7F5E9",ink:"#142F31",accent:"#315350",soft:"#E3E3CE"},title:{layout:"stack",ornament:sunprint(0)},photos:{layout:"album",ornament:sunprint(1)},toc:{layout:"index",ornament:sunprint(2)}},
 {interior:"oyuinlayv1-pages",palette:{ground:"#F6F0DF",ink:"#1B372C",accent:"#386951",soft:"#D8D0B7"},title:{layout:"dedication",ornament:inlay(0)},photos:{layout:"diptych",ornament:inlay(1)},toc:{layout:"register",ornament:inlay(2)}},
 {interior:"mountainslightv1-pages",palette:{ground:"#FBF4E9",ink:"#392C3D",accent:"#705269",soft:"#DECBD0"},title:{layout:"folio",ornament:relief(0)},photos:{layout:"gallery",ornament:relief(1)},toc:{layout:"folio",ornament:relief(2)}},
 {interior:"gatsbyfoyerv1-pages",palette:{ground:"#FBF8F0",ink:"#222A29",accent:"#7B6A52",soft:"#CEC2A8"},title:{layout:"imprint",ornament:foyer(0)},photos:{layout:"gallery",ornament:foyer(1)},toc:{layout:"program",ornament:foyer(2)}},
 {interior:"oceanbreakerv1-pages",palette:{ground:"#F6F5ED",ink:"#15313B",accent:"#2F6667",soft:"#C4D3C9"},title:{layout:"folio",ornament:tide(0)},photos:{layout:"diptych",ornament:tide(1)},toc:{layout:"index",ornament:tide(2)}},
];
