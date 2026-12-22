"""Foto del terreno della piantina 3D dall'Ortofoto VdA 2024 (WMS pubblico, CC BY 4.0, 20 cm): satellite.jpg (tutto il terreno) e zona-sci.jpg.
Dimensioni e rettangoli da scena.json, quindi si adatta al terreno tagliato. A mano, NON nel workflow. Uso: python3 strumenti/ortofoto.py pila/3d"""
import io, json, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
D = sys.argv[1]
WMS = 'https://servizisct.regione.vda.it/ows/public/WMS_Ortofoto2024'
S, N, W, E = 45.618, 45.742, 7.262, 7.352  # come piantina3d.py
LAT0 = (S + N) / 2; LON0 = (W + E) / 2
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111320

def riquadro(x0, z0, x1, z1, w, h):
    # la proiezione locale è lineare in lat/lon: un ritaglio EPSG:4326 combacia già con la griglia
    bbox = f'{LAT0 - z1 / KY:.9f},{LON0 + x0 / KX:.9f},{LAT0 - z0 / KY:.9f},{LON0 + x1 / KX:.9f}'
    u = f'{WMS}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortofoto_2024&STYLES=&CRS=EPSG:4326&BBOX={bbox}&WIDTH={w}&HEIGHT={h}&FORMAT=image/jpeg'
    for prova in range(4):
        try:
            im = Image.open(io.BytesIO(urllib.request.urlopen(u, timeout=90).read())).convert('RGB')
            if im.size == (w, h): return im
        except Exception as e:
            print('riprovo', e)
    raise SystemExit('riquadro non scaricato')

def foto(x0, z0, x1, z1, w, h, out, qualita):
    """Scarica a risoluzione doppia, a riquadri, e riduce a w x h."""
    PX = 1024; tot = Image.new('RGB', (w * 2, h * 2)); mx, mz = (x1 - x0) / (w * 2), (z1 - z0) / (h * 2)
    lista = [(i, j, min(PX, w * 2 - i), min(PX, h * 2 - j)) for j in range(0, h * 2, PX) for i in range(0, w * 2, PX)]
    with ThreadPoolExecutor(4) as ex:
        for (i, j, _, _), im in zip(lista, ex.map(lambda q: riquadro(x0 + q[0] * mx, z0 + q[1] * mz, x0 + (q[0] + q[2]) * mx, z0 + (q[1] + q[3]) * mz, q[2], q[3]), lista)):
            tot.paste(im, (i, j))
    tot.resize((w, h), Image.LANCZOS).save(out, quality=qualita, optimize=True, progressive=True)
    print(out, (w, h), os.path.getsize(out))

t = json.load(open(D + '/scena.json'))['terreno']
larg, prof = (t['nx'] - 1) * t['cella'], (t['nz'] - 1) * t['cella']
H = 2048
foto(t['x0'], t['z0'], t['x0'] + larg, t['z0'] + prof, round(H * larg / prof), H, D + '/satellite.jpg', 72)
if t.get('zonaSci'):
    foto(*t['zonaSci'], 2048, 2048, D + '/zona-sci.jpg', 74)
