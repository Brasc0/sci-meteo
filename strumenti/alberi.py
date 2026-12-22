"""Alberi: dove c'è bosco secondo la maschera dell'Ortofoto VdA 2024 (bosco-2m.png) o secondo OpenStreetMap
(maschera di strumenti/bosco_osm.py); fino al limite del bosco (sfuma tra 2200 e 2450 m), mai sopra piste e impianti.
Più fitti vicino a piste e impianti, con calo graduale fino a 3,3 km. Uscita Uint16 in base64: x, z (in quarti di metro dall'angolo nord-ovest), scala (x100).
Uso: python3 strumenti/alberi.py pila/3d [maschera.png]"""
import base64, json, sys
import numpy as np
from PIL import Image, ImageDraw
D = sys.argv[1]
MASK = sys.argv[2] if len(sys.argv) > 2 else '/tmp/osmw/bosco.png'
# maschera del bosco dall'Ortofoto VdA 2024 (2 m per pixel, bianco = alberi), preparata nel progetto in satellite-pila/
ORTO = sys.argv[3] if len(sys.argv) > 3 else '/mnt/project-files/satellite-pila/bosco-2m.png'
scena = json.load(open(D + '/scena.json'))
sc = scena['terreno']
nx, nz, cell, x0, z0 = sc['nx'], sc['nz'], sc['cella'], sc['x0'], sc['z0']
H = np.frombuffer(base64.b64decode(json.load(open(D + '/terreno.json'))['dati']), '<u2').reshape(nz, nx) / 10.0
img = np.asarray(Image.open(D + '/satellite.jpg').convert('RGB')).astype(np.float32)
TH, TW = img.shape[:2]
W, L = (nx - 1) * cell, (nz - 1) * cell
osm = np.asarray(Image.open(MASK)) > 0
Image.MAX_IMAGE_PIXELS = None
orto = np.asarray(Image.open(ORTO).convert('L')) > 127
OC = W / orto.shape[1]
MC = 6.0  # metri per pixel della maschera
# piste e impianti: corridoi senza alberi
lib = Image.new('L', (int(W / MC) + 1, int(L / MC) + 1), 0); dl = ImageDraw.Draw(lib)
for p in scena['piste']:
    pts = [((x - x0) / MC, (z - z0) / MC) for x, z in p['p']]
    dl.line(pts, fill=255, width=int(40 / MC))
for im in scena['impianti']:
    pts = [((x - x0) / MC, (z - z0) / MC) for x, z in im['p']]
    dl.line(pts, fill=255, width=int(24 / MC))
lib = np.asarray(lib) > 0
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
# bosco: maschera dell'ortofoto (precisa nella zona sci) unita a quella OSM (copre i versanti in ombra)
oi, oj = (pz / OC).astype(int).clip(0, orto.shape[0] - 1), (px / OC).astype(int).clip(0, orto.shape[1] - 1)
# un pixel vicino a caso (entro 4 m) per avere bordi del bosco irregolari, non a gradini
oi2 = (oi + rng.integers(-2, 3, len(px))).clip(0, orto.shape[0] - 1); oj2 = (oj + rng.integers(-2, 3, len(px))).clip(0, orto.shape[1] - 1)
p_orto = (orto[oi, oj] | orto[oi2, oj2]).astype(float)
p_osm = osm[mi, mj] & (lum < 70)
bosco = rng.uniform(0, 1, len(px)) < np.maximum(p_orto, p_osm * 0.8)
quota_ok = rng.uniform(0, 1, len(px)) < np.clip((2450 - h) / 250, 0, 1)  # larici fino a ~2300-2400 m
# più fitti vicino al comprensorio, con un calo graduale (niente bordi netti): distanza dal punto più vicino di piste e impianti
from math import inf
pp = np.array([v for p in scena['piste'] for v in p['p']] + [v for im in scena['impianti'] for v in im['p']])
pp = pp[::3]
dmin = np.full(len(px), inf)
for k in range(0, len(pp), 200):
    q = pp[k:k + 200]
    dmin = np.minimum(dmin, np.sqrt(((px[:, None] + x0 - q[None, :, 0]) ** 2 + (pz[:, None] + z0 - q[None, :, 1]) ** 2).min(1)))
dens = np.clip(1 - (dmin - 800) / 2500, 0.3, 1)
ok = bosco & quota_ok & (h > 650) & (pend < 1.1) & ~lib[mi, mj] & (rng.uniform(0, 1, len(px)) < dens)
px, pz = px[ok], pz[ok]
MAX = 80000
if len(px) > MAX:
    k = rng.choice(len(px), MAX, replace=False); px, pz = px[k], pz[k]
print('alberi', len(px))
assert px.max() * 4 < 65536 and pz.max() * 4 < 65536
s = rng.uniform(0.9, 1.5, len(px))
out = np.stack([np.round(px * 4), np.round(pz * 4), np.round(s * 100)], 1).astype('<u2')
json.dump({'_nota': 'Uint16 x, z (quarti di metro: in decimetri z superava 65535), scala x100, in base64', 'dati': base64.b64encode(out.tobytes()).decode()}, open(D + '/alberi.json', 'w'))
