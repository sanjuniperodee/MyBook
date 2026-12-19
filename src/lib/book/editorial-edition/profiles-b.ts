/** Authored interior marks, in print-unit-independent 100 × 100 view boxes.
 * Deliberately separate from cover and chapter artwork; no saved book IDs are translated.
 * Fills/strokes are explicit for identical SVG and PDF interpretation.
 */
import type { EditorialProfile } from './types';

const ink = (d: string, stroke: string, strokeWidth = 1.2) => ({ d, fill: 'none', stroke, strokeWidth });
const shape = (d: string, fill: string) => ({ d, fill });

const stone = {
  title: [
    shape('M3 72L10 57L20 55L29 41L40 43L51 40L59 48L70 47L79 54L85 53L97 67L91 73L72 77L58 73L44 78L30 73L17 80Z','#CEC2AB'),
    shape('M6 70L17 62L22 64L28 55L29 43L40 45L43 53L34 63L29 66L22 75L15 74Z','#A46148'),
    shape('M14 68L20 63L26 61L29 53L32 48L32 53L30 61L26 66L18 71Z','#E6B794'),
    shape('M35 65L41 60L44 53L50 52L53 48L58 48L63 53L59 57L53 61L45 66L40 68Z','#574C43'),
    shape('M48 67L52 64L56 65L61 61L68 63L67 69L60 72L54 70Z','#F5ECDD'),
    shape('M69 56L74 52L80 57L84 55L91 63L88 65L81 60L77 62Z','#968167'),
    shape('M9 77L11 75L14 76L13 78Z M38 72L42 70L45 72L43 75Z M72 72L75 70L78 71L76 73Z','#784C39'),
    ink('M6 73C15 67 18 69 24 60C29 58 28 50 33 46M36 67C45 61 44 57 54 54M61 74C69 70 78 74 87 68','#F8ECD5',1.1),
  ],
  photos: [
    shape('M13 61L24 52L35 52L42 47L52 48L60 41L72 45L80 43L90 49L85 54L71 53L63 58L48 55L37 62L27 59L19 65Z','#BDA98F'),
    shape('M18 61L26 54L30 55L36 52L31 58L25 58L23 62Z','#A25B42'),
    shape('M40 53L45 49L52 50L49 53L46 55Z M61 47L65 45L71 47L68 51L64 51Z','#62564D'),
    ink('M23 62L36 55L42 55L48 51M58 53L65 51L70 48L77 49','#F1E4CA',1),
  ],
  toc: [
    shape('M8 45L15 41L24 44L31 40L42 45L39 50L26 51L20 55L10 53Z','#BF7658'),
    shape('M13 46L19 44L23 46L27 44L33 45L29 48L23 48L17 51Z','#E9B796'),
    shape('M46 51L54 46L60 47L66 43L75 48L70 52L63 52L57 56L49 55Z','#5C574C'),
    shape('M77 57L83 52L89 53L92 57L87 60L80 60Z','#D7C8AD'),
    ink('M9 53L20 50L25 47L32 47M48 55L54 52L62 50','#F7E9CE',.9),
  ],
};
const dawn = {
  title: [
    shape('M2 61C12 60 14 54 25 55C34 57 40 52 48 53C59 54 66 48 76 50C85 51 89 46 98 48L98 65C87 69 76 65 67 69C54 72 47 66 38 69C24 72 15 69 2 73Z','#E8D8DB'),
    shape('M2 67C14 64 21 65 32 62C46 59 47 62 60 59C73 55 80 60 98 54L98 65C88 67 78 66 66 70C51 72 40 69 30 73C18 76 10 73 2 76Z','#F4CFC0'),
    shape('M2 73C13 72 22 69 37 70C48 72 58 65 69 66C81 68 88 63 98 62L98 71C87 74 84 73 73 75C60 78 53 74 39 77C27 79 15 75 2 79Z','#CDAEBE'),
    shape('M12 77C21 77 29 74 42 75C52 76 57 72 68 72C64 75 58 77 49 77C38 77 26 80 12 78Z','#A7839C'),
    ink('M33 60C39 59 43 60 50 58M54 60C62 59 68 56 75 57','#FFF1DC',1.25),
  ],
  photos: [
    shape('M6 60C20 58 26 53 45 55C62 57 72 47 92 48L92 55C78 56 71 62 52 62C35 61 21 66 6 67Z','#E4CCD2'),
    shape('M11 64C26 62 35 58 50 60C65 62 76 53 91 53C84 57 78 59 70 60C51 64 30 63 11 68Z','#EAC4AF'),
    ink('M24 67C40 64 48 66 61 63C67 61 75 62 81 59','#B49AAA',1.15),
  ],
  toc: [
    shape('M5 55C20 54 29 48 44 50C59 51 70 45 87 46C78 49 67 52 58 52C43 52 27 56 5 58Z','#E9CFCA'),
    shape('M12 58C24 57 37 53 50 54C62 55 76 50 95 49C79 55 69 54 57 57C42 58 30 59 12 60Z','#C5AFBF'),
    ink('M29 61C39 60 45 58 55 59M65 56C71 55 78 54 82 54','#997D94',.9),
  ],
};
const film = {
  title: [
    shape('M6 23H95V76H6Z M13 31V69H88V31Z','#542F2B'),
    shape('M14 32H87V35H14Z M14 64H87V69H14Z','#CD9879'),
    shape('M14 34H87V37C74 36 65 39 52 36C39 33 29 39 14 37Z','#D7AC8A'),
    shape('M16 61C26 57 28 53 34 54C40 54 44 59 49 58C55 57 60 48 68 50L86 57V64H16Z','#AA6C55'),
    ink('M1 38V28H11M90 72H99V62','#926C59',1.35),
    ...[14,26,38,50,62,74,86].map(x=>shape('M'+x+' 25H'+(x+5)+'V28H'+x+'Z M'+x+' 71H'+(x+5)+'V74H'+x+'Z','#FAEEDC')),
  ],
  photos: [
    ink('M5 55V40H27M72 40H94V55M5 61V69H21M78 69H94V61','#6C433A',2.1),
    shape('M10 45H15V50H10Z M18 45H23V50H18Z M77 59H82V64H77Z M85 59H90V64H85Z','#B57D60'),
    ink('M34 41H65M34 67H65','#CC9F83',.95),
  ],
  toc: [
    shape('M3 46H95V61H3Z','#583A35'),
    ...[8,19,30,41,52,63,74,85].map(x=>shape('M'+x+' 50H'+(x+6)+'V56H'+x+'Z','#F7ECDA')),
    ink('M12 65H38M63 41H88','#BF896D',1.1),
  ],
};
const velvet = {
  title: [
    shape('M6 21C21 24 36 32 46 51C53 64 67 74 95 78C79 86 54 81 39 70C22 57 17 34 6 21Z','#C8A2AB'),
    shape('M8 22C24 28 36 43 42 56C49 70 67 77 84 79C63 80 45 73 33 56C25 44 17 30 8 22Z','#763F52'),
    shape('M10 23C21 29 31 41 37 54C44 68 57 75 71 78C55 77 43 71 33 58C23 44 18 31 10 23Z','#572D42'),
    shape('M10 24C18 33 23 44 30 57C36 69 46 76 58 80C42 77 33 70 25 56C20 47 16 34 10 24Z','#AD7788'),
    shape('M13 28C18 39 23 56 32 65C37 70 41 73 48 76C39 73 31 68 25 58C19 47 17 36 13 28Z','#D9B6BB'),
    ink('M22 33C33 43 35 57 47 67C56 74 65 75 75 77','#E3C4C6',.95),
  ],
  photos: [
    shape('M8 37C20 39 26 51 40 57C54 64 73 59 93 51C78 66 57 71 39 64C25 59 17 43 8 37Z','#CA9FAB'),
    shape('M10 38C23 42 27 55 40 60C57 67 76 61 88 55C72 65 58 68 42 63C27 58 20 44 10 38Z','#824D61'),
    ink('M17 42C28 50 31 58 44 61C54 64 61 63 69 62','#E4C1C6',.9),
  ],
  toc: [
    shape('M9 55C22 44 36 46 47 53C59 60 70 61 91 49C79 64 61 69 47 60C34 52 22 48 9 55Z','#BB8F9C'),
    shape('M12 54C25 46 36 50 46 55C58 62 68 63 83 57C66 66 57 66 46 59C33 51 24 49 12 54Z','#69384C'),
    ink('M21 48C34 46 43 55 53 58','#E2BEC3',1),
  ],
};
const letter = {
  title: [
    shape('M8 36L82 23L93 65L18 79Z','#DECDB3'),
    shape('M9 34L81 22L90 63L18 76Z','#FAEBD3'),
    ink('M11 36L52 53L79 25M19 73L42 51M87 62L62 47','#A98969',1.3),
    ink('M22 36L44 33M23 39L36 37','#C4AD8A',1),
    shape('M65 27L73 26L75 32L66 34Z','#B85455'),
    ink('M51 33C54 30 57 30 60 31C64 32 67 32 71 30M51 36C55 33 58 34 61 34C64 35 68 35 72 33','#6F8394',.9),
  ],
  photos: [
    shape('M9 45L29 40L28 44L13 65Z M73 61L90 40L92 58Z','#DCCAB1'),
    ink('M10 44L31 39L12 65M72 62L91 39L93 59','#927A61',1.2),
    ink('M27 56C35 54 41 55 50 51M38 59C46 56 54 58 62 54','#BD9A80',.9),
  ],
  toc: [
    ink('M10 54C19 43 30 42 39 48C43 52 43 55 42 60M14 55C20 47 28 46 35 50C38 52 39 55 38 58','#A34A4C',1.5),
    ink('M31 53C40 49 44 57 54 53C61 50 66 46 74 49C80 52 87 51 94 47M31 58C40 54 44 62 54 58C61 55 66 51 74 54C80 57 87 56 94 52M32 63C41 59 45 67 55 63C62 60 67 56 75 59C81 62 88 61 95 57','#76869A',1.05),
  ],
};
export const profilesB: readonly EditorialProfile[] = [
  {interior:'terrazzohonedv1-pages',palette:{ground:'#FAF6ED',ink:'#302E28',accent:'#884B35',soft:'#E3D6C0'},title:{layout:'folio',ornament:stone.title},photos:{layout:'gallery',ornament:stone.photos},toc:{layout:'register',ornament:stone.toc}},
  {interior:'sunrisequietv1-pages',palette:{ground:'#FBF6ED',ink:'#392E40',accent:'#78546D',soft:'#EDDBDE'},title:{layout:'dedication',ornament:dawn.title},photos:{layout:'diptych',ornament:dawn.photos},toc:{layout:'folio',ornament:dawn.toc}},
  {interior:'filmprojectionv1-pages',palette:{ground:'#F9F2E8',ink:'#492823',accent:'#98553B',soft:'#EAD6C1'},title:{layout:'stack',ornament:film.title},photos:{layout:'contact-sheet',ornament:film.photos},toc:{layout:'program',ornament:film.toc}},
  {interior:'velvetrubyv1-pages',palette:{ground:'#F6EAE6',ink:'#301D2A',accent:'#703C51',soft:'#E8D6D8'},title:{layout:'imprint',ornament:velvet.title},photos:{layout:'gallery',ornament:velvet.photos},toc:{layout:'program',ornament:velvet.toc}},
  {interior:'airmail-openletter',palette:{ground:'#FAF3E4',ink:'#302821',accent:'#934248',soft:'#E7DCC9'},title:{layout:'dedication',ornament:letter.title},photos:{layout:'album',ornament:letter.photos},toc:{layout:'index',ornament:letter.toc}},
];
