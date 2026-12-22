"""Scarica da api.openstreetmap.org tutti i dati OSM di un rettangolo e li salva in un JSON (nodi, vie, relazioni). A mano, NON nel workflow.
Uso: python3 strumenti/osm3d.py S W N E uscita.json"""
import json, sys, time, urllib.error, urllib.request
S, W, N, E = map(float, sys.argv[1:5])
tutti = {}
def scarica(b, k=0):
    u = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=%f,%f,%f,%f' % (b[1], b[0], b[3], b[2])
    try:
        j = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'ski-map-render/1.0'}), timeout=180))
    except urllib.error.HTTPError as ex:
        if ex.code == 400:  # troppi nodi: divide in quattro
            ms, mw = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
            for q in ((b[0], b[1], ms, mw), (b[0], mw, ms, b[3]), (ms, b[1], b[2], mw), (ms, mw, b[2], b[3])): scarica(q)
            return
        if k < 3: time.sleep(5 * (k + 1)); return scarica(b, k + 1)
        raise
    for e in j['elements']: tutti[(e['type'], e['id'])] = e
P = 0.04; la = S
while la < N - 1e-9:
    lo = W
    while lo < E - 1e-9: scarica((la, lo, min(la + P, N), min(lo + P, E))); lo += P
    la += P
json.dump({'elements': list(tutti.values())}, open(sys.argv[5], 'w'))
print(sys.argv[5], len(tutti))
