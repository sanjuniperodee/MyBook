import { describe, expect, it } from "vitest";
import hyphenRu from "hyphen/ru/index.js";
import { hyphenateKk, isKazakhWord } from "@/lib/book/hyphen-kk";
import { hyphenateWord, softHyphenate } from "@/lib/book/hyphenate";

describe("казахские переносы", () => {
  it("распознаёт казахские слова по особым буквам", () => {
    expect(isKazakhWord("мерекеге")).toBe(false);
    expect(isKazakhWord("бәрімсің")).toBe(true);
  });
  it("делит по слогам: V-CV и VC-CV", () => {
    expect(hyphenateKk("балалығымның").join("-")).toBe("ба-ла-лы-ғым-ның");
    expect(hyphenateKk("естеліктер").join("-")).toBe("ес-те-лік-тер");
  });
  it("не отрывает по одной букве и не трогает короткие слова", () => {
    expect(hyphenateKk("ауыл")).toEqual(["ауыл"]);
    expect(hyphenateKk("ұлдары")).toEqual(["ұл", "да", "ры"]);
    for (const w of ["Көктөбеге", "мерейтойға", "әжесіңдер"]) for (const part of hyphenateKk(w)) expect(part.length).toBeGreaterThanOrEqual(2);
  });
  it("склеенные части дают исходное слово (с пунктуацией)", () => {
    for (const w of ["сүйіспеншілікпен,", "«Құпиялылық»", "тапсырысты."]) expect(hyphenateKk(w).join("")).toBe(w);
  });
});

describe("казахская книга: слова без особых букв", () => {
  // «саудамыз», «ойымша» не содержат ә/ғ/қ… — раньше уходили в русские шаблоны («са-уда-мыз»).
  it("делятся по казахским слогам, а не по русским", () => {
    expect(hyphenateWord("саудамыз", "kk").join("-")).toBe("сау-да-мыз");
    expect(hyphenateWord("мойымай,", "kk").join("-")).toBe("мо-йы-май,");
    expect(softHyphenate("саудамыз", "kk")).toBe("сау\u00adда\u00adмыз");
  });
  it("в русской книге те же правила, что и были", () => {
    expect(hyphenateWord("саудамыз", "ru")).toEqual(hyphenRu.hyphenateSync("саудамыз", { minWordLength: 6 }).split("\u00ad"));
  });
  it("латиницу в казахской книге не трогает", () => {
    expect(hyphenateWord("wonderful", "kk")).toEqual(hyphenateWord("wonderful", "en"));
  });
});
