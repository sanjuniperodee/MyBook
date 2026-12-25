import type { InteriorDesign } from "./interiors";
import { quoteFace } from "./typesetting";
import { countLinesEm } from "./word-fit";

/** Прежние стили вёрстки печатаются ровно так, как их видели в макете (interiors/legacy.ts) — строки в них не трогаем. */
const AS_BEFORE = new Set<string>(["classic", "modern", "minimal"]);

/** Самая узкая доля ширины и предел числа строк: длинный текст и так заполняет колонку. */
const MIN_SHARE = 0.62;
const MAX_LINES = 5;

/**
 * Ширина эпиграфа и посвящения, доля полосы набора: столько же строк, но последняя не остаётся одним словом («…что есть и
 * что / будет»). Одно число для PDF и HTML — по ширинам знаков шрифта (word-fit.ts).
 */
export function balancedShare(design: InteriorDesign, text: string, size: number, areaWidth: number, max: number): number {
  if (AS_BEFORE.has(design.id)) return max;
  const face = quoteFace(design);
  const lines = (share: number) => countLinesEm(text, face, (areaWidth * share) / size);
  const now = lines(max);
  if (now < 2 || now > MAX_LINES) return max;
  let best = max;
  for (let s = max - 0.01; s >= max * MIN_SHARE && lines(s) === now; s -= 0.01) best = s;
  return Math.round(best * 100) / 100;
}
