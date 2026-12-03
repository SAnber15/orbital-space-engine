"""Bake original planet, weather, ring and sky maps. No external source imagery.

Optional authoring tools only: Python 3, NumPy and Pillow with WebP.
From the repository root run python src/scene/art/generate.py [preset ...].
The checked-in outputs are served directly. No authoring library ships to visitors.
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

OUT = Path("public/art")
OUT.mkdir(parents=True, exist_ok=True)
TAU = np.float32(2*np.pi)


def sat(x):
    return np.clip(x, 0, 1)


def smooth(x):
    t = sat(x)
    return t*t*(3-2*t)


def mix(a, b, t):
    return a+(b-a)*t


def color(a, b, t):
    return mix(np.asarray(a, "f"), np.asarray(b, "f"), t[..., None])


def grid(w, h):
    x = (np.arange(w, dtype="f")+.5)/w
    y = (np.arange(h, dtype="f")+.5)/h
    return np.meshgrid(x, y)


def noise(x, y, width, height, seed):
    # Smooth, periodic noise. Bound the lookup table even at subpixel octaves.
    table = np.random.default_rng(seed).uniform(-1, 1, (256, 256)).astype("f")
    x, y = x*width, y*height
    i, j = np.floor(x).astype("i"), np.floor(y).astype("i")
    u, v = smooth(x-i.astype("f")), smooth(y-j.astype("f"))
    a, b, c, d = i % width % 256, (i+1) % width % 256, j % height % 256, (j+1) % height % 256
    return mix(mix(table[c, a], table[c, b], u), mix(table[d, a], table[d, b], u), v)


def fbm(x, y, freq, seed, layers=6, decay=.6, stretch=2):
    result = 0
    for n in range(layers):
        f = freq * 2**n
        result += decay**n * noise(x, y, f, max(1, round(f/stretch)), seed+n)
    return result


def save(name, rgb, width=None, quality=82):
    image = Image.fromarray(np.clip(rgb, 0, 255).astype("uint8"))
    if width:
        image = image.resize((width, width//2), Image.LANCZOS)
    image.save(OUT/f"{name}.webp", quality=quality, method=5)
    return np.asarray(Image.open(OUT/f"{name}.webp").convert("RGB"))


def swirl(x, y, storms):
    # Wind around local low-pressure centers. Stretch defines the vortex shape.
    a, b = x.copy(), y.copy()
    for cx, cy, size, stretch, strength in storms:
        dx, dy = 2*((x-cx+.5) % 1-.5), (y-cy)*stretch
        angle = strength*np.exp(-(dx*dx+dy*dy)/size**2)
        a += (dx*(np.cos(angle)-1)-dy*np.sin(angle))/2
        b += (dy*(np.cos(angle)-1)+dx*np.sin(angle))/stretch
    return a, b


def weather(x, y):
    winds = fbm(x, y, 7, 390, 5)
    a, b = swirl(x, y, [
        (.18, .59, .088, 1.1, -4.8), (.34, .32, .103, .92, 4.0),
        (.49, .65, .12, 1, -3.9), (.67, .39, .086, 1, 4.5),
        (.82, .72, .11, 1, -3.4), (.96, .28, .09, 1, 2.9)])
    a += .017*winds+.025*np.sin(b*14.)
    b += .027*winds
    front = fbm(a, b, 15, 412, 6, .62, 1.35)
    high = fbm(a+.014*front, b+.008*front, 46, 423, 6, .64, .55)
    low = fbm(x+.006*high, y+.008*high, 84, 437, 6, .69)
    broken = smooth((low+.95*front-.13)*1.35)
    cirrus = smooth((.5*high+.9*front-.13)*1.22)
    # A dense front still has optically thinner pockets between high clouds.
    billows = fbm(x+.004*low, y+.004*low, 220, 455, 4, .72)
    return sat(broken*.66+cirrus*.5)*sat(.78+.2*billows+.09*low)


def ocean(x, y):
    continent = fbm(x, y, 9, 301, 8, .61)
    coarse = fbm(x, y, 10, 320, 6)
    u = x+.024*coarse
    v = y+.048*continent
    relief = fbm(u, v, 24, 340, 7, .62)
    peaks = 1-sat(abs(fbm(u+.006*relief, v, 35, 355, 7, .56)))
    ridges = peaks**3*smooth(.53+.68*relief)
    fine = fbm(u, v, 141, 370, 5, .68)
    h = continent+.38*relief+.069*fine-.19
    latitude = abs(y-.5)+.025*coarse+.009*fine
    cap = smooth((latitude-.374)*22)
    land = smooth((h+.007)*68)
    shallows = smooth((h+.14)*6.5)
    sea = color([4, 21, 44], [9, 59, 102], sat(.68+.34*coarse+.15*relief))
    sea = color(sea, [31, 137, 152], shallows**2)
    desert = smooth(.21+.83*coarse-.29*relief+.19*fine)
    ground = color([25, 58, 40], [182, 133, 84], desert)
    ground = color(ground, [123, 119, 101], sat(ridges*1.18))
    ground += (fine*8+relief*6)[..., None]
    snow = smooth((ridges+.65*latitude+.09*fine-.8)*6)
    ground = color(ground, [226, 232, 232], snow)
    albedo = color(color(sea, ground, land), [224, 238, 243], cap)
    altitude = sat(.13+.19*h+.68*ridges+.045*fine)*land
    # R = land mask, G = optical cloud thickness, B = terrain height.
    detail = np.stack([np.maximum(land, cap), weather(x, y), altitude], axis=-1)
    return albedo, detail


def impacts(height, seed, count):
    # Bowl, raised rim and ejecta apron, adjusted for latitude and wrapped at 0°.
    rng = np.random.default_rng(seed)
    h, w = height.shape
    ejecta = np.zeros_like(height)
    for _ in range(count):
        x, y = rng.uniform(0, w), rng.uniform(.08*h, .92*h)
        radius = min(.064*h, 2*rng.pareto(1.2)+1.5)
        sx = max(.27, np.sin(np.pi*y/h))
        ix = np.arange(int(x-2*radius/sx), int(x+2*radius/sx)+1)
        iy = np.arange(max(0, int(y-2*radius)), min(h, int(y+2*radius)+1))
        r = np.hypot((ix-x)*sx, (iy[:, None]-y))/radius
        rim = np.exp(-((r-.93)/.12)**2)
        apron = np.exp(-((r-1.04)/.42)**2)
        bowl = smooth((.95-r)*2.6)
        window = np.ix_(iy, ix % w)
        weight = .13+.28*min(1, radius/52)
        height[window] += weight*(.47*rim+.12*apron-.61*bowl)
        ejecta[window] += .24*apron-.19*bowl
    return ejecta


def terrain(x, y, icy):
    a = fbm(x, y, 7, 12, 7)
    b = fbm(x, y, 13, 25, 7)
    u, v = x+.025*a, y+.05*b
    high = fbm(u, v, 15, 40, 8, .61)
    fine = fbm(u, v, 125, 51, 5, .72)
    ridges = abs(fbm(u+.012*high, v, 29, 65, 7, .62))
    height = .47+.12*high+.13*ridges+.025*fine
    if icy:
        # Intersecting fractures in the shell. The dark core sits between
        # reflective ridges separated by just a few texels.
        fractures = np.zeros_like(x)
        rim = np.zeros_like(x)
        for seed, slope in enumerate((.32, -1.1, 2.3, -.6, .075), 100):
            shear = fbm(x, y, 10, seed, 5, .44)
            # Shallow, long shear faults with discontinuous secondary cracks.
            strand = (4*x+slope*y+.034*shear+.0025*fine+seed*.71) % 1
            distance = abs(strand-.5)
            depth = smooth(.58+.5*fbm(x,y,13,seed+22,4))
            fractures += np.exp(-(distance/.0065)**2)*depth
            rim += np.exp(-((distance-.011)/.004)**2)*depth
        hairline = abs(fbm(x+.002*b, y+.003*a, 18, 130, 6, .43))
        fractures += .42*np.exp(-(hairline/.019)**2)
        base = color([30, 94, 116], [202, 225, 227], smooth(.53+.4*high+.2*ridges))
        base += (fine*12+rim*25)[..., None]
        albedo = color(base, [17, 64, 83], sat(fractures*.75))
        height += .065*rim-.115*fractures
    else:
        canyon = abs(fbm(u, v, 12, 82, 7, .5))
        fault = np.exp(-(canyon/.052)**2)*smooth(.25+.76*a)
        height -= .17*fault
        ejecta = impacts(height, 96, 5200)
        basalt = smooth(.42+.46*a+.35*high+.1*fine)
        base = color([73, 44, 38], [192, 96, 52], basalt)
        dust = smooth(.05+.56*b+.16*fine-.32*ridges)
        albedo = color(base, [224, 146, 86], dust)
        albedo += (fine*10+ejecta*79-fault*24)[..., None]
    # A neutral grayscale height map avoids chroma subsampling artifacts.
    return albedo, sat(height)


def belts(x, y):
    # Shear zonal bands into turbulent plumes and oval storms.
    rng = np.random.default_rng(203)
    storms = [(.20, .573, .043, 2.0, -3.8), (.77, .395, .037, 1.8, 3.2)]
    for _ in range(61):
        storms.append((rng.random(), rng.uniform(.12,.87), rng.uniform(.008,.028),
                       rng.uniform(1.45,2.7), rng.choice([-1,1])*rng.uniform(1.6,3.6)))
    a, b = swirl(x, y, storms)
    turbulence = fbm(a, b, 16, 232, 7, .61, .36)
    t = b+.009*turbulence
    shear = .048*np.sin(t*54)+.022*np.sin(t*161)
    flow = fbm(a+shear, t, 23, 245, 7, .62, .26)
    t += .004*flow
    band = fbm(x*0, t, 2, 258, 8, .72, .07)
    fine = fbm(a+shear, t, 112, 270, 5, .69, .35)
    base = color([124, 69, 37], [246, 223, 179], sat(.54+.63*band+.12*flow))
    haze = smooth((abs(y-.5)-.21)*4.5)
    base = color(base, [119, 145, 157], .68*haze)
    base += (7*flow+6*fine+4*np.sin(t*1030))[..., None]
    return base


def sky_strip(x, y, rng):
    # A complete equirectangular field, including behind the opening camera.
    # The center looks down -Z. Keep diffuse light low to expose the dust lanes.
    lon = TAU*(x-.5)
    a = fbm(x, y, 19, 610, 7, .64)
    b = fbm(x, y, 23, 629, 7, .63)
    u, v = x+.008*a, y+.014*b
    dust = fbm(u, v, 55, 646, 7, .69)
    gas = fbm(u+.002*dust, v+.004*dust, 73, 662, 6, .63)
    grain = fbm(u, v, 246, 677, 5, .71)
    offset = y-.51+.17*np.sin(lon)+.019*np.sin(2*lon)
    ridge = offset+.013*b+.006*dust
    core = .23+.77*np.exp(-((x-.464)/.118)**2)
    disc = np.exp(-(ridge/.061)**2)
    lane = np.exp(-(ridge/.019)**2)
    density = smooth(.39+.35*gas+.23*dust+.12*grain)
    extinction = np.exp(-lane*(1.7+1.45*smooth(.6-.52*dust)))
    extinction *= .28+.72*smooth(.64+.52*dust+.14*grain)
    luminous = disc*core*extinction*(.25+density)
    warm = smooth(.32+.56*a+.23*gas+.13*grain)
    dust_color = color([53, 70, 105], [173, 127, 88], warm)
    diffuse = np.exp(-(offset/.14)**2)*(.33+.39*core)
    sky = color([2, 4, 9], [11, 17, 31], diffuse)
    sky += luminous[..., None]*dust_color
    # Sparse blue-violet and dusty rose emission clouds beyond the stellar disk.
    cloud = smooth(.05+.33*a+.42*gas+.13*grain)*diffuse
    sky += cloud[..., None]*color([12, 24, 67], [55, 18, 37], warm)
    cap = smooth(np.minimum(y,1-y)*8)
    sky = color([3, 5, 11], sky, cap)
    sky += rng.normal(0, .66, x.shape)[..., None]
    # Unresolved stars are baked into the sky. Brighter stars have their own
    # depth layers and angular sizes in the renderer.
    mask = rng.random(x.shape) < (.013+.31*luminous+.03*disc)*cap
    tint = color([.66,.78,1.], [1.,.77,.57], rng.random(mask.sum()))
    sky[mask] += tint*rng.exponential(36, (mask.sum(), 1))
    return np.clip(sky, 0, 255).astype("uint8")


def sky():
    rng = np.random.default_rng(981)
    width, height, strip = 4096, 2048, 256
    x, y = grid(width, strip)
    return np.concatenate([sky_strip(x, (y*strip+j)/height, rng)
                           for j in range(0, height, strip)])


def rings():
    # A single radial optical-depth profile drives both visible suspended
    # dust and its cast shadow. GPU mipmaps integrate unresolved divisions.
    x = (np.arange(2048, dtype="f")+.5)/2048
    rng = np.random.default_rng(812)
    particles = np.zeros_like(x)
    for scale in (6, 21, 84, 300, 1100):
        particles += np.interp(x, np.linspace(0,1,scale), rng.normal(0,.085,scale))
    inner = .16*smooth(x/.09)+.57*smooth((x-.21)/.025)
    outer = mix(inner, .39, smooth((x-.665)/.025))
    depth = sat(outer+particles*1.28)*smooth(x/.07)*smooth((1-x)/.035)
    for center, width in [(.19,.009), (.38,.004), (.655,.018), (.841,.004), (.944,.007)]:
        depth *= smooth((abs(x-center)-width)/.004)
    depth *= .79+.21*rng.random(x.shape)
    return np.tile(depth*255, (8,1))


def thumbnail(name, rgb, detail):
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
    if name == "ocean":
        dh, dw = detail.shape[:2]
        clouds = detail[np.minimum(dh-1, (dh*lat).astype(int)), (dw*lon).astype(int) % dw, 1]
        albedo = color(albedo, [241, 246, 253], clouds/255)
    day = -.65*x+.42*y+.60*z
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
    for name in sys.argv[1:] or ["nebula", "ringed", "ocean", "ember", "ice"]:
        if name == "nebula":
            save(name, sky(), quality=86)
            continue
        x, y = grid(2560, 1280)
        if name == "ringed":
            save("rings", rings(), quality=98)
            rgb, detail = belts(x, y), None
        else:
            rgb, raw = ocean(x, y) if name == "ocean" else terrain(x, y, name == "ice")
            detail = save(name+"-detail", raw*255, 1792, quality=88)
        thumbnail(name, save(name, rgb), detail)
