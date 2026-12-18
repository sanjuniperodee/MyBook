/** One illustrated Deco vestibule. Common plate coordinates are deliberately architectural, not decorative wallpaper. */
import { n } from "../covers/svg-kit";
import type { Shape } from "../interior-art/geometry";
import type { ArtContext } from "../interior-art/opener-art";
const pt = (x: number, y: number) => n(x) + " " + n(y);
const poly = (points: number[][]) => "M" + points.map(([x, y]) => pt(x, y)).join("L") + "Z";
const stroke = (d: string, c: string, w: number, a = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${a}"/>`;
const fill = (d: string, c: string, a = 1) => `<path d="${d}" fill="${c}" fill-opacity="${a}"/>`;
const ellipse = (x: number, y: number, rx: number, ry: number, c: string) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${c}"/>`;
interface Aperture {
    rx: number;
    ry: number;
    spring: number;
    base: number;
}
const X = 51.9;
function arch({ rx, ry, spring: y, base }: Aperture) {
    return `M${pt(X - rx, base)}V${n(y)}A${n(rx)} ${n(ry)} 0 0 1 ${pt(X + rx, y)}V${n(base)}Z`;
}
function lining(a: Aperture, b: Aperture) {
    return `M${pt(X - a.rx, a.base)}V${n(a.spring)}A${n(a.rx)} ${n(a.ry)} 0 0 1 ${pt(X + a.rx, a.spring)}V${n(a.base)}L${pt(X + b.rx, b.base)}V${n(b.spring)}A${n(b.rx)} ${n(b.ry)} 0 0 0 ${pt(X - b.rx, b.spring)}V${n(b.base)}Z`;
}
function reveal(a: Aperture, b: Aperture, phi0: number, phi1: number) {
    const p = (t: number, r: Aperture) => pt(X + r.rx * Math.cos(t), r.spring + r.ry * Math.sin(t));
    return `M${p(phi0, a)}A${n(a.rx)} ${n(a.ry)} 0 0 1 ${p(phi1, a)}L${p(phi1, b)}A${n(b.rx)} ${n(b.ry)} 0 0 0 ${p(phi0, b)}Z`;
}
export function foyerPlate(uid: string): string {
    const radial = (name: string, cx: number, cy: number, rx: number, stops: Array<[
        number,
        string,
        number
    ]>) => `<radialGradient id="${uid + name}" cx="${cx}" cy="${cy}" r="${rx}" gradientUnits="userSpaceOnUse">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</radialGradient>`;
    const linear = (name: string, [x1, y1, x2, y2]: number[], stops: Array<[
        number,
        string
    ]>) => `<linearGradient id="${uid + name}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
    const G = (s: string) => `url(#${uid + s})`;
    const sections: Aperture[] = [
        { rx: 38.3, ry: 34, spring: 47.2, base: 91.5 },
        { rx: 34.9, ry: 30.5, spring: 49.3, base: 89.5 },
        { rx: 31.1, ry: 27.2, spring: 51.2, base: 87.3 },
        { rx: 27.0, ry: 24.2, spring: 52.4, base: 84.7 },
        { rx: 22.7, ry: 20.4, spring: 53.8, base: 81.1 },
        { rx: 19.5, ry: 17.4, spring: 55.0, base: 78.4 },
        { rx: 15.8, ry: 14.9, spring: 56.2, base: 75.4 },
    ];
    const a = sections[0], z = sections[sections.length - 1];
    const reflection = `<linearGradient id="${uid}reflection" gradientUnits="userSpaceOnUse" x1="40" x2="73" y1="75" y2="104"><stop stop-color="#F1DDB2" stop-opacity=".37"/><stop offset=".45" stop-color="#D4BA8C" stop-opacity=".18"/><stop offset="1" stop-color="#A98F69" stop-opacity="0"/></linearGradient>`;
    const wallFade = `<linearGradient id="${uid}decay" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="4" y2="112"><stop stop-color="#000"/><stop offset=".14" stop-color="#fff"/><stop offset=".86" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="${uid}fog" maskUnits="userSpaceOnUse" x="-5" y="0" width="116" height="115" mask-type="luminance"><rect width="110" height="115" fill="${G("decay")}"/></mask>`;
    let out = "<defs>" + [
        radial("wash", 54, 53, 55, [[0, "#715F4D", .5], [.57, "#414440", .34], [1, "#141A1E", 0]]),
        radial("pool", 55, 79, 38, [[0, "#BDA779", .6], [.42, "#89754E", .45], [1, "#252B2A", 0]]),
        linear("left", [17, 35, 38, 65], [[0, "#5E6158"], [.53, "#383E3E"], [1, "#776851"]]),
        linear("right", [95, 36, 68, 77], [[0, "#222C31"], [.62, "#414644"], [1, "#70614F"]]),
        linear("crown", [23, 29, 87, 36], [[0, "#A89B7E"], [.20, "#747165"], [.57, "#444A47"], [.94, "#232D33"]]),
        linear("bronze", [37, 56, 68, 76], [[0, "#E2CB9C"], [.4, "#C7AA75"], [.7, "#746446"], [1, "#4E4B40"]]),
        linear("deep", [40, 51, 66, 75], [[0, "#4B5247"], [.62, "#77705D"], [1, "#B5A17D"]]),
        linear("glass", [47, 45, 70, 61], [[0, "#D1B988"], [.61, "#A28F69"], [1, "#696650"]]),
        linear("stair", [16, 92, 88, 100], [[0, "#383E3F"], [.45, "#988263"], [.57, "#AE966F"], [1, "#3B3E3B"]]),
        linear("tread", [22, 93, 91, 105], [[0, "#545349"], [.46, "#D3C09A"], [.61, "#C9B083"], [1, "#535A51"]]),
        wallFade, reflection,
        `<clipPath id="${uid}inside"><path d="${arch(z)}"/></clipPath>`,
    ].join("") + "</defs>";
    out += `<g mask="${G("fog")}">`;
    out += ellipse(54, 53, 53, 56, G("wash"));
    // Walls and fluted jambs. Face and reveal get independent values, as an actual stone cut under raking light.
    const leftWall = poly([[0, 44], [14, 27], [20, 27], [23, 91], [2.7, 104]]);
    const rightWall = poly([[100, 31], [90, 26], [85, 27], [83, 91], [100, 103]]);
    out += fill(leftWall, "#252F33", .68) + fill(rightWall, "#252F33", .71);
    for (const side of [1, -1]) {
        const x = side === 1 ? 10.4 : 93.6;
        out += fill(poly([[x, 37], [x + 6 * side, 40], [x + 6 * side, 91], [x - 1.4 * side, 96]]), side === 1 ? "#505953" : "#3A4549");
        out += fill(poly([[x - 3 * side, 37], [x, 37], [x - 1.4 * side, 96], [x - 3 * side, 98]]), side === 1 ? "#293338" : "#161F24");
        for (let i = 0; i < 5; i++) {
            const cx = x + (.4 + i * .8) * side;
            out += stroke(`M${pt(cx, 41 + i * .35)}L${pt(cx - .51 * side, 89 + i * .55)}`, side === 1 ? "#879082" : "#61716D", .19, .64);
            out += stroke(`M${pt(cx - .24 * side, 41 + i * .35)}L${pt(cx - .75 * side, 89 + i * .55)}`, side === 1 ? "#384240" : "#202B2E", .32, .88);
        }
        // The landings' shallow, stepped toe cap is the reference to the original's Art Deco corners.
        out += fill(poly([[x - 3 * side, 90], [x + 6 * side, 90], [x + 6 * side, 93], [x + 8 * side, 93], [x + 8 * side, 95], [x + 11 * side, 95], [x + 11 * side, 98], [x - 3 * side, 98]]), side === 1 ? "#48544E" : "#28363B");
        out += stroke(`M${pt(x - 3 * side, 90)}H${n(x + 6 * side)}V93H${n(x + 8 * side)}V95H${n(x + 11 * side)}V98`, "#A19375", .29, .64);
    }
    // Six setbacks taper to the fitted bronze frame. The segmented underside at the top is a staircase of actual
    // masonry, not more outlines: each segment has its own direction and light value.
    for (let i = 0; i < sections.length - 1; i++) {
        const p = sections[i], q = sections[i + 1];
        out += fill(lining(p, q), i % 2 === 0 ? G("crown") : "#273136");
        const left = poly([[X - p.rx, p.base], [X - p.rx, p.spring], [X - q.rx, q.spring], [X - q.rx, q.base]]);
        const right = poly([[X + p.rx, p.base], [X + p.rx, p.spring], [X + q.rx, q.spring], [X + q.rx, q.base]]);
        out += fill(left, i % 2 === 0 ? G("left") : "#3B4546") + fill(right, i % 2 === 0 ? G("right") : "#222C30");
        for (let j = 0; j < 9; j++) {
            const phi = Math.PI + j * Math.PI / 9, tint = ((i * 2 + j) % 5) / 5;
            const b = phi + Math.PI / 9 - .003;
            out += fill(reveal(p, q, phi + .004, b), j <= 3 ? "#D0B894" : "#324240", j <= 3 ? .075 + tint * .06 : .12 + tint * .067);
        }
        out += stroke(arch({ rx: p.rx, ry: p.ry, spring: p.spring, base: p.base + .05 }), i === 0 ? "#A9A48D" : "#E0CCA4", i === 0 ? .36 : .20, i % 2 === 0 ? .65 : .22);
    }
    // Fanlight is the literal original semicircle motif: real cames around semitranslucent shaped glass, and a lit lobby through the door below.
    out += `<g clip-path="${G("inside")}">` + fill(arch(z), G("deep"));
    out += fill(poly([[37.6, 75.4], [39.8, 55.7], [44.6, 57.9], [45.1, 75.4]]), "#4A5142") + fill(poly([[67.6, 76], [66.8, 55.4], [58.9, 59], [58.4, 75.4]]), "#5B5847");
    const c = G("glass");
    for (let p = 0; p < 8; p++) {
        const t = Math.PI + p * Math.PI / 8, t1 = t + Math.PI / 8, r = 15.6, ry = 14.8, tA = pt(X + r * Math.cos(t), 56 + r * .95 * Math.sin(t)), tB = pt(X + r * Math.cos(t1), 56 + r * .95 * Math.sin(t1));
        out += fill(`M${pt(X, 55.0)} L${tA} A${r} ${ry} 0 0 1 ${tB}Z`, p % 3 === 0 ? "#B7AD8C" : c);
        out += stroke(`M${pt(X, 55.0)}L${tA}`, "#544E3D", .41, .84);
        out += stroke(`M${pt(X + .26, 55.2)}L${tA}`, "#E9D7AA", .18, .82);
    }
    out += stroke("M36 55.9H68.2", "#332F28", .93) + stroke("M36 56.5H68.2", "#EFE0BD", .30, .78);
    out += fill(poly([[40.3, 75.35], [42.5, 56.8], [44.9, 56.8], [45.6, 75.35]]), G("bronze")) +
        fill(poly([[64.6, 75.35], [62.3, 56.8], [60.1, 56.8], [59.2, 75.35]]), "#464639");
    out += fill(poly([[46.4, 75.6], [46.4, 57.5], [58.6, 57.5], [58.6, 75.6]]), G("glass"), .54);
    out += stroke("M46.4 75.7V57.4H58.7V75.7M50.45 57.4V75.7M54.52 57.4V75.7", "#544D3B", .46, .86);
    out += stroke("M46.7 75.7V57.72H58.25V75.7M50.68 57.72V75.7M54.77 57.72V75.7", "#EBDBB8", .19, .77);
    out += stroke("M48.5 66.95v3.4m7.95-3.4v3.4", "#E6D2A7", .42, .88);
    // The fitted door has two tiers of etched glazing and a lower kick plate; contrast is kept below the fan.
    out += stroke("M47.04 59.09H57.91M47.04 65.34H57.91M47.04 73.8H57.91", "#E0CCA3", .14, .58);
    out += fill(poly([[50.88, 58.03], [54.21, 58.03], [54.21, 65.08], [51.14, 65.08]]), "#F1DFB7", .16);
    out += stroke("M39.15 74.93L42.02 57.55M64.2 74.91L62.1 57.55", "#D8BF8E", .17, .63);
    out += "</g>";
    // A small lit flight on the right good half of the room, with individual nosings and stone treads widening
    // toward the reader. It resolves to a quiet ink area before the title rather than continuing as a pattern.
    out += ellipse(53, 89.7, 43, 34, G("pool"));
    const lens = [{ x0: 35.8, x1: 67.6, y: 74.8 }, { x0: 33.5, x1: 70.8, y: 77.65 }, { x0: 31.2, x1: 73.9, y: 81.0 }, { x0: 28.1, x1: 77.6, y: 85.15 }, { x0: 24.4, x1: 81.5, y: 90.03 }, { x0: 19.2, x1: 86.7, y: 95.7 }, { x0: 12.3, x1: 93.4, y: 102.6 }];
    for (let i = 0; i < lens.length - 1; i++) {
        const p = lens[i], q = lens[i + 1], mid = p.y + .43 * (q.y - p.y);
        const u = { x0: p.x0 + .28 * (q.x0 - p.x0), x1: p.x1 + .28 * (q.x1 - p.x1), y: mid };
        out += fill(poly([[p.x0, p.y], [p.x1, p.y], [u.x1, u.y], [u.x0, u.y]]), G("tread"), .86 - i * .047);
        out += fill(poly([[u.x0, u.y], [u.x1, u.y], [q.x1, q.y], [q.x0, q.y]]), G("stair"), .93 - i * .042);
        out += stroke(`M${pt(u.x0, u.y)}H${n(u.x1)}`, "#E7D5AB", .20, .50 - i * .037);
        const ca = u.x0 + (u.x1 - u.x0) * .45, cb = q.x0 + (q.x1 - q.x0) * .43;
        out += stroke(`M${pt(ca, u.y)}L${pt(cb, q.y)}`, "#5A594A", .16, .44);
    }
    out += fill(poly([[46.5, 74.86], [58.9, 74.86], [72.1, 99.7], [80.6, 102.2], [42.2, 103.3], [40.9, 99.7]]), G("reflection"));
    out += stroke("M14.9 93.4L32.2 77.5L39.2 73.25M87.9 95.2L74.1 78.2L66.1 73.7", "#1C2A2D", .58, .9);
    out += stroke("M15.5 92.8L32.6 76.9L39.7 73.11M87.4 95L73.7 78L65.8 73.6", "#B3A47F", .21, .65);
    out += "</g>";
    return out;
}
/** Monochrome architectural light on paper. Rendered natively in browser/PDF rather than an art screenshot. */
export function decoFoyerOpener({ w, h, k, flowTop, palette }: ArtContext): Shape[] {
    const cx = w * .735, y = Math.min(h * .244, flowTop - 23 * k), scale = Math.min(w * .104, 16.2 * k);
    const out: Shape[] = [];
    const p = (ix: number, iy: number) => pt(cx + ix * scale, y + iy * scale);
    const ink = (d: string, stroke: string, width: number, opacity?: number): Shape => ({ kind: "path", d, stroke, width, ...(opacity ? { opacity } : {}) });
    const f = (points: number[][], fill: string): Shape => ({ kind: "path", d: "M" + points.map(([x, y]) => p(x, y)).join("L") + "Z", fill });
    // Light passing through a cutout; offset and dark share the same arc but have different jobs.
    out.push(f([[-.72, -.02], [.39, -.03], [1.08, .56], [-.24, .63]], "#EBE5D8"));
    for (let i = 0; i < 3; i++) {
        const r = .78 - i * .115, cy = .04 + i * .03;
        const d = `M${p(-r, .43)}V${n(y + cy * scale)} A${n(r * scale)} ${n((r * .89) * scale)} 0 0 1 ${p(r, cy)} V${n(y + .43 * scale)}`;
        out.push(ink(d, i === 0 ? "#91846B" : palette.ornament, i === 0 ? .36 * k : .18 * k));
    }
    out.push(ink(`M${p(-.62, .11)}H${n(cx + .62 * scale)}M${p(-.85, .45)}H${n(cx + .86 * scale)}`, palette.ornament, .22 * k));
    for (let i = 1; i <= 5; i++) {
        const a = Math.PI + i * Math.PI / 6;
        out.push(ink(`M${p(0, .096)}L${p(.51 * Math.cos(a), .103 + .505 * Math.sin(a))}`, palette.ornament, .17 * k));
    }
    return out;
}
