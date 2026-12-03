"""Original procedural maps. Optional authoring only: Python 3, NumPy, Pillow with WebP.
Run from the repository root: python src/scene/art/generate.py
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

OUT = Path("public/art")
OUT.mkdir(parents=True, exist_ok=True)


def sat(x):
    return np.clip(x, 0, 1)


def smooth(x):
    t = sat(x)
    return t*t*(3-2*t)


def mix(a, b, t):
    return a + (b-a)*t


def color(a, b, t):
    return mix(np.asarray(a, "f"), np.asarray(b, "f"), t[..., None])


def grid(w, h):
    y, x = np.mgrid[:h, :w].astype("f")
    return (x+.5)/w, (y+.5)/h


def noise(x, y, width, height, seed):
    # Periodic value noise wraps at the longitude seam.
    table = np.random.default_rng(seed).uniform(-1, 1, (height, width)).astype("f")
    x, y = x*width, y*height
    i, j = np.floor(x).astype("i"), np.floor(y).astype("i")
    u, v = smooth(x-i.astype("f")), smooth(y-j.astype("f"))
    a, b, c, d = i % width, (i+1) % width, j % height, (j+1) % height
    return mix(mix(table[c, a], table[c, b], u), mix(table[d, a], table[d, b], u), v)


def cloud(x, y, freq, seed, layers=6, decay=.6, stretch=2):
    result = 0
    for n in range(layers):
        f = freq * 2**n
        result += decay**n * noise(x, y, f, max(1, round(f/stretch)), seed+n)
    return result


def nebula():
    x, y = grid(2400, 1440)
    # Turbulent dust lanes split a diagonal band of luminous gas.
    a = cloud(x, y, 5, 10, 7)
    b = cloud(x, y, 6, 30, 7)
    u, v = x + .044*a, y + .071*b
    dust = cloud(u, v, 11, 60, 8, .68)
    gas = cloud(u+.015*dust, v+.024*dust, 16, 80, 7, .67)
    wisps = cloud(u, v, 41, 100, 6, .71)
    path = y-.51 + .66*(x-.50) + .06*np.sin(9*x) + .068*b + .022*dust
    lane = np.exp(-(path/.088)**2)
    band = np.exp(-(path/.245)**2)
    rim = np.exp(-((abs(path)-.089)/.047)**2)
    light = (.4+.6*np.exp(-((x-.52)/.32)**2))
    smoke = smooth(.41+.44*dust+.26*gas+.09*wisps)
    veil = (.045 + band*.55 + rim*.42)*light * (.22+smoke)
    glow = smooth(.12+.5*gas+.22*wisps)*band*light
    warmth = smooth(.57+.5*a+.14*gas) * (lane+.25*rim)
    blackout = 1-.91*lane*smooth(.68-.49*dust-.22*wisps)
    sky = color([3, 5, 13], [11, 15, 31], band)
    sky += blackout[..., None] * (
        veil[..., None] * color([28, 52, 109], [81, 42, 105], smooth(.45+.49*b))
        + glow[..., None] * color([55, 82, 148], [108, 83, 136], smooth(.5+.4*a))
        + (warmth*(.35+smoke+glow))[..., None] * [155, 85, 45])
    # A dense field of unresolved distant stars. Larger pinpoints are rendered
    # separately in screen space so they stay sharp across display sizes.
    rng = np.random.default_rng(131)
    sky += rng.normal(0, .8, x.shape)[..., None]
    mask = rng.random(x.shape) < .012+.15*band*smoke
    sky[mask] += rng.exponential(17, (mask.sum(), 1))
    return sky


def relief(h, strength):
    dx = np.roll(h, 2, axis=1)-np.roll(h, -2, axis=1)
    dy = np.roll(h, 1, axis=0)-np.roll(h, -1, axis=0)
    return np.tanh((dx+dy)*strength)[..., None]


def surface(name):
    x, y = grid(1536, 768)
    u = x+.024*cloud(x, y, 8, 12)
    v = y+.045*cloud(x, y, 7, 22)
    h = cloud(u, v, 10, 35, 8, .61)
    rock = cloud(u, v, 43, 47, 6, .71)
    if name == "ringed":
        # Wind shear stretches turbulent vortices into cream and ochre belts.
        t = y+.013*cloud(x, y, 10, 61, stretch=.22)+.0018*rock
        bands = cloud(x*.0, t, 2, 72, 8, .71, .064)
        sand = color([128, 77, 48], [255, 232, 185], sat(.56+.54*bands))
        return sand + (rock*9 + 5*np.sin(t*610))[..., None]
    if name == "ocean":
        elevation = h+.15*rock+.32
        sea = color([11, 47, 108], [30, 127, 198], sat(.45+.48*h))
        sea = color(sea, [51, 183, 202], smooth((elevation+.19)*5))
        land = color([41, 90, 94], [160, 152, 118], smooth(.19+elevation*.62))
        land += relief(elevation, 3)*55
        base = color(sea, land, smooth(elevation*18))
        # Curl the cloud deck around local weather systems.
        a, b = x.copy(), y.copy()
        for cx, cy in [(.26, .38), (.8, .6), (.52, .26), (.13, .74)]:
            dx, dy = 2*(x-cx), y-cy
            angle = 2.6*np.exp(-(dx*dx+dy*dy)/.015)
            a += (dx*(np.cos(angle)-1)-dy*np.sin(angle))/2
            b += dy*(np.cos(angle)-1)+dx*np.sin(angle)
        clouds = cloud(a+.012*rock, b+.03*h, 21, 91, 7, .68, 1.1)
        snow = smooth((abs(y-.5)-.355+.035*rock)*14)
        return color(base, [243, 249, 255], np.maximum(snow, smooth((clouds-.025)*1.18)))
    # Narrow ridges and displaced rock read as fissures on ice and basalt.
    cracks = np.exp(-((h+.13*rock)*26)**2)
    ridge = abs(h)+.29*rock
    if name == "ice":
        frost = color([28, 102, 130], [216, 250, 243], smooth(.33+.69*ridge))
        return frost + relief(ridge, 3)*29 - cracks[..., None]*37
    lava = color([75, 33, 28], [232, 101, 41], smooth(.09+.91*ridge))
    return lava + relief(ridge, 3)*47 + (cracks*smooth(.5+rock))[..., None]*[180, 85, 13]


def thumbnail(name, rgb):
    # Orthographic projection of the same globe for DOM-only navigation.
    ringed = name == "ringed"
    x, y = grid(384, 384)
    radius = 1.77 if ringed else 1.02
    x, y = (2*x-1)*radius, (1-2*y)*radius
    r2 = x*x+y*y
    z = np.sqrt(sat(1-r2))
    angle = .36 if ringed else -.21
    u = x*np.cos(angle)+y*np.sin(angle)
    v = y*np.cos(angle)-x*np.sin(angle)
    sx, cx = np.sin(.28), np.cos(.28)
    lon = np.arctan2(z*cx-v*sx, -u)/(2*np.pi) % 1
    lat = np.arccos(np.clip(v*cx+z*sx, -1, 1))/np.pi
    h, w = rgb.shape[:2]
    albedo = rgb[np.minimum(h-1, (h*lat).astype(int)), (w*lon).astype(int) % w]
    day = -.81*x+.47*y+.32*z
    air = {"ringed": [255,181,102], "ocean": [68,176,255],
           "ember": [255,94,26], "ice": [82,255,237]}[name]
    limb = (.23*(1-z)**1.8+.69*(1-z)**7)*(.14+smooth((day+.31)/.79))
    pixels = albedo*(.085+sat(day+.055)**.57)[..., None] + [3,4,10] + limb[..., None]*air
    alpha = (r2<1).astype("f")
    if ringed:
        r = np.sqrt(u*u+(v/sx)**2)
        rings = smooth((r-1.17)/.21)*smooth((1.79-r)/.04)*smooth((abs(r-1.585)-.006)/.009)
        rings *= (.79+.12*np.sin(92*r)+.08*np.sin(195*r))*((v<0) | (r2>=1))
        combined = rings+alpha*(1-rings)
        pixels = color(pixels, [254,215,159], rings/np.maximum(combined, 1e-6))
        alpha = combined
    rgba = np.dstack([np.clip(pixels, 0, 255), alpha*255]).astype("uint8")
    image = Image.fromarray(rgba).resize((128, 128), Image.LANCZOS)
    image.save(OUT/f"{name}-thumb.webp", quality=91)


if __name__ == "__main__":
    names = sys.argv[1:] or ["nebula", "ringed", "ocean", "ember", "ice"]
    for name in names:
        rgb = nebula() if name == "nebula" else surface(name)
        image = Image.fromarray(np.clip(rgb, 0, 255).astype("uint8"))
        image.save(OUT/f"{name}.webp", quality=82, method=6)
        if name != "nebula":
            thumbnail(name, np.asarray(image))
        print(name, flush=True)
