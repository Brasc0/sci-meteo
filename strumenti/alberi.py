"""Alberi: punti dove la foto Sentinel-2 è verde scuro (bosco), sotto 2300 m e su pendenze non estreme. Uscita Uint16: x, z (dm dall'angolo nord-ovest), scala (x100)."""
import json, sys, numpy as np
from PIL import Image
D = sys.argv[1]
sc = json.load(open(D + '/scena.json'))['terreno']
nx, nz, cell = sc['nx'], sc['nz'], sc['cella']
import base64
H = np.frombuffer(base64.b64decode(json.load(open(D + '/terreno.json'))['dati']), '<u2').reshape(nz, nx) / 10.0
img = np.asarray(Image.open(D + '/satellite.jpg').convert('RGB')).astype(np.float32)
TH, TW = img.shape[:2]
W, L = (nx - 1) * cell, (nz - 1) * cell
rng = np.random.default_rng(7)
STEP = 17.0
gx, gz = np.meshgrid(np.arange(0, W, STEP), np.arange(0, L, STEP))
px = (gx + rng.uniform(-STEP / 2, STEP / 2, gx.shape)).clip(0, W - 1).ravel()
pz = (gz + rng.uniform(-STEP / 2, STEP / 2, gz.shape)).clip(0, L - 1).ravel()
c = img[(pz / L * TH).astype(int).clip(0, TH - 1), (px / W * TW).astype(int).clip(0, TW - 1)]
lum = c @ np.array([0.299, 0.587, 0.114])
verde = (c[:, 1] >= c[:, 0]) & (c[:, 1] >= c[:, 2] * 0.95)
i, j = (pz / cell).astype(int).clip(0, nz - 2), (px / cell).astype(int).clip(0, nx - 2)
h = H[i, j]
pend = np.hypot(H[i, j + 1] - H[i, j], H[i + 1, j] - H[i, j]) / cell
# su tutta la mappa, dove la foto mostra bosco (la variabile vicino resta per riferimento)
sc_all = json.load(open(D + '/scena.json'))
pts = np.array([v for p in sc_all['piste'] for v in p['p']] + [v for im in sc_all['impianti'] for v in im['p']])
x0, z0 = sc['x0'], sc['z0']
grid = np.zeros((int(L // 100) + 2, int(W // 100) + 2), bool)
for x, z in pts:
    gi, gj = int((z - z0) // 100), int((x - x0) // 100)
    grid[max(0, gi - 7):gi + 8, max(0, gj - 7):gj + 8] = True
vicino = grid[(pz // 100).astype(int), (px // 100).astype(int)]
ok = (lum < 70) & verde & (h < 2300) & (h > 700) & (pend < 1.0)
px, pz = px[ok], pz[ok]
if len(px) > 45000:
    k = rng.choice(len(px), 45000, replace=False); px, pz = px[k], pz[k]
print('alberi', len(px))
s = rng.uniform(0.8, 1.3, len(px))
out = np.stack([np.round(px * 10), np.round(pz * 10), np.round(s * 100)], 1).astype('<u2')
json.dump({'_nota': 'Uint16 x, z (dm), scala x100, in base64', 'dati': base64.b64encode(out.tobytes()).decode()}, open(D + '/alberi.json', 'w'))
