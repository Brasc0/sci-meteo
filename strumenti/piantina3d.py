"""Prepara i dati della piantina 3D di Pila (eseguito una volta, a mano, NON nel workflow).
Uso: python3 strumenti/piantina3d.py osm-pila.json elenco-piste.json pila/3d
(osm-pila.json: vie piste + impianti da api.openstreetmap.org; elenco-piste.json: numero -> [nome, colore] da Skilife).
Ingressi: OSM (api.openstreetmap.org, ODbL) e rilievo AWS Terrain Tiles (Terrarium, z14).
Uscite: pila/3d/terreno.json (Uint16 in base64, quota in dm, righe nord->sud, colonne ovest->est) e pila/3d/scena.json."""
import json, math, re, sys, unicodedata
import numpy as np
import dem  # strumenti/dem.py

OSM, UFFF, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
UFF = json.load(open(UFFF))
S, N, W, E = 45.618, 45.742, 7.262, 7.352
LAT0 = (S + N) / 2; LON0 = (W + E) / 2
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111320
CELL = 36.0
width, depth = (E - W) * KX, (N - S) * KY
nx, nz = int(width // CELL) + 1, int(depth // CELL) + 1
x0, z0 = -(nx - 1) * CELL / 2, -(nz - 1) * CELL / 2
# taglio delle montagne dietro la cresta (lato Cogne): le piste finiscono a z = 2937, la cresta arriva a z = 3330; Aosta resta intera
Z_TAGLIO = 3690
nz = int((Z_TAGLIO - z0) // CELL) + 1
xs = x0 + np.arange(nx) * CELL; zs = z0 + np.arange(nz) * CELL
LO, LA = np.meshgrid(LON0 + xs / KX, LAT0 - zs / KY)
H = dem.sample(LA, LO)
print('griglia', nx, nz, 'quote', H.min(), H.max())
import base64
json.dump({'_nota': 'Uint16 little-endian in base64 (vedi strumenti/).', 'dati': base64.b64encode(np.clip(np.round(H * 10), 0, 65535).astype('<u2').tobytes()).decode()}, open(OUT + '/terreno.json', 'w'))

def xz(n):
    return ((n['lon'] - LON0) * KX, -(n['lat'] - LAT0) * KY)

def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return ''.join(c for c in s if c.isalnum())

def dens(c, step=12.0):
    out = [c[0]]
    for a, b in zip(c, c[1:]):
        d = math.dist(a, b); k = max(1, int(d // step))
        for i in range(1, k + 1):
            out.append((a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k))
    return [[round(x, 1), round(z, 1)] for x, z in out]

els = json.load(open(OSM))['elements']
node = {e['id']: e for e in els if e['type'] == 'node'}
ways = [e for e in els if e['type'] == 'way' and 'tags' in e]
bynome = {norm(v[0]): k for k, v in UFF.items()}
bynome.update({norm('Plan de l\'Eyvie'): '7', norm('Tsa Creusia'): '8', norm('Prè Noir'): '14', norm('Lo Goli'): '19'})
COLORE = {'blue': 'blu', 'red': 'rossa', 'black': 'nera'}
piste = []
for w in ways:
    t = w['tags']
    if t.get('piste:type') != 'downhill' or t.get('area') == 'yes':
        continue
    ref = t.get('piste:ref') or t.get('ref')
    nm = (t.get('piste:name') or t.get('name') or '').strip()
    if not ref and nm and nm[0].isdigit() and len(nm) <= 3:
        ref = nm
    if not ref and nm.lower().startswith('rientro villaggio'):
        ref = '29'
    m = re.match(r'^(\d+[ab]?) ', nm)
    if not ref and m:
        ref = m.group(1)
    if ref == '5b': ref = '5'
    if (not ref or ref.upper() == 'R') and norm(nm) in bynome and not nm.lower().startswith(('raccordo', 'variante')):
        ref = bynome[norm(nm)]
    c = [xz(node[n]) for n in w['nodes'] if n in node]
    if len(c) < 2: continue
    if ref in UFF:
        piste.append({'n': ref, 'nome': UFF[ref][0], 'colore': COLORE[UFF[ref][1]], 'p': dens(c)})
    else:
        piste.append({'n': None, 'nome': nm or 'Raccordo', 'colore': 'raccordo', 'p': dens(c)})

# impianti: nome OSM -> nome ufficiale (pila.it / Skilife) come in data.json
UFFIMP = {'aostaaostelesfleurs': 'Aosta - Pila', 'lesfleursplanpraz': 'Aosta - Pila', 'planprazpila': 'Aosta - Pila',
          'pilagorraz': 'Pila - Gorraz', 'gorrazgrandgrimod': 'Gorraz Gran Grimod', 'gorrazcouis': 'Gorraz - Couis',
          'couisplattadegrevon': 'Couis - Platta de Grevon', 'grimod': 'Grimod', 'couis2': 'Couis 2', 'grimondet': 'Grimondet',
          'lanouva': 'La Nouva', 'leisse': 'Leissé', 'chamole': 'Chamolé', 'babygorraz': 'Baby Gorraz',
          'babypila1': 'Baby Pila 1', 'babypila2': 'Baby Pila 2'}
TIPO = {'gondola': 'telecabina', 'chair_lift': 'seggiovia', 'cable_car': 'funivia', 'magic_carpet': 'tapis roulant'}
imp = []
for w in ways:
    t = w['tags']; a = t.get('aerialway')
    if a not in TIPO: continue
    nome = UFFIMP.get(norm(t.get('name')))
    if not nome:
        print('impianto senza nome ufficiale', t); continue
    c = [xz(node[n]) for n in w['nodes'] if n in node]
    # orienta dal basso verso l'alto
    hh = dem.sample(np.array([node[w['nodes'][0]]['lat'], node[w['nodes'][-1]]['lat']]), np.array([node[w['nodes'][0]]['lon'], node[w['nodes'][-1]]['lon']]))
    if hh[0] > hh[1]: c = c[::-1]
    imp.append({'nome': nome, 'osm': t.get('name'), 'tipo': TIPO[a], 'posti': int(t['aerialway:occupancy']) if t.get('aerialway:occupancy', '').isdigit() else None,
                'bolla': t.get('aerialway:bubble') == 'yes', 'p': [[round(x, 1), round(z, 1)] for x, z in c]})
# località
LUOGHI = [('Aosta 579 m', 45.7319, 7.3192), ('Pila 1.800 m', 45.6884, 7.3110), ('Couis 2', 45.6575, 7.3015), ('Platta de Grevon 2.700 m', 45.6538, 7.3118)]
SITO = json.load(open(OUT + '/scena.json')).get('sito')  # titolo, vista, località e crediti: scritti a mano, si conservano
scena = {'_nota': 'Generato da piantina3d.py: OpenStreetMap (ODbL) + AWS Terrain Tiles. Coordinate in metri: x verso est, z verso sud, origine al centro del terreno prima del taglio a sud.',
         'sito': SITO, 'terreno': {'file': 'terreno.json', 'nx': nx, 'nz': nz, 'cella': CELL, 'x0': x0, 'z0': z0, 'scala': 0.1, 'zonaSci': [-2100, -1200, 2200, 3100]},  # rettangolo di zona-sci.jpg (Ortofoto VdA 2024)
         'piste': piste, 'impianti': imp,
         'ufficiali': [{'n': k, 'nome': v[0], 'colore': COLORE[v[1]]} for k, v in UFF.items()],
         'luoghi': [{'nome': n, 'x': round((lo - LON0) * KX), 'z': round(-(la - LAT0) * KY)} for n, la, lo in LUOGHI]}
json.dump(scena, open(OUT + '/scena.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(piste), 'tratti di pista', len(imp), 'impianti')
from collections import Counter
print(Counter(p['nome'] for p in piste if p['n'] is None))
print(sorted(set(UFF) - {p['n'] for p in piste}))
