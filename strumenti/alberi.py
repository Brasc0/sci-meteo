"""Alberi: dove c'è bosco secondo OpenStreetMap (maschera di strumenti/bosco_osm.py) oppure dove la foto Sentinel-2
è verde scuro; fino al limite del bosco (sfuma tra 2150 e 2350 m), mai sopra piste e impianti.
Più fitti entro 1,5 km dal comprensorio. Uscita Uint16 in base64: x, z (dm dall'angolo nord-ovest), scala (x100).
Uso: python3 strumenti/alberi.py pila/3d [maschera.png]"""
import base64, json, sys
import numpy as np
from PIL import Image, ImageDraw
D = sys.argv[1]
MASK = sys.argv[2] if len(sys.argv) > 2 else '/tmp/osmw/bosco.png'
scena = json.load(open(D + '/scena.json'))
sc = scena['terreno']
nx, nz, cell, x0, z0 = sc['nx'], sc['nz'], sc['cella'], sc['x0'], sc['z0']
H = np.frombuffer(base64.b64decode(json.load(open(D + '/terreno.json'))['dati']), '<u2').reshape(nz, nx) / 10.0
img = np.asarray(Image.open(D + '/satellite.jpg').convert('RGB')).astype(np.float32)
TH, TW = img.shape[:2]
W, L = (nx - 1) * cell, (nz - 1) * cell
osm = np.asarray(Image.open(MASK)) > 0
MC = 6.0  # metri per pixel della maschera
# piste e impianti: corridoi senza alberi; zona del comprensorio: alberi più fitti
lib = Image.new('L', (int(W / MC) + 1, int(L / MC) + 1), 0); dl = ImageDraw.Draw(lib)
zona = Image.new('L', (int(W / 50) + 1, int(L / 50) + 1), 0); dz = ImageDraw.Draw(zona)
for p in scena['piste']:
    pts = [((x - x0) / MC, (z - z0) / MC) for x, z in p['p']]
    dl.line(pts, fill=255, width=int(40 / MC)); dz.line([(a * MC / 50, b * MC / 50) for a, b in pts], fill=255, width=60)
for im in scena['impianti']:
    pts = [((x - x0) / MC, (z - z0) / MC) for x, z in im['p']]
    dl.line(pts, fill=255, width=int(24 / MC)); dz.line([(a * MC / 50, b * MC / 50) for a, b in pts], fill=255, width=60)
lib, zona = np.asarray(lib) > 0, np.asarray(zona) > 0
rng = np.random.default_rng(7)
STEP = 11.0
gx, gz = np.meshgrid(np.arange(0, W, STEP), np.arange(0, L, STEP))
px = (gx + rng.uniform(-STEP / 2, STEP / 2, gx.shape)).clip(0, W - 1).ravel()
pz = (gz + rng.uniform(-STEP / 2, STEP / 2, gz.shape)).clip(0, L - 1).ravel()
c = img[(pz / L * TH).astype(int).clip(0, TH - 1), (px / W * TW).astype(int).clip(0, TW - 1)]
lum = c @ np.array([0.299, 0.587, 0.114])
verde = (c[:, 1] >= c[:, 0]) & (c[:, 1] >= c[:, 2] * 0.95)
mi, mj = (pz / MC).astype(int).clip(0, osm.shape[0] - 1), (px / MC).astype(int).clip(0, osm.shape[1] - 1)
i, j = (pz / cell).astype(int).clip(0, nz - 2), (px / cell).astype(int).clip(0, nx - 2)
h = H[i, j]
pend = np.hypot(H[i, j + 1] - H[i, j], H[i + 1, j] - H[i, j]) / cell
bosco = (osm[mi, mj] & (lum < 60)) | (verde & (lum < 34))
quota_ok = rng.uniform(0, 1, len(px)) < np.clip((2350 - h) / 200, 0, 1)
vicino = zona[(pz / 50).astype(int).clip(0, zona.shape[0] - 1), (px / 50).astype(int).clip(0, zona.shape[1] - 1)]
dens = np.where(vicino, 1.0, 0.22)
ok = bosco & quota_ok & (h > 650) & (pend < 1.1) & ~lib[mi, mj] & (rng.uniform(0, 1, len(px)) < dens)
px, pz = px[ok], pz[ok]
MAX = 70000
if len(px) > MAX:
    k = rng.choice(len(px), MAX, replace=False); px, pz = px[k], pz[k]
print('alberi', len(px))
s = rng.uniform(0.9, 1.5, len(px))
out = np.stack([np.round(px * 10), np.round(pz * 10), np.round(s * 100)], 1).astype('<u2')
json.dump({'_nota': 'Uint16 x, z (dm), scala x100, in base64', 'dati': base64.b64encode(out.tobytes()).decode()}, open(D + '/alberi.json', 'w'))
