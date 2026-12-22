"""NON PIÙ USATO dal 22/12/2026: ora satellite.jpg viene dall'Ortofoto VdA 2024 (vedi README). Scaricava Sentinel-2 cloudless (EOX) e ricampiona sulla griglia del terreno (stessa proiezione locale di piantina3d.py)."""
import math, sys, io, os, urllib.request
import numpy as np
from PIL import Image
LAYER = sys.argv[1]; OUT = sys.argv[2]; Z = 14
S, N, W, E = 45.618, 45.742, 7.262, 7.352
LAT0 = (S + N) / 2; LON0 = (W + E) / 2
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111320
width, depth = (E - W) * KX, (N - S) * KY
CELL = 36.0
nx, nz = int(width // CELL) + 1, int(depth // CELL) + 1
x0, z0 = -(nx - 1) * CELL / 2, -(nz - 1) * CELL / 2
TW, TH = 1024, 2048  # texture: copre esattamente l'estensione del terreno
cache = {}
def tile(x, y):
    if (x, y) not in cache:
        f = f'/tmp/s2/{LAYER}-{Z}-{x}-{y}.jpg'
        if not os.path.exists(f):
            u = f'https://tiles.maps.eox.at/wmts/1.0.0/{LAYER}/default/g/{Z}/{y}/{x}.jpg'
            open(f, 'wb').write(urllib.request.urlopen(u, timeout=60).read())
        cache[(x, y)] = np.asarray(Image.open(f).convert('RGB'))
    return cache[(x, y)]
xs = x0 + (np.arange(TW) + 0.5) / TW * (nx - 1) * CELL
zs = z0 + (np.arange(TH) + 0.5) / TH * (nz - 1) * CELL
LO, LA = np.meshgrid(LON0 + xs / KX, LAT0 - zs / KY)
n = 2 ** Z
fx = (LO + 180) / 360 * n * 256
fy = (1 - np.arcsinh(np.tan(np.radians(LA))) / np.pi) / 2 * n * 256
ix, iy = fx.astype(int), fy.astype(int)
out = np.zeros((TH, TW, 3), np.uint8)
for tx, ty in set(zip((ix // 256).ravel(), (iy // 256).ravel())):
    m = (ix // 256 == tx) & (iy // 256 == ty)
    out[m] = tile(tx, ty)[iy[m] % 256, ix[m] % 256]
Image.fromarray(out).save(OUT, quality=82)
print(OUT, os.path.getsize(OUT))
