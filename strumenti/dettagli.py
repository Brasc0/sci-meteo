"""Rifugi, laghi, edifici, parcheggi e cannoni da neve della piantina 3D di Pila, nelle coordinate di scena.json. A mano, NON nel workflow.
Fonti: OpenStreetMap (ODbL, riquadri /tmp/osmw/t/*.xml scaricati come per bosco_osm.py), colore dei tetti dall'Ortofoto VdA 2024,
nomi e orari dei locali da pila.it. Serve shapely. Uso: python3 strumenti/dettagli.py pila/3d ortofoto-1m.jpg"""
import glob, json, math, sys, xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Point, Polygon
D, FOTO = sys.argv[1], sys.argv[2]
KX = 111320 * math.cos(math.radians(45.68)); KY = 111320
nodi, vie, rel = {}, {}, {}
tag = lambda e: {t.get('k'): t.get('v') for t in e.iter('tag')}
for f in sorted(glob.glob('/tmp/osmw/t/*.xml')):
    r = ET.parse(f).getroot()
    for n in r.iter('node'): nodi[n.get('id')] = ((float(n.get('lon')) - 7.307) * KX, -(float(n.get('lat')) - 45.68) * KY, tag(n))
    for w in r.iter('way'): vie[w.get('id')] = ([x.get('ref') for x in w.iter('nd')], tag(w))
    for l in r.iter('relation'): rel[l.get('id')] = ([(m.get('ref'), m.get('role')) for m in l.iter('member') if m.get('type') == 'way'], tag(l))
scena = json.load(open(D + '/scena.json')); t = scena['terreno']
capi = [Point(p) for im in scena['impianti'] if im['tipo'] != 'tapis roulant' for p in (im['p'][0], im['p'][-1])]

def poligono(refs):
    if len(refs) < 4 or refs[0] != refs[-1] or any(r not in nodi for r in refs): return None
    p = Polygon([nodi[r][:2] for r in refs])
    if not p.is_valid: p = p.buffer(0)
    return p if p.geom_type == 'Polygon' and p.area > 8 else None
def anello(p, tol=1.0):
    q = p.simplify(tol)
    return [[round(x, 1), round(z, 1)] for x, z in list(q.exterior.coords)[:-1]]

# locali: nome attuale su pila.it, punto OSM (da spostare sull'edificio), orari, chi li pubblica, pagina propria del locale (None se non trovata)
LOCALI = [
    ('Alpenwood', 'rifugio', 1445, 502, 'tutti i giorni 9:00-16:30; cena mercoledì e sabato, salita in gatto delle nevi', 'pila.it', 'https://www.alpenwoodpila.it/'),  # in OSM ancora "La Baraka", sostituita a dicembre 2025
    ('Hermitage', 'rifugio', 284, 467, 'in inverno 11:30-16:00, chiuso la sera', 'lovevda.it (stagione non indicata)', 'https://www.facebook.com/p/Hermitage-Pila-100030791426835/'),
    ('La Châtelaine', 'rifugio', 728, 978, None, None, 'https://www.facebook.com/p/La-Chatelaine-Pila-61554499494111/'),
    ('Lo Baoutson', 'rifugio', -965, 1153, '12:00-15:00', 'lovevda.it (stagione non indicata)', 'https://www.lobaoutson.com/'),
    ('Société Anonyme de Consommation', 'rifugio', 767, 1295, 'pranzo 12:00-16:00; cena 19:00-22:00 giovedì e sabato, ogni sera dal 26/12 al 9/1', 'lovevda.it (orari, stagione non indicata) e pila.it (sere)', 'https://www.ristorantesociete.it/'),
    ('Stella di Pila', 'ristorante', 365, 2925, 'tutti i giorni 9:00-16:00', 'sito del locale', 'https://stelladi.pila.it/'),
    ('Trattoria dei Maestri', 'ristorante', 311, -253, 'pranzo 12:00-14:30; cena 19:30-21:00', 'lovevda.it (stagione non indicata)', 'https://www.instagram.com/trattoria.dei.maestri/'),
    ('Vecchio Suisse', 'ristorante', 399, -241, None, None, None),
    # senza punto in OSM: posizione dal numero civico (indirizzo su pila.it, civico in OSM)
    ('La Maison de Jean', 'ristorante', 379.4, -236.4, 'tutti i giorni 8:00-19:00', 'sito del locale', 'https://www.lamaisondejeancom.com/'),  # Fraz. Pila 87, stesso edificio del Vecchio Suisse
    ('Chalet du Soleil', 'ristorante', 387, -222, 'in inverno tutti i giorni 8:45-17:30', 'pila.it', 'https://www.facebook.com/chaletdusoleilpila/'),  # Grand Gorraz 89
    ('Yeti', 'ristorante', 352, -964, 'pranzo tutti i giorni 11:30-14:30; cena da giovedì a domenica 19:30-21:00', 'sito del locale', 'https://yetipila.it/'),
    ('Ristoro Chamolé', 'bar', 326, -1131, None, None, None),
]
# coperture a livello del terreno, coperte d'erba o ghiaia nell'ortofoto: come edifici alti sarebbero sbagliate
INTERRATI = {'1549144690', '1549144755'}
ZONA = (-1700, -1400, 1750, 3100)
grezzi = [(poligono(r), g) for i, (r, g) in vie.items() if g.get('building', 'no') != 'no' and i not in INTERRATI]
for mem, g in rel.values():
    if g.get('building', 'no') != 'no':
        grezzi += [(poligono(vie[m][0]), g) for m, ruolo in mem if ruolo != 'inner' and m in vie]
grezzi = [(p, g) for p, g in grezzi if p is not None and ZONA[0] < p.centroid.x < ZONA[2] and ZONA[1] < p.centroid.y < ZONA[3]]
rifugi, dei_locali = [], set()
for nome, tipo, x, z, orari, fonte_orari, pag in LOCALI:
    k = min(range(len(grezzi)), key=lambda i: grezzi[i][0].distance(Point(x, z))); p = grezzi[k][0]
    dist = p.distance(Point(x, z)); assert dist < 12, (nome, dist)
    q = Point(x, z) if k in dei_locali else p.representative_point(); dei_locali.add(k)  # secondo locale nello stesso edificio: resta sul civico
    rifugi.append({'nome': nome, 'tipo': tipo, 'x': round(q.x, 1), 'z': round(q.y, 1), 'orari': orari, 'fonteOrari': fonte_orari, 'pagina': pag})
Image.MAX_IMAGE_PIXELS = None
foto = Image.open(FOTO).convert('RGB'); M = foto.width / ((t['nx'] - 1) * t['cella'])
def tetto(p):
    a, b, c, d = p.bounds; o = (int((a - t['x0']) * M), int((b - t['z0']) * M)); w, h = int((c - a) * M) + 2, int((d - b) * M) + 2
    m = Image.new('L', (w, h)); ImageDraw.Draw(m).polygon([((x - t['x0']) * M - o[0], (z - t['z0']) * M - o[1]) for x, z in p.exterior.coords], fill=255)
    px = np.asarray(foto.crop((*o, o[0] + w, o[1] + h)))[np.asarray(m) > 0]
    return '#%02x%02x%02x' % tuple(int(v) for v in np.median(px, 0))
def altezza(p, g):
    try:
        if 'height' in g: return float(g['height'].split()[0]), True
        if 'building:levels' in g: return float(g['building:levels']) * 3, True
    except ValueError: pass
    a = p.area  # stima dalla superficie
    return (4 if a < 60 else 6 if a < 200 else 9 if a < 700 else 12), False
edifici, veri, stella = [], 0, None
for k, (p, g) in enumerate(grezzi):
    if g.get('name') == 'Stella di Pila': stella = anello(p, 0.5); continue
    if k not in dei_locali and (g['building'] in ('transportation', 'train_station') or any(p.distance(c) < 1 or p.centroid.distance(c) < 30 for c in capi)): continue
    h, vero = altezza(p, g); veri += vero
    edifici.append({'p': anello(p), 'h': round(h, 1), 'tetto': tetto(p)})
laghi = []
for r, g in vie.values():
    if g.get('natural') == 'water' and g.get('emergency') != 'fire_water_pond':
        p = poligono(r)
        if p and -2600 < p.centroid.x < 2600 and -1400 < p.centroid.y < 3690:
            bacino = 'nnevamento' in g.get('name', '') + g.get('note', '')
            laghi.append({'nome': None if bacino else g.get('name'), 'tipo': 'bacino innevamento' if bacino else 'lago', 'p': anello(p)})
parcheggi = []
for r, g in vie.values():
    if g.get('amenity') == 'parking':
        p = poligono(r)
        if p and ZONA[0] < p.centroid.x < ZONA[2] and ZONA[1] < p.centroid.y < ZONA[3]: parcheggi.append({'nome': g.get('name'), 'p': anello(p)})
cannoni = sorted([round(x, 1), round(z, 1)] for x, z, g in nodi.values() if g.get('man_made') == 'snow_cannon')
out = {'fonte': 'OpenStreetMap contributors (ODbL); tetti: Estratto dall\'Ortofoto 2024 di proprietà della Regione autonoma Valle d\'Aosta (CC BY 4.0); nomi dei locali: pila.it; orari: vedi fonteOrari',
       'data': '2026-12-22', 'rifugi': rifugi, 'laghi': laghi, 'edifici': edifici, 'parcheggi': parcheggi, 'cannoni': cannoni, 'stellaDiPila': stella}
json.dump(out, open(D + '/dettagli.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('rifugi', len(rifugi), 'laghi', len(laghi), 'edifici', len(edifici), 'altezza da OSM', veri, 'stimata', len(edifici) - veri, 'parcheggi', len(parcheggi), 'cannoni', len(cannoni), 'punti stella', len(stella or []))
