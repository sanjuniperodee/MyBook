#!/usr/bin/env python3
"""Compose and light a honed mineral cross-section; no stock texture or generated image dependency."""
from pathlib import Path
from io import BytesIO
import base64

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'src/lib/book/studies/terrazzo-honed-plates.ts'

PALETTE = np.array([
    [184., 96., 76.],   # iron jasper
    [82., 112., 96.],   # green serpentine
    [69., 90., 102.],   # smoky slate
    [192., 153., 93.],  # ochre limestone
    [216., 191., 170.], # pale calcite
    [120., 91., 78.],   # walnut porphyry
], dtype=np.float32)
APRON_X, APRON_Y = .145, .11  # ~21 mm A5, same source rectangle for digital and print


def smooth(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


def clouds(rng, shape, size):
    h, w = shape
    field = rng.uniform(-1, 1, (int(h/w*size)+3, size+3)).astype(np.float32)
    return zoom(field, (h/field.shape[0], w/field.shape[1]), order=3, prefilter=True)[:h, :w]


def plate(w, h, square, opener):
    rng = np.random.default_rng(88035 + 10*square + opener)
    y0, x0 = np.linspace(-APRON_Y, 1+APRON_Y, h, dtype=np.float32), np.linspace(-APRON_X, 1+APRON_X, w, dtype=np.float32)
    y, x = np.meshgrid(y0, x0, indexing='ij')
    # Tool marks are driven by the same lithic displacement at nested scales.
    coarse, mids, grit = [clouds(rng, (h, w), s) for s in (15, 48, 162)]
    micro = rng.normal(0, 1, (h, w)).astype(np.float32)
    if opener:
        # Most of the section sits above the trim. A much quieter swatch crosses the top edge only.
        cut = .153 + .047*np.sin(3.1*x+.4) - .077*x + .020*coarse + .006*mids
        density = smooth((cut-y+.043)/.126)
        loci = [(-.015,.043,.037,1),(.10,.028,.052,0),(.25,.092,.036,2),(.42,.037,.057,3),
                (.60,.075,.047,1),(.766,.011,.053,4),(.875,.062,.058,0),(1.02,.046,.074,2)]
    else:
        # Cut rises towards the right. Hand-placed chunks trace a broken arc, not a repeating tile.
        cut = .709-.215*x + .061*np.sin(x*3.6-.42) + .025*coarse + .006*mids
        density = smooth((y-cut+.066)/.19)
        loci = [( .086,.778,.060,0),(.198,.701,.058,1),(.251,.852,.103,2),(.340,.731,.052,4),
                (.421,.780,.078,0),(.496,.900,.077,3),(.588,.725,.063,2),(.695,.658,.098,1),
                (.708,.828,.051,4),(.818,.752,.093,0),(.946,.636,.067,3),(1.02,.772,.074,2),
                (.014,.991,.060,4),(.364,1.01,.080,5),(.636,1.036,.070,2),(.922,.992,.057,1)]
    scale = 1.0 if square else 1.40
    def fit(yv, xv, r):
        # Project into physical book dimensions before fracture is applied.
        return min(1, max(0, ((np.interp(xv, x0, cut.mean(0))-yv if opener else yv-np.interp(xv, x0, cut.mean(0)))+.038+r*.48)/.10))
    # Fine screenings fill interstitial spaces; larger chunks are held apart to avoid a confetti look.
    n_big = len(loci)
    for k in range(1550 if not opener else 410):
        xx, yy = rng.uniform(-.17, 1.17), rng.uniform(-.12, .24) if opener else rng.uniform(.47, 1.12)
        r = .0025 + rng.random()**3.2*.026
        if rng.random() > fit(yy, xx, r)*.90:
            continue
        if any(np.hypot(xx-cx, (yy-cy)*scale) < size*.76+r*.55 for cx,cy,size,_ in loci[:n_big]):
            continue
        loci.append((xx, yy, r, rng.choice(6, p=[.21,.17,.16,.14,.24,.08])))

    relief = (.21*coarse + .085*mids + .034*grit).astype(np.float32)
    pale = np.array([239.,231.,216.] if not opener else [250.,246.,237.], dtype=np.float32)
    base = pale + (coarse*.9+mids*.48+grit*1.0+micro*.52)[..., None]
    paste = (density*(.32+.14*mids)).astype(np.float32)
    base += paste[..., None] * np.array([-37., -34., -29.], dtype=np.float32)
    mask_core = np.zeros_like(x)
    # Angular grains are intersecting fractured planes sampled in a warped section, with irregular edges,
    # translucent secondary lamellae, micro-pits, and individual matrix recesses.
    for index, (cx, cy, radius, mineral) in enumerate(loci[n_big:]+loci[:n_big]):
        u0, u1 = np.searchsorted(x0, [cx-radius*1.95, cx+radius*1.95]); v0, v1 = np.searchsorted(y0, [cy-radius*1.95/scale, cy+radius*1.95/scale])
        tile = np.s_[v0:v1, u0:u1]
        if u1-u0<3 or v1-v0<3: continue
        u = (x[tile]-cx)/radius
        v = (y[tile]-cy)/radius*scale
        theta = rng.uniform(0,np.pi*2)
        ts, tc = np.sin(theta), np.cos(theta)
        a, b = u*tc-v*ts, (u*ts+v*tc)*rng.uniform(1.05,1.52)
        c = coarse[tile]
        m = mids[tile]
        g = grit[tile]
        f = 2*np.arctan2(b,a)
        a = a + .056*np.sin(f*2.6+2.2*c)+.076*g
        b = b + .066*np.cos(f*2.1-2.1*m)+.047*m
        ph = rng.uniform(-.20,.20)
        planes = np.stack([a*np.cos(t)+b*np.sin(t)-rng.uniform(.68,1.11) for t in np.linspace(0,np.pi*2,7,endpoint=False)+ph])
        apparent_depth = -planes.max(axis=0) - .23*np.maximum(0, a*b+.9*g-.42)
        aa = max(.016,.86/w/radius)
        solid = smooth((apparent_depth+aa)/(2*aa))
        wall = smooth((apparent_depth+.15)/.24)
        # A capillary dark matrix and directional catch light, not an outline pasted on every fragment.
        contact = wall*(1-solid)
        grain_vein = .73*a-.49*b+.47*c+.22*m
        vein = np.exp(-np.abs(np.sin(grain_vein*(3.9+mineral*.56)+(index%7)))*8.4)
        faults = (np.maximum(0,np.sin(grain_vein*1.45+m))+.32)*g
        colour = PALETTE[mineral] + (m*9 + g*6 + vein*(11 if mineral in (0,1,3,4) else 22) + faults*15 + rng.normal(0,8))[...,None]
        if radius<.015:
            colour = colour*.87+pale*.13
        base[tile] = base[tile] * (1-(.11*contact)[...,None])
        base[tile] = base[tile]*(1-solid[...,None])+np.clip(colour,0,255)*solid[...,None]
        relief[tile] += solid * (rng.uniform(.76,1.54)+c*.36+vein*.52*g) - .44*contact
        mask_core[tile] = np.maximum(mask_core[tile],solid)
    dr, dc = np.gradient(gaussian_filter(relief,.6))
    # Softbox above left. Broad polish runs through several differently cut minerals.
    nrm = np.sqrt(1+dr*dr*2.9+dc*dc*2.9)
    sheet_light = np.clip((.93+2.1*(-.33*dr-.63*dc))/nrm,.49,1.13)
    streak = gaussian_filter(mask_core,2.8)*np.exp(-((y-(.61+.21*x))/ .115)**2)*.12
    broad = .993 + .028*np.exp(-((x+.30*y-.61)/.55)**2)-.046*np.maximum(0,(x-.40)*(.2+y))
    rgb = (base*(sheet_light*broad + .04)[...,None]+(streak*18)[...,None]).clip(0,255)
    # Chose a restrained ink load and stable paper-tone outside the swatch; the plain side stays matte.
    if opener:
        alpha = smooth((.285-y)/.110)
        rgb = pale + (rgb-pale)*alpha[...,None]
        rgb[y>.286] = pale
    return Image.fromarray(rgb.astype(np.uint8),'RGB')


def data_line(name, im, quality):
    stream = BytesIO()
    im.save(stream,'JPEG',quality=quality,optimize=True,subsampling=0)
    raw = base64.b64encode(stream.getvalue()).decode()
    chunks = [raw[i:i+1800] for i in range(0,len(raw),1800)]
    return 'export const '+name+' = "data:image/jpeg;base64," +\n  '+' +\n  '.join('"'+chunk+'"' for chunk in chunks)+';\n'


def main():
    exports = ['/** Reproducible RGB mineral plates: scripts/design-terrazzo-honed.py (source, not photographs). */\n',
               f'export const HONED_OVERSCAN = [{APRON_X}, {APRON_Y}] as const;\n']
    for square,suffix,w,h in [(False,'A5',1700,2310),(True,'SQUARE',2080,1980)]:
        exports.append(data_line('HONED_COVER_'+suffix, plate(w,h,square,False),83))
        # Render only the painted upper band and its press overscan, leaving the rest native paper.
        im=plate(w, h, square, True)
        cropped=im.crop((0,0,w,round(h*(.300+APRON_Y)/(1+2*APRON_Y))))
        exports.append(data_line('HONED_CHAPTER_'+suffix, cropped,82))
    TARGET.write_text(''.join(exports),encoding='ascii')


if __name__ == '__main__':
    main()
