"""Bake periodic slope and height fields for close views. No source imagery.

Run from the repository root with the same NumPy and Pillow tools as generate.py.
Red and green encode signed slopes in texture space. Blue stores height for
local cast shadows. Lossless WebP preserves the independent data channels.
"""
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512
OUT = Path("public/art")
Y, X = np.mgrid[:SIZE, :SIZE].astype("f") / SIZE
NEIGHBORS = [(j, i) for j in (-1, 0, 1) for i in (-1, 0, 1) if i or j]


def field(seed, falloff, low=3, high=245):
    """Periodic fractal field with an adjustable range of feature sizes."""
    f = np.fft.fftfreq(SIZE) * SIZE
    k = np.hypot(f[:, None], f[None, :SIZE // 2 + 1])
    weight = (low * low + k * k) ** (-(1 + falloff) / 2)
    weight *= np.exp(-(k / high) ** 4)
    white = np.random.default_rng(seed).standard_normal(X.shape)
    z = np.fft.irfft2(np.fft.rfft2(white) * weight)
    return ((z - z.mean()) / z.std()).astype("f")


def sample(z, x, y):
    """Bilinear sampling across the repeating boundaries."""
    x, y = x % SIZE, y % SIZE
    i, j = x.astype(int) % SIZE, y.astype(int) % SIZE
    a, b = x - i, y - j
    u, v = (i + 1) % SIZE, (j + 1) % SIZE
    return ((1 - b) * ((1 - a) * z[j, i] + a * z[j, u])
            + b * ((1 - a) * z[v, i] + a * z[v, u])).astype("f")


def erode(z):
    """Route runoff and sediment downslope, cutting channels into exposed rock."""
    water = np.zeros_like(z)
    sediment = np.zeros_like(z)
    for _ in range(60):
        water += .035
        head = z + water
        flux = [np.maximum(0, head - np.roll(head, d, (0, 1))) / np.hypot(*d)
                for d in NEIGHBORS]
        total = np.sum(flux, axis=0) + 1e-8
        out = np.minimum(.85 * water, .22 * total)
        capacity = .9 * out * np.sqrt(np.maximum.reduce(flux))
        cut = (capacity - sediment) * np.where(capacity > sediment, .21, .46)
        z -= cut
        sediment += cut
        carried = sediment * out / water
        water -= out
        sediment -= carried
        for d, flow in zip(NEIGHBORS, flux):
            water += np.roll(out * flow / total, d, (0, 1))
            sediment += np.roll(carried * flow / total, d, (0, 1))
        water *= .82
    return z + sediment


def rock():
    # Broken highlands, debris fans and softer deposits between the ridges.
    ridge = 1 - np.abs(field(17, .86, 5, 72))
    z = erode(6 * ridge + 2.1 * field(21, .77) + .42 * field(13, .28))
    dust = np.clip(.48 + .43 * field(22, .84, 3, 32), 0, 1)
    z *= 1 - .64 * dust
    z += .36 * field(8, .4, 22) * (1 - .6 * dust)
    # A sparse population of overlapping, weathered secondary impacts.
    rng = np.random.default_rng(47)
    for _ in range(310):
        r = min(31, 1.6 * (1 + rng.pareto(1.65)))
        reach = int(np.ceil(r * 1.8))
        dy, dx = np.mgrid[-reach:reach+1, -reach:reach+1]
        at = ((dy + rng.integers(SIZE)) % SIZE, (dx + rng.integers(SIZE)) % SIZE)
        a = np.arctan2(dy, dx) + rng.uniform(0, 6)
        d = np.hypot(dx, dy) / r * (1 + .067 * np.sin(3*a) + .025 * np.sin(9*a))
        bowl = np.clip(1 - d*d, 0, 1)
        rim = np.exp(-((d - 1) / .22) ** 2)
        z[at] += r * rng.uniform(.09, .38) * (.38 * rim - bowl)
    return z


def ice():
    # Long crossing faults form in separate episodes. Oblique integer
    # frequencies wrap cleanly. Drifting frost buries parts of older seams.
    x = X + .013 * field(72, .94) + .0008 * field(4, .35)
    y = Y + .011 * field(73, .94) + .0008 * field(5, .35)
    frost = np.clip(.56 + .34 * field(82, .9), 0, 1)
    z = .38 * field(83, .77) + (.24 - .16 * frost) * field(84, .34, 24)
    for i, (a, b, width) in enumerate([(2, 3, 3.), (5, -2, 2.), (4, 8, 1.), (11, 1, .7)]):
        phase = a*x + b*y + .078*field(107+i, .96, 2, 14)
        d = np.abs((phase + .5) % 1 - .5) * SIZE / (np.hypot(a, b)*width)
        intact = np.clip(.75 - .66*frost + .44*field(53+i, .88), 0, 1)
        ridge = 1.55*np.exp(-((d-1.14)/.53)**2) + .52*np.exp(-d*.37)
        z += np.sqrt(width) * intact * (ridge - 4.8*np.exp(-(d/.57)**2))
    return z


def bake(name, z):
    # Distort the grain slightly without introducing a seam. Flip the
    # vertical derivative because WebGL uploads image rows bottom first.
    z = sample(z, (X + .0017*field(91, .56))*SIZE, (Y + .0017*field(92, .56))*SIZE)
    z = np.clip(.5 + z / (2 * np.percentile(np.abs(z), 99.85)), 0, 1)
    dx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / 2
    dy = (np.roll(z, 1, 0) - np.roll(z, -1, 0)) / 2
    rgb = np.stack([.5 + 3*dx, .5 + 3*dy, z], axis=2)
    pixels = np.rint(np.clip(rgb, 0, 1)*255).astype("uint8")
    Image.fromarray(pixels).save(OUT / f"{name}-relief.webp", lossless=True, method=6)
    print(name, "slope percentiles", np.percentile(np.hypot(dx, dy), [50, 90, 99]))


if __name__ == "__main__":
    bake("rock", rock())
    bake("ice", ice())
