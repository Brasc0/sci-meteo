"""Maschera del bosco da OpenStreetMap (natural=wood, landuse=forest) per strumenti/alberi.py.
Uso (a mano): scaricare i riquadri con https://api.openstreetmap.org/api/0.6/map in /tmp/osmw/t/*.xml, poi python3 strumenti/bosco_osm.py.
Uscita: /tmp/osmw/bosco.png (1 pixel = 6 m, origine nell angolo nord-ovest del terreno)."""
import glob, json, math, sys, xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw
S, N, W, E = 45.618, 45.742, 7.262, 7.352
LAT0 = (S + N) / 2; LON0 = (W + E) / 2
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111320
nodes, ways, rels = {}, {}, {}
for f in glob.glob('/tmp/osmw/t/*.xml'):
    r = ET.parse(f).getroot()
    for n in r.iter('node'): nodes[n.get('id')] = (float(n.get('lon')), float(n.get('lat')))
    for w in r.iter('way'):
        ways[w.get('id')] = ([nd.get('ref') for nd in w.iter('nd')], {t.get('k'): t.get('v') for t in w.iter('tag')})
    for rl in r.iter('relation'):
        tg = {t.get('k'): t.get('v') for t in rl.iter('tag')}
        rels[rl.get('id')] = ([(m.get('ref'), m.get('role')) for m in rl.iter('member') if m.get('type') == 'way'], tg)
bosco = lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest'
def xy(ref):
    lon, lat = nodes[ref]; return ((lon - LON0) * KX, -(lat - LAT0) * KY)
def anelli(ids):
    seg = [list(ways[i][0]) for i in ids if i in ways]
    out = []
    while seg:
        c = seg.pop(0)
        cambiato = True
        while c[0] != c[-1] and cambiato:
            cambiato = False
            for k, s in enumerate(seg):
                if s[0] == c[-1]: c += s[1:]
                elif s[-1] == c[-1]: c += s[::-1][1:]
                elif s[-1] == c[0]: c = s + c[1:]
                elif s[0] == c[0]: c = s[::-1] + c[1:]
                else: continue
                seg.pop(k); cambiato = True; break
        out.append(c)
    return out
CELL = 6.0
x0, z0 = -3492.0, -6894.0
Wd, Ld = 194 * 36.0, 383 * 36.0
img = Image.new('L', (int(Wd / CELL) + 1, int(Ld / CELL) + 1), 0); d = ImageDraw.Draw(img)
def poly(refs, v):
    p = [((x - x0) / CELL, (z - z0) / CELL) for x, z in (xy(r) for r in refs if r in nodes)]
    if len(p) >= 3: d.polygon(p, fill=v)
nw = nr = 0
for i, (refs, t) in ways.items():
    if bosco(t) and refs[0] == refs[-1]: poly(refs, 255); nw += 1
for i, (mem, t) in rels.items():
    if not bosco(t): continue
    nr += 1
    for a in anelli([m for m, r in mem if r != 'inner']): poly(a, 255)
for i, (mem, t) in rels.items():
    if not bosco(t): continue
    for a in anelli([m for m, r in mem if r == 'inner']): poly(a, 0)
# buchi: radure disegnate come aree non boscate dentro il bosco
for i, (refs, t) in ways.items():
    if refs[0] == refs[-1] and (t.get('natural') in ('grassland', 'scree', 'bare_rock', 'heath', 'scrub') or t.get('landuse') in ('meadow', 'grass', 'residential', 'farmland') or 'building' in t or t.get('natural') == 'water'):
        if not bosco(t): poly(refs, 0)
print('vie', nw, 'relazioni', nr, 'copertura', (np.asarray(img) > 0).mean())
img.save('/tmp/osmw/bosco.png')
