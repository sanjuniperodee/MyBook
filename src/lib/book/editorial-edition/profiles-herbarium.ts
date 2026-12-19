import type { EditorialProfile } from "./types";

// A five-petal anonymous garden specimen, observed from the accepted cover.
// Separate plates, not a repeated logo. All geometry is native book artwork.
const stem = "#627353", vein = "#87916F", rim = "#A77589", blush = "#E9C9D3",
  pearl = "#F5DFE4", sage = "#CAD2B3", shadow = "#AAB78C", pollen = "#9E7938";

const flower = [
  {d:"M55 96 C57 80 52 64 58 45 C60 36 64 28 67 20",fill:"none",stroke:stem,strokeWidth:1.7},
  {d:"M55 80 C48 68 34 69 22 61 C32 63 40 57 50 65 C54 69 55 74 55 80 Z",fill:sage,stroke:vein,strokeWidth:.48},
  {d:"M24 62 C37 64 48 66 55 79 M36 65 Q41 65 45 63 M42 67 Q45 71 48 72",fill:"none",stroke:stem,strokeWidth:.46},
  {d:"M56 61 C58 49 70 43 80 41 C75 46 74 54 65 57 C61 59 59 59 56 61 Z",fill:shadow,stroke:vein,strokeWidth:.5},
  {d:"M57 60 Q68 51 79 42 M66 52 L67 48 M70 49 L74 47",fill:"none",stroke:stem,strokeWidth:.52},
  {d:"M58 46 C57 42 50 38 45 36 C38 35 37 30 39 27 C37 23 40 18 45 18 C52 18 57 27 60 31 C60 27 62 23 64 22 C65 31 63 39 58 46 Z",fill:blush,stroke:rim,strokeWidth:.62},
  {d:"M58 43 C55 35 53 31 48 28 C39 23 40 16 43 14 C46 11 49 14 52 13 C56 11 59 16 60 20 C63 29 60 35 58 43 Z",fill:pearl,stroke:rim,strokeWidth:.6},
  {d:"M59 44 C56 35 58 26 63 21 C65 18 67 18 69 19 C70 16 74 18 76 21 C79 26 72 32 68 35 C65 38 63 41 59 44 Z",fill:blush,stroke:rim,strokeWidth:.62},
  {d:"M59 44 C64 39 67 32 70 30 C74 25 80 25 82 28 C85 27 87 29 86 32 C84 37 75 39 69 40 C65 41 62 43 59 44 Z",fill:pearl,stroke:rim,strokeWidth:.55},
  {d:"M58 44 C53 38 45 38 40 35 C35 34 33 31 34 29 C33 26 34 24 38 24 C43 25 45 28 49 31 C53 33 56 39 58 44 Z",fill:"#E5C0CD",stroke:rim,strokeWidth:.55},
  {d:"M57 41 Q52 30 45 22 M57 38 Q55 27 49 18 M59 39 Q60 27 66 23 M61 41 Q68 31 73 30 M54 39 Q47 33 38 29",fill:"none",stroke:"#BC8799",strokeWidth:.42},
  {d:"M58 44 Q57 38 55 35 M59 44 Q60 38 61 35 M58 43 Q58 38 58 34",fill:"none",stroke:pollen,strokeWidth:.75},
  {d:"M54.4 34.5 l1.4 .9 M60.8 34.4 l1.1 .3 M57.3 33.6 l1.2 .4",fill:"none",stroke:pollen,strokeWidth:1.12},
  {d:"M55 40 Q58 44 62 40 Q60 45 57.8 47 Z",fill:stem},
] as const;

const leaf = [
  {d:"M16 83 C35 65 48 53 63 36",fill:"none",stroke:stem,strokeWidth:1.85},
  {d:"M36 65 C36 44 52 35 64 26 C74 20 77 18 85 12 C79 25 83 36 70 46 C60 55 45 59 36 65 Z",fill:sage,stroke:stem,strokeWidth:1},
  {d:"M37 63 C48 51 67 36 82 16 M48 53 Q49 43 53 37 M52 50 Q61 47 67 46 M63 39 Q64 33 67 28 M68 34 Q75 31 78 28",fill:"none",stroke:vein,strokeWidth:.81},
  {d:"M25 75 C26 65 22 57 18 54 C16 66 20 71 25 75 Z",fill:shadow,stroke:stem,strokeWidth:.72},
] as const;

const bud = [
  {d:"M28 91 C40 67 46 54 63 30",fill:"none",stroke:stem,strokeWidth:1.65},
  {d:"M43 63 C38 51 40 46 37 40 C46 46 49 51 43 63 Z",fill:sage,stroke:vein,strokeWidth:.8},
  {d:"M52 47 C61 47 71 42 76 38 C68 37 60 39 52 47 Z",fill:shadow,stroke:vein,strokeWidth:.78},
  {d:"M60 34 C58 23 65 14 71 12 C74 10 77 11 80 9 C79 16 83 22 75 29 Q68 35 60 34 Z",fill:blush,stroke:rim,strokeWidth:.95},
  {d:"M61 33 Q66 20 76 13 M66 31 Q75 27 77 18",fill:"none",stroke:rim,strokeWidth:.72},
  {d:"M58 36 Q59 29 62 25 Q61 32 64 32 Q69 29 74 29 Q67 37 58 36 Z",fill:stem},
] as const;

export const profilesHerbarium: readonly EditorialProfile[] = [{
  interior: "herbariumopalv1-pages",
  palette: { ground: "#F1F4EF", ink: "#26362F", accent: "#55694F", soft: "#DCE4D8" },
  title: { layout: "imprint", ornament: flower },
  photos: { layout: "album", ornament: leaf },
  toc: { layout: "register", ornament: bud },
}];
