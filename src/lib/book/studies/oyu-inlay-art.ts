/** Fabric intarsia/woodcut proof derived from the original RAM outline, with actual inlay silhouettes. */
import { RAM } from "../motifs";
import { n, rng } from "../covers/svg-kit";
import type { Point, Shape } from "../interior-art/geometry";
import type { ArtContext } from "../interior-art/opener-art";
const at = (x: number, y: number): Point => ({ x, y });
const xy = (p: Point) => n(p.x) + " " + n(p.y);
const dpath = (pts: Point[], close = false) => "M" + pts.map(xy).join("L") + (close ? "Z" : "");
function branches() {
    // RAM is a normalized M/L/C path, not a newly invented badge. A change in the source motif
    // propagates to the centreline, the relief on either side and each individual couching stitch.
    const words = RAM.match(/[MLC]|-?(?:\d+(?:\.\d+)?|\.\d+)/g) ?? [];
    let i = 0, p = at(0, 0);
    const result: Point[][] = [];
    let pts: Point[] = [];
    const next = () => at(Number(words[i++]), Number(words[i++]));
    while (i < words.length) {
        const c = words[i++];
        if (c === "M") {
            if (pts.length)
                result.push(pts);
            p = next();
            pts = [p];
        }
        else if (c === "L") {
            const to = next(), from = p;
            for (let j = 1; j <= 9; j++) {
                const t = j / 9;
                pts.push(at(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t));
            }
            p = to;
        }
        else if (c === "C") {
            const a = next(), b = next(), e = next(), s = p;
            for (let j = 1; j <= 14; j++) {
                const t = j / 14, u = 1 - t;
                pts.push(at(u * u * u * s.x + 3 * u * u * t * a.x + 3 * u * t * t * b.x + t * t * t * e.x, u * u * u * s.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t * t * t * e.y));
            }
            p = e;
        }
        else
            throw new Error("Unsupported Oyu centreline command");
    }
    if (pts.length)
        result.push(pts);
    return result;
}
const paths = branches();
type Blade = {
    outline: Point[];
    spine: Point[];
};
function blades(cx: number, cy: number, scale: number, turns: number[]): Blade[] {
    const out: Blade[] = [];
    for (const turn of turns) {
        const ca = Math.cos(turn * Math.PI / 2), sa = Math.sin(turn * Math.PI / 2);
        for (let b = 0; b < paths.length; b++) {
            const rail = paths[b].map(({ x, y }) => { const X = (x - .5) * scale, Y = (y - .95) * scale; return at(cx + X * ca - Y * sa, cy + X * sa + Y * ca); });
            const ls = [0];
            for (let j = 1; j < rail.length; j++)
                ls.push(ls[j - 1] + Math.hypot(rail[j].x - rail[j - 1].x, rail[j].y - rail[j - 1].y));
            const L: Point[] = [], R: Point[] = [];
            for (let j = 0; j < rail.length; j++) {
                const pre = rail[Math.max(0, j - 1)], post = rail[Math.min(j + 1, rail.length - 1)], dx = post.x - pre.x, dy = post.y - pre.y, den = Math.hypot(dx, dy) || 1;
                const t = ls[j] / ls[ls.length - 1];
                // Broad blade at the root, a swell after the turn, thin curled ends. This is a cut piece of felt, not stroked wire.
                const halfWidth = scale * (b < 2 ? (.054 + .026 * Math.sin(t * 2.1 * Math.PI)) * (1 - .84 * t) : b === 2 ? .052 * (.79 + .18 * Math.cos(t * 2 * Math.PI)) : .033 * (1 - .80 * t));
                const bias = halfWidth * .12 * Math.sin(t * 2.3 * Math.PI);
                L.push(at(rail[j].x - dy / den * (halfWidth + bias), rail[j].y + dx / den * (halfWidth + bias)));
                R.push(at(rail[j].x + dy / den * (halfWidth - bias), rail[j].y - dx / den * (halfWidth - bias)));
            }
            out.push({ outline: [...L, ...R.reverse()], spine: rail });
        }
    }
    return out;
}
const stroke = (d: string, colour: string, width: number): Shape => ({ kind: "path", d, stroke: colour, width: n(width), round: true });
const fill = (d: string, colour: string): Shape => ({ kind: "path", d, fill: colour });
/** Intersections with a scanline through real cutouts (not a rectangle of noise over lettering). */
function grain(pieces: Blade[], step: number, seed: number, press: boolean): string {
    const rand = rng(seed), frags: string[] = [];
    for (const blade of pieces) {
        const poly = blade.outline;
        const lo = Math.min(...poly.map(p => p.y)), hi = Math.max(...poly.map(p => p.y));
        for (let y = lo + rand() * step; y < hi; y += step * (.78 + rand() * .42)) {
            const xx: number[] = [];
            for (let j = 0, last = poly.length - 1; j < poly.length; last = j++) {
                const a = poly[last], b = poly[j];
                if ((a.y > y) !== (b.y > y))
                    xx.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
            }
            xx.sort((a, b) => a - b);
            for (let j = 0; j + 1 < xx.length; j += 2) {
                let x = xx[j] + (.15 + rand() * .25) * step;
                const end = xx[j + 1] - .18 * step;
                while (x < end) {
                    const le = (press ? 3.2 + rand() * 6.6 : .8 + rand() * 2.4) * step, finish = Math.min(end, x + le), dip = (rand() - .5) * .12 * step;
                    if (finish - x > step * .52)
                        frags.push(`M${n(x)} ${n(y)}Q${n((x + finish) / 2)} ${n(y + dip)} ${n(finish)} ${n(y + dip / 3)}`);
                    x = finish + (.48 + rand() * 3.1) * step;
                }
            }
        }
    }
    return frags.join("");
}
/** Staggered short needle runs rather than a uniform dashed stroke. */
function stitches(pieces: Blade[], scale: number): string {
    const s: string[] = [];
    const rand = rng(60102);
    for (const b of pieces) {
        let accum = 0, next = scale * .069;
        let start: Point | undefined;
        for (let j = 1; j < b.spine.length; j++) {
            const p = b.spine[j], prev = b.spine[j - 1], len = Math.hypot(p.x - prev.x, p.y - prev.y);
            accum += len;
            if (accum >= next) {
                if (start) {
                    s.push(dpath([start, p]));
                    start = undefined;
                    next = scale * (.046 + .024 * rand());
                }
                else {
                    start = p;
                    next = scale * (.018 + .014 * rand());
                }
                accum = 0;
            }
        }
    }
    return s.join("");
}
export function inlayMotif(cx: number, cy: number, scale: number, reverse: boolean, turns = [0, 1, 2, 3]): Shape[] {
    const cuts = blades(cx, cy, scale, turns), d = cuts.map(p => dpath(p.outline, true)).join(""), k = scale / 54;
    const base = reverse ? "#123B32" : "#E7DAB5", foot = reverse ? "#173A2E" : "#082A25", selvedge = reverse ? "#527462" : "#927B54", fibre = reverse ? "#2F5445" : "#C7B690";
    const result: Shape[] = [
        { kind: "path", d, fill: foot, transform: `translate(${n(.36 * k)} ${n(.62 * k)})` },
        stroke(d, selvedge, .39 * k), fill(d, base),
        stroke(grain(cuts, .83 * k, 4049, false), fibre, .12 * k),
        stroke(stitches(cuts, scale), reverse ? "#9F9C73" : "#A18550", .22 * k)
    ];
    const r = scale * .071;
    const centre = dpath([at(cx, cy - r), at(cx + r * .81, cy), at(cx, cy + r), at(cx - r * .81, cy)], true);
    result.push(fill(centre, reverse ? "#D6C798" : "#2E5243"));
    return result;
}
/** Single, enlarged block print at the head of a chapter, not another copy of the cover medallion.
 * The second ink registers 0.48 mm lower; wood-grain cuts are restricted to the actual silhouette.
 */
export function oyuBlockPrint(ctx: ArtContext): Shape[] {
    const { w, h, k, flowTop, palette } = ctx;
    const s = Math.min(w * .80, flowTop * 1.02);
    const cx = -w * .036, cy = Math.min(h * .11, flowTop * .25), cuts = blades(cx, cy, s, [1]);
    const d = cuts.map(p => dpath(p.outline, true)).join("");
    const arr: Shape[] = [
        { kind: "path", d, fill: "#7E885F", transform: `translate(${n(.34 * k)} ${n(.60 * k)})` },
        fill(d, "#D0BE8E"), stroke(grain(cuts, .77 * k, 45813, true), "#49654F", .19 * k),
    ];
    // Small reset of the tool at the outer tail: an edition mark cut from the same horn, not an interface glyph.
    const mark = blades(w * .845, h * .895, 6.8 * k, [0, 1, 2, 3]);
    arr.push(fill(mark.map(p => dpath(p.outline, true)).join(""), palette.ornament));
    return arr;
}
