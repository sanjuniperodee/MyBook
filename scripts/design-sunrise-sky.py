"""Original continuous watercolor/light field, not a photograph or a place."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import numpy as np
from PIL import Image

W,H=1044,1460
rand=np.random.default_rng(68107)
x,y=np.meshgrid(np.linspace(0,1,W,dtype=np.float32),np.linspace(0,1,H,dtype=np.float32))
def n(w,h):
    field=Image.fromarray(np.uint8(rand.uniform(0,255,(h,w))))
    return np.asarray(field.resize((W,H),Image.Resampling.BICUBIC),dtype=np.float32)/255-.5
def smooth(lo,hi,v):
    t=np.clip((v-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)
def rgb(v): return np.array(v,dtype=np.float32)[None,None,:]
def blend(over,alpha):
    global field
    a=np.clip(alpha,0,1)[:,:,None]
    field=field*(1-a)+rgb(over)*a

cld=n(12,21)*.53+n(23,39)*.237+n(43,65)*.13+n(92,136)*.063+n(211,316)*.022
soft=n(4,5)*.63+n(8,11)*.28+n(19,27)*.09
warp=n(8,12)*.725+n(18,27)*.275
sky_st=[0,.32,.58,.745,1]
sky_pal=np.array([[191,183,203],[215,197,207],[242,197,185],[250,205,163],[223,156,168]],dtype=np.float32)
field=np.stack([np.interp(y,sky_st,sky_pal[:,i]) for i in range(3)],axis=-1)
blend([243,218,213],.46*np.exp(-((x-.36)/.53)**2-((y-.15)/.48)**2))
blend([164,155,195],.29*np.exp(-((x-.98)/.50)**2-((y-.12)/.46)**2))
# Light paints the sky before any cloud; the disk is small and barely through low fog.
sun_x,sun_y=.695,.635
du=(x-sun_x)*1.05; dv=(y-sun_y)*H/W
rr=np.hypot(du,dv)
blend([255,189,114],.54*np.exp(-((du/.325)**2+(dv/.20)**2)))
blend([255,211,132],.63*np.exp(-((du/.151)**2+(dv/.104)**2)))
blend([255,233,172],.78*np.exp(-(rr/.079)**1.37))
rim=1-smooth(.017,.026,rr)
blend([255,248,205],.86*rim)
# Thin wind-bent veils; tilted eastward, broken by the same multi-scale water flow.
veils=[
 (-.09,.055,.53,.072,.33,[161,145,185],[243,185,175],.24),
 (+.022,.06,.748,.081,.47,[162,128,161],[231,157,154],.69),
 (-.038,.027,.828,.12,.81,[155,124,165],[246,180,154],.71),
 (+.037,.022,.927,.104,.63,[137,111,156],[237,166,158],.42),
]
for j,(tilt,amp,center,radius,weight,shadow,warm,opaque) in enumerate(veils):
    drift=tilt*(x-.5) + amp*np.sin((x*(2.3+.73*j)+.44*j)*np.pi)
    jitter=(cld*.32+warp*.11+soft*.19)*(j*.1+.86)
    u=(y-center+drift+jitter)/radius
    core=(np.maximum(0,1-abs(u))**(.57+j*.12))*(.73+cld*.99)
    across=.53+.47*np.sin((x*.91+.06+j*.09)*np.pi)**2
    dens=smooth(.17,.63,core*across)*weight
    # Local luminous lips where translucent cloud is between sun and camera.
    lip=smooth(.08,.31,core)*(1-smooth(.31,.72,core))*np.exp(-((x-sun_x)/.37)**2)*(.79-j*.14)
    blend(warm,lip*.61);blend(shadow,dens*opaque)
# Small diffuse rays obey the original watercolor palette, never draw terrain.
blow=.22*(np.maximum(0,cld+.13))*np.exp(-((y-.62-.02*np.sin(x*8))/.17)**2)
blend([254,203,174],blow)
# Fine paper tooth: only sub-pixel luminance grain, no overlay texture or brown distress.
grain=rand.normal(0,.63,(H,W))+n(340,510)*1.67
img=Image.fromarray(np.uint8(np.clip(field+grain[:,:,None],0,255)),"RGB")
buf=BytesIO(); img.save(buf,format='JPEG',quality=89,optimize=True,progressive=False)
Path('src/lib/book/studies/sunrise-light-wash.ts').write_text(
    '// Artwork made with scripts/design-sunrise-sky.py; not an image of a particular place.\n'
    'export const SUNRISE_WASH="data:image/jpeg;base64,'+b64encode(buf.getvalue()).decode('ascii')+'";\n')
