import { MM_TO_PT, type BookFormat } from "./formats";
import type { InteriorDesign } from "./interiors";
import { DISPLAY_TOP, FRONT, interiorSizes, quoteFace } from "./typesetting";
import { interiorMetrics, textArea } from "./page-geometry";
import { countLinesEm } from "./word-fit";

/**
 * Посвящение на своей полосе (до 600 знаков). Короткое стоит как всегда: кеглем дизайна с верха на DISPLAY_TOP.dedication.
 * Длинное не помещалось: блок с 34 % высоты уходил за полосу, и PDF молча терял последние строки (обращение №62).
 * Теперь по оценке строк (ширины знаков шрифта, word-fit.ts) верх поднимается, а если и с самого верха не помещается —
 * уменьшается кегль. Один расчёт для PDF и HTML (превью, 3D-книга): посвящение всегда одна полоса, поэтому оценка
 * объёма (estimate.ts — +1 полоса) с вёрсткой не расходится.
 */
export interface DedicationFit {
  /** Кегль, pt (меньше, чем у дизайна, только если текст не помещается и с самого верха). */
  size: number;
  /** Где начинается блок — доля высоты полосы набора. */
  top: number;
}

/** Запас оценки высоты блока: строку, вписанную впритык, движок мог бы перенести. */
const SAFETY = 0.9;
/** Выше этого верх не поднимается. */
const MIN_TOP = 0.06;
/** Наименьший кегль относительно кегля дизайна. */
const MIN_SCALE = 0.6;

const share = (width: string) => parseFloat(width) / 100;
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

export function dedicationFit(format: BookFormat, design: InteriorDesign, text: string): DedicationFit {
  const base = { size: interiorSizes(design, interiorMetrics[format.id].scale).dedication, top: DISPLAY_TOP.dedication };
  if (!text.trim()) return base;
  const area = textArea(format);
  const width = area.w * MM_TO_PT * share(FRONT.dedication.maxWidth);
  const room = area.h * MM_TO_PT * SAFETY;
  const face = quoteFace(design);
  const block = (size: number) => countLinesEm(text, face, width / size) * size * FRONT.dedication.lineHeight;
  // Верх, при котором блок кончается там же, где кончалось бы самое длинное посвящение, помещавшееся раньше.
  const topFor = (size: number) => 1 - block(size) / room;

  if (topFor(base.size) >= base.top) return base;
  let size = base.size;
  const min = base.size * MIN_SCALE;
  while (topFor(size) < MIN_TOP && size > min) size = Math.max(min, size * 0.95);
  return { size: round(size, 2), top: round(Math.max(MIN_TOP, topFor(size)), 3) };
}
