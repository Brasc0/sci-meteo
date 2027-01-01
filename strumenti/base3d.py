"""Base 3D dei comprensori oltre a Pila: foto dall'alto, alberi e dettagli (rifugi, laghi, edifici, parcheggi, cannoni). A mano, NON nel workflow.
Uso: python3 strumenti/base3d.py <comprensorio> foto|alberi|dettagli|regioni   (configurazione in base3d.json)
Prima: strumenti/osm3d.py -> $OSM3D/<comprensorio>.json (predefinito /tmp/b3). Serve scipy e shapely.
Coordinate come scena.json: origine al centro del riquadro, x est, z sud, metri; terreno.json/scena.json li fa piantina3d.py."""
import base64, io, json, math, os, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, binary_opening, distance_transform_edt, label, uniform_filter
Image.MAX_IMAGE_PIXELS = None
QUI = os.path.dirname(os.path.abspath(__file__))
ID, COSA = sys.argv[1], sys.argv[2]
C = json.load(open(QUI + '/base3d.json'))[ID]
OUT = os.path.join(QUI, '..', ID, '3d'); os.makedirs(OUT, exist_ok=True)
TMP = os.environ.get('OSM3D', '/tmp/b3')
S, W, N, E = C['riquadro']; CELL = float(C['cella'])
LA0, LO0 = (S + N) / 2, (W + E) / 2
KX = 111320 * math.cos(math.radians(LA0)); KY = 111320
nx, nz = int((E - W) * KX // CELL) + 1, int((N - S) * KY // CELL) + 1
LARG, PROF = (nx - 1) * CELL, (nz - 1) * CELL
x0, z0 = -LARG / 2, -PROF / 2
FONTI = {  # tutte ammesse su un sito pubblico, citando la fonte
    'vda': ('https://servizisct.regione.vda.it/ows/public/WMS_Ortofoto2024?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortofoto_2024&STYLES=&FORMAT=image/jpeg',
            "Estratto dall'Ortofoto 2024 di proprietà della Regione autonoma Valle d'Aosta (CC BY 4.0)"),
    # l'ortofoto AGEA 2024 del Piemonte (CC BY 4.0) sta su opengis.csi.it, che chiude la connessione dai server: qui Sentinel-2 a 10 m
    'sentinel': ('https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/', 'Contiene dati Copernicus Sentinel-2 modificati (2025-2026)'),
    'lombardia': ('https://www.cartografia.servizirl.it/arcgis5/rest/services/BaseMap/Ortofoto2024/ImageServer', 'Ortofoto 2024, Regione Lombardia (CC BY 4.0)'),
    'svizzera': ('https://wms.geo.admin.ch/?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ch.swisstopo.swissimage&STYLES=&FORMAT=image/jpeg', '©swisstopo'),
}

# ---------- OpenStreetMap ----------
els = json.load(open(f'{TMP}/{ID}.json'))['elements']
nodi = {e['id']: ((e['lon'] - LO0) * KX, -(e['lat'] - LA0) * KY, e.get('tags', {})) for e in els if e['type'] == 'node'}
vie = {e['id']: (e['nodes'], e.get('tags', {})) for e in els if e['type'] == 'way'}
rel = {e['id']: (e['members'], e.get('tags', {})) for e in els if e['type'] == 'relation'}
pt = lambda refs: [nodi[r][:2] for r in refs if r in nodi]
FUNI = ('gondola', 'chair_lift', 'cable_car', 'drag_lift', 't-bar', 'platter', 'mixed_lift')
piste = [pt(r) for r, t in vie.values() if t.get('piste:type') == 'downhill' and t.get('area') != 'yes']
funi = [pt(r) for r, t in vie.values() if t.get('aerialway') in FUNI or t.get('railway') == 'funicular']
capi = [p for r, t in vie.values() if t.get('aerialway') in ('gondola', 'chair_lift', 'cable_car') for p in (pt(r)[:1] + pt(r)[-1:])]

def anelli(ids):
    seg = [list(vie[i][0]) for i in ids if i in vie]; out = []
    while seg:
        c = seg.pop(0); mosso = True
        while c[0] != c[-1] and mosso:
            mosso = False
            for k, s in enumerate(seg):
                if s[0] == c[-1]: c += s[1:]
                elif s[-1] == c[-1]: c += s[::-1][1:]
                elif s[-1] == c[0]: c = s + c[1:]
                elif s[0] == c[0]: c = s[::-1] + c[1:]
                else: continue
                seg.pop(k); mosso = True; break
        out.append(c)
    return out

# ---------- quale fonte vale in quale punto: confini di stato e di regione disegnati, poi riempiti dai semi ----------
RM = 10.0
def regioni():
    w, h = int(LARG / RM) + 1, int(PROF / RM) + 1
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im)
    for mem, t in rel.values():
        if t.get('boundary') == 'administrative' and t.get('admin_level') in ('2', '4'):
            for m in mem:
                if m['type'] == 'way' and m['ref'] in vie: d.line([((x - x0) / RM, (z - z0) / RM) for x, z in pt(vie[m['ref']][0])], fill=255, width=3)
    lab, n = label(np.asarray(im) == 0)
    nomi = C['foto']; val = np.full(lab.shape, 255, np.uint8)
    for nome, (la, lo) in C['semi'].items():
        k = lab[int((-(la - LA0) * KY - z0) / RM), int(((lo - LO0) * KX - x0) / RM)]
        val[lab == k] = nomi.index(nome)
    # linee e ritagli senza seme: fonte più vicina
    i = distance_transform_edt(val == 255, return_distances=False, return_indices=True)
    grandi = [(int((lab == k).sum() * RM * RM / 1e4)) for k in range(1, n + 1) if (val[lab == k] == 255).all()]
    print('regioni', n, {nm: round(float((val[tuple(i)] == a).mean()), 3) for a, nm in enumerate(nomi)}, 'ettari senza seme', sorted(grandi)[-3:])
    reg = val[tuple(i)]
    if 'vda' in nomi and len(nomi) > 1:  # oltre un confine semplificato il WMS valdostano è bianco: quelle strisce vanno alla fonte vicina
        v = nomi.index('vda'); mia = reg == v; vicino = mia & (distance_transform_edt(mia) * RM < 900); P, F = 250, 4  # riquadri da 250 celle, 4 pixel per cella
        bianco = np.zeros(reg.shape, bool); pezzi = [(r, c) for r in range(0, h, P) for c in range(0, w, P) if vicino[r:r + P, c:c + P].any()]
        def fa(q):
            r, c = q; hh, ww = min(P, h - r), min(P, w - c)
            f = np.asarray(scarica('vda', x0 + c * RM, z0 + r * RM, x0 + (c + ww) * RM, z0 + (r + hh) * RM, ww * F, hh * F)); return r, c, (f >= 254).all(2).reshape(hh, F, ww, F).mean((1, 3)) > .6
        with ThreadPoolExecutor(4) as ex:
            for r, c, m in ex.map(fa, pezzi): bianco[r:r + m.shape[0], c:c + m.shape[1]] = m
        lb, n = label(bianco & vicino); tocca = np.unique(lb[binary_dilation(~mia, iterations=3) & (lb > 0)])
        via = binary_dilation(np.isin(lb, tocca), np.ones((3, 3)), iterations=2) & mia
        i = distance_transform_edt(mia, return_distances=False, return_indices=True); reg = np.where(via, reg[tuple(i)], reg); print('ettari passati alla fonte vicina', int(via.sum() * RM * RM / 1e4))
    return reg

# ---------- foto ----------
def scarica(fonte, a, b, c, d, w, h):
    base = FONTI[fonte][0]; la1, la0, lo0, lo1 = LA0 - b / KY, LA0 - d / KY, LO0 + a / KX, LO0 + c / KX
    if fonte == 'sentinel':
        import rasterio
        from rasterio.transform import from_bounds
        from rasterio.warp import Resampling, reproject
        with rasterio.open(base + C['sentinel'] + 'TCI.tif') as s_:
            o = np.zeros((3, h, w), np.uint8)
            reproject(rasterio.band(s_, [1, 2, 3]), o, dst_transform=from_bounds(lo0, la0, lo1, la1, w, h), dst_crs='EPSG:4326', resampling=Resampling.cubic)
        o = 255 * (np.moveaxis(o, 0, 2) / 255) ** .72; o = o + (o.mean(2, keepdims=True) - o) * .25  # più chiara e meno satura, come le ortofoto
        return Image.fromarray(o.round().astype(np.uint8))
    vera = (w, h)
    if fonte == 'lombardia':
        h = max(1, round(w * (la1 - la0) / (lo1 - lo0)))  # ArcGIS vuole pixel quadrati in gradi, altrimenti allarga il riquadro
        u = f'{base}/exportImage?bbox={lo0:.8f},{la0:.8f},{lo1:.8f},{la1:.8f}&bboxSR=4326&imageSR=4326&size={w},{h}&format=jpg&f=image&interpolation=RSP_BilinearInterpolation'
    else:
        u = f'{base}&CRS=EPSG:4326&BBOX={la0:.8f},{lo0:.8f},{la1:.8f},{lo1:.8f}&WIDTH={w}&HEIGHT={h}'
    err = None
    for _ in range(4):
        try:
            im = Image.open(io.BytesIO(urllib.request.urlopen(u, timeout=90).read())).convert('RGB')
            if im.size == (w, h): return im if vera == (w, h) else im.resize(vera, Image.LANCZOS)
            err = im.size
        except Exception as e: err = e
    raise SystemExit(f'{fonte}: {err}\n{u}')
def mosaico(rett, w, h, reg):
    """Foto del rettangolo [xa, za, xb, zb] a w x h: ogni riquadro solo dalle fonti che servono, uniformate nel colore al confine."""
    a, b, c, d = rett; P = 1024; mx, mz = (c - a) / w, (d - b) / h
    gi = np.clip(((b + (np.arange(h) + .5) * mz - z0) / RM).astype(int), 0, reg.shape[0] - 1); gj = np.clip(((a + (np.arange(w) + .5) * mx - x0) / RM).astype(int), 0, reg.shape[1] - 1)
    R = reg[np.ix_(gi, gj)]; out = np.zeros((h, w, 3), np.uint8)
    lav = [(k, i, j, min(P, w - i), min(P, h - j)) for j in range(0, h, P) for i in range(0, w, P) for k in np.unique(R[j:j + P, i:i + P])]
    def fa(q):
        k, i, j, ww, hh = q; return q, np.asarray(scarica(C['foto'][k], a + i * mx, b + j * mz, a + (i + ww) * mx, b + (j + hh) * mz, ww, hh))
    with ThreadPoolExecutor(4) as ex:
        for (k, i, j, ww, hh), im in ex.map(fa, lav):
            m = R[j:j + hh, i:i + ww] == k; out[j:j + hh, i:i + ww][m] = im[m]
    return out
def zona_sci():
    p = [q for l in piste + funi for q in l if x0 < q[0] < -x0 and z0 < q[1] < -z0]
    if C.get('zonaSci'): return C['zonaSci']
    m = 350; r = [min(q[0] for q in p) - m, min(q[1] for q in p) - m, max(q[0] for q in p) + m, max(q[1] for q in p) + m]
    return [round(v) for v in (max(r[0], x0), max(r[1], z0), min(r[2], -x0), min(r[3], -z0))]
def foto():
    reg = regioni(); t = 2 if LARG * PROF < 2.2e8 else 2.5  # metri per pixel della copia di lavoro (alberi, tetti)
    w, h = round(LARG / t), round(PROF / t); lav = mosaico([x0, z0, -x0, -z0], w, h, reg)
    Image.fromarray(lav).save(f'{TMP}/{ID}-foto.png', compress_level=1); im = Image.fromarray(lav)
    k = 2048 / max(LARG, PROF); im.resize((round(LARG * k), round(PROF * k)), Image.LANCZOS).save(OUT + '/satellite.jpg', quality=74, optimize=True, progressive=True)
    z = zona_sci(); k = min(4096 / max(z[2] - z[0], z[3] - z[1]), 1 / 2.1); zw, zh = round((z[2] - z[0]) * k), round((z[3] - z[1]) * k)
    Image.fromarray(mosaico(z, zw * 2, zh * 2, reg)).resize((zw, zh), Image.LANCZOS).save(OUT + '/zona-sci.jpg', quality=68, optimize=True, progressive=True)
    usate = [C['foto'][i] for i in np.unique(reg)]
    json.dump({'zonaSci': z, 'crediti': [FONTI[f][1] for f in usate]}, open(OUT + '/foto.json', 'w'), ensure_ascii=False)
    print('satellite', os.path.getsize(OUT + '/satellite.jpg'), 'zona-sci', (zw, zh), round(1 / k, 2), 'm/px', os.path.getsize(OUT + '/zona-sci.jpg'), z, usate)

# ---------- quote (stesso rilievo del terreno) ----------
def quote():
    sys.path.insert(0, QUI); import dem
    xs, zs = x0 + np.arange(nx) * CELL, z0 + np.arange(nz) * CELL
    LO, LA = np.meshgrid(LO0 + xs / KX, LA0 - zs / KY); return dem.sample(LA, LO)

# ---------- alberi ----------
def alberi():
    a = np.asarray(Image.open(f'{TMP}/{ID}-foto.png').convert('RGB')); hh, ww = a.shape[:2]; M = LARG / ww
    H = quote(); q = np.asarray(Image.fromarray(H.astype(np.float32)).resize((ww, hh), Image.BILINEAR))
    r, g, b = [a[..., i].astype(np.float32) for i in range(3)]; lum = .299 * r + .587 * g + .114 * b
    m = uniform_filter(lum, 5); sd = np.sqrt(np.maximum(uniform_filter(lum * lum, 7) - uniform_filter(lum, 7) ** 2, 0)); R, G, B = (uniform_filter(v, 5) for v in (r, g, b))
    s = C.get('soglia', 1.0); basso, alto = C['limiteBosco']
    k = (((m < 100 * s) & (G >= R * .96) & (G > B) & (sd > 6 * s)) | ((m < 78 * s) & (G >= R * .96) & (G > B * .90) & (sd / np.maximum(m, 1) > .055))) & (q < alto + 50)
    if C.get('ombraBosco'): k |= (m < C['ombraBosco']) & (q < alto)  # versanti nord in ombra piena: sotto il limite del bosco sono foresta
    k = binary_opening(uniform_filter(k.astype(np.float32), 3) > .45)
    osm = Image.new('L', (ww, hh), 0); d = ImageDraw.Draw(osm); T = lambda p: [((x - x0) / M, (z - z0) / M) for x, z in p]
    bosco = lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest'
    for refs, t in vie.values():
        if bosco(t) and refs[0] == refs[-1] and len(pt(refs)) > 3: d.polygon(T(pt(refs)), fill=255)
    rb = [([x['ref'] for x in mem if x['type'] == 'way' and x['role'] != 'inner'], [x['ref'] for x in mem if x['type'] == 'way' and x['role'] == 'inner']) for mem, t in rel.values() if bosco(t)]
    for est, _ in rb:
        for c in anelli(est):
            if c[0] == c[-1] and len(pt(c)) > 3: d.polygon(T(pt(c)), fill=255)
    for _, inn in rb:
        for c in anelli(inn):
            if c[0] == c[-1] and len(pt(c)) > 3: d.polygon(T(pt(c)), fill=0)
    for refs, t in vie.values():
        if refs[0] == refs[-1] and len(pt(refs)) > 3 and not bosco(t) and (t.get('natural') in ('grassland', 'scree', 'bare_rock', 'water', 'glacier') or t.get('landuse') in ('meadow', 'grass', 'residential', 'farmland') or 'building' in t): d.polygon(T(pt(refs)), fill=0)
    osm = np.asarray(osm) > 0
    lib = Image.new('L', (ww, hh), 0); d = ImageDraw.Draw(lib)
    for p in piste: d.line(T(p), fill=255, width=int(40 / M))
    for p in funi: d.line(T(p), fill=255, width=int(24 / M))
    for refs, t in vie.values():
        if ('building' in t or t.get('natural') == 'water') and len(pt(refs)) > 3: d.polygon(T(pt(refs)), fill=255)
    lib = np.asarray(lib) > 0
    rng = np.random.default_rng(7); PASSO = 11.0
    gx, gz = np.meshgrid(np.arange(0, LARG, PASSO), np.arange(0, PROF, PASSO))
    px = (gx + rng.uniform(-PASSO / 2, PASSO / 2, gx.shape)).clip(0, LARG - 1).ravel(); pz = (gz + rng.uniform(-PASSO / 2, PASSO / 2, gz.shape)).clip(0, PROF - 1).ravel()
    i, j = (pz / M).astype(int).clip(0, hh - 1), (px / M).astype(int).clip(0, ww - 1); h = q[i, j]
    ci, cj = (pz / CELL).astype(int).clip(0, nz - 2), (px / CELL).astype(int).clip(0, nx - 2); pend = np.hypot(H[ci, cj + 1] - H[ci, cj], H[ci + 1, cj] - H[ci, cj]) / CELL
    lontano = distance_transform_edt(~binary_dilation(np.asarray(Image.fromarray(lib).resize((ww // 8, hh // 8))) > 0)) * M * 8
    dist = lontano[(i // 8).clip(0, hh // 8 - 1), (j // 8).clip(0, ww // 8 - 1)]
    pr = np.maximum(k[i, j].astype(float), (osm[i, j] & (m[i, j] < 90)) * 0.8)
    pr *= np.clip((alto - h) / (alto - basso), 0, 1) * np.clip(1 - (dist - 800) / 2500, 0.3, 1)
    ok = (rng.uniform(0, 1, len(px)) < pr) & (pend < 1.2) & ~lib[i, j]
    px, pz = px[ok], pz[ok]; tot = len(px); MAX = 80000
    if tot > MAX: w_ = 1 / (1 + (dist[ok] / 700) ** 2); s_ = rng.choice(tot, MAX, replace=False, p=w_ / w_.sum()); px, pz = px[s_], pz[s_]
    U = C['unita']; assert max(px.max(), pz.max()) / U < 65535
    out = np.stack([np.round(px / U), np.round(pz / U), np.round(rng.uniform(.9, 1.5, len(px)) * 100)], 1).astype('<u2')
    json.dump({'_nota': 'Uint16 x, z (in "unita" metri dall\'angolo nord-ovest), scala x100, in base64', 'unita': U, 'dati': base64.b64encode(out.tobytes()).decode()}, open(OUT + '/alberi.json', 'w'), ensure_ascii=False)
    o = a[::2, ::2].copy(); kk = (k | (osm & (m < 90)))[::2, ::2]; o[k[::2, ::2]] = o[k[::2, ::2]] // 2 + np.array([127, 0, 45], np.uint8); e = kk & ~k[::2, ::2]; o[e] = o[e] // 2 + np.array([127, 100, 0], np.uint8)
    im = Image.fromarray(o); im.thumbnail((1500, 1500)); im.save(f'{TMP}/{ID}-bosco.png'); print('alberi candidati', tot, 'scritti', len(px), 'maschera foto', round(float(k.mean()), 3), 'osm', round(float(osm.mean()), 3))

# ---------- dettagli ----------
def dettagli():
    from shapely.geometry import LineString, MultiLineString, Point, Polygon
    from shapely.ops import nearest_points
    def poligono(refs):
        p = pt(refs)
        if len(p) < 4 or refs[0] != refs[-1] or len(p) != len(refs): return None
        q = Polygon(p); q = q if q.is_valid else q.buffer(0)
        return q if q.geom_type == 'Polygon' and q.area > 8 else None
    def anello(p, tol=1.0): return [[round(x, 1), round(z, 1)] for x, z in list(p.simplify(tol).exterior.coords)[:-1]]
    dentro = lambda x, z: x0 < x < -x0 and z0 < z < -z0
    reti = MultiLineString([LineString(p) for p in piste + funi if len(p) > 1])
    foto_ = Image.open(f'{TMP}/{ID}-foto.png').convert('RGB') if os.path.exists(f'{TMP}/{ID}-foto.png') else None
    def tetto(p):
        if not foto_: return '#6d5148'
        M = foto_.width / LARG; a, b, c, d = p.bounds; o = (int((a - x0) * M), int((b - z0) * M)); w, h = int((c - a) * M) + 2, int((d - b) * M) + 2
        m = Image.new('L', (w, h)); ImageDraw.Draw(m).polygon([((x - x0) * M - o[0], (z - z0) * M - o[1]) for x, z in p.exterior.coords], fill=255)
        return '#%02x%02x%02x' % tuple(int(v) for v in np.median(np.asarray(foto_.crop((*o, o[0] + w, o[1] + h)))[np.asarray(m) > 0], 0))
    ed = [('w%d' % i, poligono(r), t) for i, (r, t) in vie.items() if t.get('building', 'no') != 'no']
    for i, (mem, t) in rel.items():
        if t.get('building', 'no') != 'no': ed += [('w%d' % m['ref'], poligono(vie[m['ref']][0]), t) for m in mem if m['type'] == 'way' and m['role'] != 'inner' and m['ref'] in vie]
    ed = [(i, p, t) for i, p, t in ed if p is not None and dentro(p.centroid.x, p.centroid.y)]
    rif, usati, avvisi = [], set(), []
    for nome, tipo, oid, pag, *ore in C['locali']:
        n = int(oid[1:])
        if oid[0] == 'n': P = Point(nodi[n][:2])
        else: P = poligono(vie[n][0]).representative_point()
        k = min(range(len(ed)), key=lambda i: ed[i][1].distance(P)); d = ed[k][1].distance(P)
        if d < 25:
            Q = P if d == 0 and oid[0] == 'n' and ed[k][1].area > 600 else (ed[k][1].representative_point() if k not in usati else nearest_points(ed[k][1], P)[0]); usati.add(k)
        else: Q = P; avvisi.append(f'{nome}: nessun edificio OSM entro 25 m ({d:.0f})')
        rif.append({'nome': nome, 'tipo': tipo, 'x': round(Q.x, 1), 'z': round(Q.y, 1), 'orari': ore[0] if ore else None, **({'fonteOrari': C['fonteOrari']} if ore else {}), 'pagina': C['pagina'] if pag == 1 else pag, 'confermato': bool(pag)})
    R = C.get('raggioEdifici', 300); edifici, veri = [], 0
    for k, (i, p, t) in enumerate(ed):
        if k not in usati:
            if p.distance(reti) > R or t['building'] in ('transportation', 'train_station', 'ruins') or t.get('aerialway') or any(p.distance(Point(c)) < 1 or p.centroid.distance(Point(c)) < 30 for c in capi): continue
        h = None
        try: h = float(t['height'].split()[0]) if 'height' in t else float(t['building:levels']) * 3 if 'building:levels' in t else None
        except ValueError: pass
        veri += h is not None; a = p.area
        edifici.append({'p': anello(p), 'h': round(h if h else 4 if a < 60 else 6 if a < 200 else 9 if a < 700 else 12, 1), 'tetto': tetto(p)})
    if len(edifici) > 900:  # limite per il telefono: prima i locali, poi i più vicini a piste e impianti
        d_ = [-1 if any(Polygon(e['p']).distance(Point(r['x'], r['z'])) < 1 for r in rif) else Polygon(e['p']).distance(reti) for e in edifici]
        edifici = [edifici[i] for i in sorted(sorted(range(len(edifici)), key=lambda i: d_[i])[:900])]
    laghi = []
    poz = [(poligono(r), t) for r, t in vie.values() if t.get('natural') == 'water'] + [(poligono(c), t) for mem, t in rel.values() if t.get('natural') == 'water' and t.get('water') != 'river' for c in anelli([m['ref'] for m in mem if m['type'] == 'way' and m['role'] != 'inner'])]
    for p, t in poz:
        if p is None or not dentro(p.centroid.x, p.centroid.y) or t.get('emergency') or t.get('water') in ('river', 'wastewater', 'pool', 'stream') or p.area < C.get('lagoMinimo', 400): continue
        bac = bool(re.search('nnevamento|artificiale', t.get('name', '') + t.get('note', '')))
        laghi.append({'nome': t.get('name'), 'tipo': 'bacino innevamento' if bac else 'lago', 'p': anello(p, 1.5)})
    park = []
    for r, t in vie.values():
        if t.get('amenity') == 'parking' and t.get('parking') not in ('underground', 'multi-storey') and 'building' not in t:
            p = poligono(r)
            if p and p.area > 150 and dentro(p.centroid.x, p.centroid.y) and p.distance(reti) < R: park.append({'nome': t.get('name'), 'p': anello(p)})
    cann = sorted([round(x, 1), round(z, 1)] for x, z, t in nodi.values() if t.get('man_made') == 'snow_cannon' and dentro(x, z))
    json.dump({'fonte': 'OpenStreetMap contributors (ODbL); tetti: ortofoto (vedi foto.json)', 'data': C.get('data', '2026-12-22'), 'fonteOrari': C.get('fonteOrari'), 'rifugi': rif, 'laghi': laghi, 'edifici': edifici, 'parcheggi': park, 'cannoni': cann},
              open(OUT + '/dettagli.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print('rifugi', len(rif), 'laghi', len(laghi), 'edifici', len(edifici), 'altezza da OSM', veri, 'parcheggi', len(park), 'cannoni', len(cann), os.path.getsize(OUT + '/dettagli.json'), 'byte', avvisi)

print(ID, 'griglia', nx, nz, 'x0', x0, 'z0', z0)
{'foto': foto, 'alberi': alberi, 'dettagli': dettagli, 'regioni': regioni}[COSA]()
