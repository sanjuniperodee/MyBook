/**
 * Настоящие предметы из открытого собрания Чикагского института искусств (CC0), в которые вставлен снимок клиента. Чужих
 * портретов в файлах нет — место под фото закрашено. Размеры — доли файла assets/cover-photos/<key>.jpg.
 */
export interface KeepsakeObject {
  key: string;
  /** Ширина к высоте файла. */
  ratio: number;
  /** Контур предмета: фон музейной съёмки остаётся за ним. */
  outline: string;
  /** Овал под фото: центр и полуоси. */
  window: { cx: number; cy: number; rx: number; ry: number } | null;
}

const ellipse = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx},${cy} a${rx},${ry} 0 1 0 ${rx * 2},0 a${rx},${ry} 0 1 0 ${-rx * 2},0Z`;

/** Медальон с портретной миниатюры, 1818 (№ 84866). */
export const locket: KeepsakeObject = {
  key: "objlocket",
  ratio: 930 / 1350,
  outline: `${ellipse(0.5005, 0.5515, 0.4812, 0.4335)} M0.4656,0.0135 L0.47,0.03 L0.485,0.0593 L0.479,0.1 L0.471,0.124 L0.548,0.124 L0.5415,0.1 L0.5415,0.0593 L0.5545,0.03 L0.5575,0.0135Z`,
  window: { cx: 0.5, cy: 0.5515, rx: 0.443, ry: 0.411 },
};

/** Дагеротипный футляр 1847–1852 (№ 145681): правая створка с латунной рамкой. */
export const daguerreotype: KeepsakeObject = {
  key: "objcase",
  ratio: 985 / 1247,
  outline: "M0,0 H1 V1 H0Z",
  window: { cx: 0.4949, cy: 0.4972, rx: 0.3575, ry: 0.397 },
};

/** Левая створка того же футляра: тиснёный бархат; имя мастера на лентах закрыто бархатом. */
export const velvetPad: KeepsakeObject = { key: "objpad", ratio: 973 / 1247, outline: "M0,0 H1 V1 H0Z", window: null };
