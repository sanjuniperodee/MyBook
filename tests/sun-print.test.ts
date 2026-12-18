import { expect, test } from "vitest";
import { coverFrontGeometry, coverSpreadGeometry, getFormat } from "../src/lib/book/formats";
import { polaroidSunPrint } from "../src/lib/book/covers/client-photo/polaroid-sun-print";
import { memoriesSunPrint } from "../src/lib/book/interiors/collection/memories-sun-print";
import { renderCoverSvg } from "../src/lib/book/covers";
import { openerPhotoPlan } from "../src/lib/book/photo-pages";
import { openerFit } from "../src/lib/book/opener-fit";

for (const id of ["a5", "square"]) {
  const f = getFormat(id);
  test(id + " uses the same single source front and wrap, with a crop that is editable", () => {
    for (const geom of [coverFrontGeometry(f), coverSpreadGeometry(f, 128)]) {
      for (const photos of [[], ["fixture.jpg"], [{ href: "fixture.jpg", width: 2400, height: 1600, frame: { x: .62, y: .28, zoom: 1.55 } }]]) {
        const slots: {filled:boolean;slot:number;rect:{w:number;h:number}}[] = [];
        const svg = renderCoverSvg(polaroidSunPrint, geom, { uid: "study", photos, onSlot: (s) => slots.push(s) });
        expect(slots).toHaveLength(1);
        expect(slots[0]).toMatchObject({ slot: 0, filled: photos.length === 1 });
        expect(slots[0].rect.w).toBeGreaterThan(geom.front.w * .9);
        expect(svg.includes("NaN")).toBe(false);
        if (photos.length) {
          expect(svg).toContain('href="fixture.jpg"');
          expect(svg).not.toMatch(/ filter=|feColorMatrix/);
        }
      }
    }
  });
  test(id + " reserves text above the bleed, fits long author copy without changing the other themes", () => {
    const shot = openerPhotoPlan(f, memoriesSunPrint)!;
    expect(shot.img.y).toBeGreaterThan(f.heightMm * .5);
    expect(shot.img.y + shot.img.h).toBe(f.heightMm + 3);
    expect(shot.textBottom!).toBeGreaterThan(shot.textTop);
    expect(shot.card).toBeNull();
    const short = openerFit(f, memoriesSunPrint, { title:"С той самой поездки", number:1, photo:true });
    const long = openerFit(f, memoriesSunPrint, { title:"Біздің жазғы естеліктеріміз ".repeat(5), epigraph:"Жаздан естелік. ".repeat(18), number:11, photo:true });
    expect(short.epigraphLines).toBeNull();
    expect(long.titleSize).toBeLessThan(short.titleSize);
  });
}
