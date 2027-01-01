"""terreno.json e scena.json della piantina 3D per i comprensori diversi da Pila (a mano, NON nel workflow; Pila: piantina3d.py).
Uso: python3 strumenti/scena3d.py CARTELLA_OSM cervinia|alagna|bormio|san-domenico|livigno ...
CARTELLA_OSM = mappe/altri-comprensori del progetto (osm/*.json da api.openstreetmap.org, ODbL; elenchi piste ufficiali sl-*.json e uff-*.json).
Rilievo: AWS Terrain Tiles (Terrarium, z14). Coordinate in metri dal centro del riquadro: x est, z sud."""
import base64, json, math, os, re, sys, unicodedata
import numpy as np
import dem

COL = {'blue': 'blu', 'red': 'rossa', 'black': 'nera', 'novice': 'blu', 'easy': 'blu', 'intermediate': 'rossa', 'advanced': 'nera', 'expert': 'nera'}
TIPO = {'gondola': 'telecabina', 'chair_lift': 'seggiovia', 'cable_car': 'funivia', 'magic_carpet': 'tapis roulant', 'platter': 'sciovia', 't-bar': 'sciovia', 'drag_lift': 'sciovia'}
CR = ("Piste e impianti © OpenStreetMap contributors (ODbL) · Rilievo: AWS Terrain Tiles (Copernicus EU-DEM e altre fonti pubbliche)")

STATO = {'cervinia': 'Stato Skilife, orari cervinia.it', 'alagna': 'Stato Skilife, orari Monterosa Ski', 'bormio': 'Stato e orari bormioski.eu', 'san-domenico': 'Stato e orari san-domenico.com', 'livigno': 'Stato e orari skipasslivigno.com · Misure: carosello3000.com, mottolino.com · Registro piste Regione Lombardia (CC0)'}

# impianti: (nome mostrato, nome in data.json o None se la fonte non lo dà, vie OSM)
AREE = {
 'cervinia': dict(titolo='CERVINIA 3D', nome='Cervinia', riq=(45.870, 45.990, 7.585, 7.755), cella=50, osm=['cervinia2'], uff=['sl-cervinia'], zona=(45.875, 7.615, 45.965, 7.725),
  vista=[-6900, 3300, 4300], alza=2650, luoghi=[('Breuil-Cervinia', 45.9341, 7.6336), ('Plan Maison', 45.9407, 7.6541), ('Plateau Rosa', 45.9345, 7.7077), ('Cime Bianche Laghi', 45.9301, 7.6802), ('Valtournenche', 45.8882, 7.6240), ('Cervino 4.478 m', 45.9764, 7.6586)],
  impianti=[('Breuil - Plan Maison (A)', 'A - BREUIL - PLAN MAISON', [114942017]), ('Breuil - Plan Maison II (B)', 'B - BREUIL - PLAN MAISON II', [22341548]), ('Baby La Vieille', 'B - LA VIEILLE', [29999098]),
   ('Pancheron (C)', 'C - PANCHERON', [49885289]), ('Cretaz (E)', 'E - CRETAZ', [22341549]), ('Laghi Cime Bianche - Plateau Rosa (F)', "F - LAGHI CIME BIANCHE - PLATEAU ROSA'", [22341544]), ('Cielo Alto (G)', 'G - CIELO ALTO', [50249647]),
   ('Campetto (H)', 'H - CAMPETTO', [29997875]), ('Plan Maison (N)', 'N - PLAN MAISON', [22341545]), ('Fornet (O)', 'O - FORNET', [22341546]), ('Bontadini (P)', 'P - BONTADINI', [22341547]), ('Tappeto Plan Maison', 'PLAN-MAISON - PLAN-MAISON', [322784409]),
   ('Plan Maison - Laghi Cime Bianche (T)', 'T - PLAN MAISON - LAGHI CIME BIANCHE', [322784212]), ('Tappeto Cretaz', 'T-CAMPETTO - TAPPETO CAMPETTO', [49884628]), ('Lago Goillet (Z)', 'Z - LAGO GOILLET', [102661014]),
   ('Salette (Valtournenche)', 'Valtournenche: D - Salette', [30833737]), ('Motta (Valtournenche)', 'Valtournenche: E - Segg. La Motta', [30833738]), ("Becca d'Aran (Valtournenche)", "Valtournenche: C - Segg. Becca d'Aran", [93487599]), ('Bec Carré (Valtournenche)', 'Valtournenche: F - Segg. Bec Carre', [30833739]), ('Du Col (Valtournenche)', 'Valtournenche: G - Segg. DuCol', [30833740]), ('Gran Sometta (Valtournenche)', 'Valtournenche: H - SG h GRAN SOMETTA', [30833742])]),
 'alagna': dict(titolo='MONTEROSA 3D', nome='Alagna e Monterosa Ski', riq=(45.800, 45.945, 7.690, 7.965), cella=60, osm=['monterosa2'], uff=['sl-alagna', 'sl-gressoney', 'sl-champoluc'], zona=(45.822, 7.722, 45.893, 7.948),
  vista=[300, 6300, 10300], alza=2400, luoghi=[('Alagna', 45.8533, 7.9351), ('Passo dei Salati', 45.8780, 7.8695), ('Stafal', 45.8579, 7.8120), ('Gressoney-La-Trinité', 45.8319, 7.8233), ('Champoluc', 45.8366, 7.7315), ('Frachey', 45.8547, 7.7335), ('Colle Bettaforca', 45.8698, 7.7807), ('Monte Rosa', 45.9369, 7.8668)],
  impianti=[('Alagna - Pianalunga', 'Alagna: ALAGNA-PIANALUNGA', [33053558]), ('Pianalunga - Cimalegna - Salati', 'Alagna: PIANALUNGA-CIMALEGNA-SALAT', [33053519]), ('Cimalegna - Passo dei Salati', 'Alagna: CIMALEGNA-SALATI', [552160243]),
   ('Pianalunga - Bocchetta', 'Alagna: PIANALUNGA-BOCCHETTA', [59410312]), ('Tapis roulant Pianalunga', 'Alagna: TAPIS ROULANT PIANALUNGA', [913828374]), ('Wold 2', 'Alagna: WOLD 2', [322717863]), ('Tapis roulant Wold', 'Alagna: TAPIS ROULANT WOLD', [914671414]),
   ("Stafal - Sant'Anna", 'Gressoney: STAFAL-SANTANNA', [33120843]), ("Sant'Anna - Colle Bettaforca", 'Gressoney: SANTANNA-BETTAFORCA', [33120858]), ("Tapis roulant Sant'Anna 1", 'Gressoney: TAPIS ROULANT SANTANNA 1', [1094470238]), ("Tapis roulant Sant'Anna 2", 'Gressoney: TAPIS ROULANT SANTANNA 2', [1094470361]),
   ('Moos', 'Gressoney: MOOS', [1314725376]), ('Stafal - Gabiet', 'Gressoney: STAFAL-GABIET', [34131067]), ('Gabiet - Lago', 'Gressoney: GABIET-LAGO', [33053561]), ('Gabiet - Passo dei Salati', 'Gressoney: GABIET-PASSO DEI SALATI', [33053550]),
   ('Bedemie - Seehorn', 'Gressoney: BEDEMIE-SEEHORN', [33202442]), ('Punta Jolanda', 'Gressoney: PUNTA JOLANDA', [33053610]), ('Passo dei Salati - Indren', 'Gressoney: PASSO DEI SALATI-INDREN', [68733921]),
   ('Champoluc - Crest', 'Champoluc: CHAMPOLUC-CREST', [648887133]), ('Crest - Alpe Ostafa III', 'Champoluc: CREST-ALPE OSTAFA III', [33053598]), ('Alpe Ostafa - Colle Sarezza II', 'Champoluc: ALPE OSTAFA-COLLE SAREZZA II', [33053522]), ('Fontaney 1', 'Champoluc: FONTANEY 1', [322745420]), ('Fontaney 2', 'Champoluc: FONTANEY 2', [322745419]),
   ('Lago Ciarcerio - Belvedere', 'Champoluc: LAGO CIARCERIO-ALPE BELVEDERE', [33053530, 1547961889]), ('Frachey - Alpe Ciarcerio', 'Champoluc: FRACHEY-ALPE CIARCERIO', 'funicolare'), ('Tapis roulant Alpe Ciarcerio', 'Champoluc: ALPE CIARCERIO', [322721709]), ('Alpe Mandria', 'Champoluc: ALPE MANDRIA', [33119968]), ('Bettaforca', 'Champoluc: BETTAFORCA', [51988856])]),
 'bormio': dict(titolo='BORMIO 3D', nome='Bormio', riq=(46.395, 46.485, 10.335, 10.455), cella=36, osm=['bormio2'], uff=['uff-bormio'], zona=(46.415, 10.365, 46.470, 10.425),
  vista=[-900, 2300, -5600], alza=1950, luoghi=[('Bormio', 46.4640, 10.3710), ('Bormio 2000', 46.4442, 10.3882), ('Cima Bianca 3000', 46.4205, 10.4110), ('Ciuk', 46.4536, 10.3877)],
  impianti=[('Bormio - Bormio 2000', 'Bormio - Bormio 2000 (cabinovia)', [32471905]), ('Bormio 2000 - Cima Bianca', 'Bormio 2000 - Cima Bianca (funivia)', [32487407]), ('Bormio 2000 - Cimino', 'Bormio 2000 - Cimino (seggiovia 4 posti)', [32471907]), ('Pian dei Larici', 'Pian dei Larici (seggiovia 3 posti)', [99016135]),
   ('Valbella - 3000', 'Valbella - 3000 (seggiovia 4 posti)', [32488148]), ('Ciuk - Laghetti', 'Ciuk - Laghetti (seggiovia 4 posti)', [32488156]), ('Scoiattoli 1', 'Scoiattoli 1 (sciovia)', [157911588]), ('Scoiattoli 2', 'Scoiattoli 2 (sciovia)', [157911587]),
   ('The Jungle', 'The Jungle (sciovia)', [322899859]), ('Marmotta', 'Marmotta (tappeto)', [322899641]), ('Gipeto', 'Gipeto (tappeto)', [322899642]), ('Lepre Bianca', 'Lepre Bianca (tappeto)', [322899224])]),
 'san-domenico': dict(titolo='SAN DOMENICO 3D', nome='San Domenico', riq=(46.235, 46.290, 8.155, 8.250), cella=30, osm=['sandomenico2'], uff=['uff-san-domenico'], zona=(46.245, 8.180, 46.277, 8.228),
  vista=[-900, 2300, 4300], alza=1850, luoghi=[('San Domenico', 46.2495, 8.1882), ('Alpe Ciamporino', 46.2605, 8.1942), ('Dosso', 46.2626, 8.2178), ('Bondolero', 46.2721, 8.2169)],
  impianti=[('San Domenico - Alpe Ciamporino', 'San Domenico – Alpe Ciamporino', [299978772]), ('Ciamporino', 'Ciamporino', [299978768]), ('Ciamporino - Dosso', 'Ciamporino – Dosso', [299978770]), ('Bondolero', 'Bondolero', [299978771]), ('Tappeto 1', 'Tappeto 1', [299978769]), ('Tappeto 2', 'Tappeto 2', [912728655])]),
 'livigno': dict(titolo='LIVIGNO 3D', nome='Livigno', riq=(46.488, 46.566, 10.055, 10.190), cella=40, osm=['livigno2'], uff=['uff-livigno'], zona=(46.505, 10.068, 46.552, 10.178),
  vista=[-200, 3700, -6700], alza=2050, luoghi=[('Livigno', 46.5385, 10.1375), ('Carosello 3000', 46.5169, 10.0880), ('Blesaccia', 46.5264, 10.0907), ('Costaccia', 46.5430, 10.1176), ('Mottolino', 46.5281, 10.1627), ('Monte Sponda', 46.5171, 10.1597), ('Monte della Neve', 46.5104, 10.1518), ('Trepalle', 46.5290, 10.1735), ("Passo d'Eira", 46.5383, 10.1660), ('Lago di Livigno', 46.5620, 10.1480)],
  impianti=[('Teola Pianoni Bassi (1)', '1 Seggiovia Teola Pianoni bassi', [37802253]), ('Planon (2)', '2 Sciovia Planon', [761337677]), ('Mottolino (3)', '3 Telecabina Mottolino', [60168114]), ('Valfin Monte Neve (4)', '4 Seggiovia Valfin Monte Neve', [37802255]),
   ('Monte Sponda (5)', '5 Seggiovia Monte Sponda', [37802256]), ('Easy Lift (6)', '6 Sciovia Easy Lift', [659562739]), ('Yepi Lift (7)', '7 Seggiovia Yepi Lift', [659562736]), ('Trepalle (8)', '8 Seggiovia Trepalle', [37802254]),
   ('Palipert (9)', '9 Sciovia Palipert', [322940749]), ('Amerikan (10)', '10 Sciovia Amerikan', [322940834]), ('Carosello 3000 I (11)', '11 Telecabina Carosello 3000 I', [531902028]), ('Carosello 3000 II (12)', '12 Telecabina Carosello 3000 II', [531902030]),
   ('Baby Lac Salin (13)', '13 Seggiovia Baby Lac Salin', [49764844]), ('Federia (14)', '14 Seggiovia Federia', [37991374]), ('Blesaccia I (15)', '15 Seggiovia Blesaccia I', [37991376]), ('Altavista (16)', '16 Seggiovia Altavista', [37991377]),
   ('San Rocco (17a)', '17a Seggiovia San Rocco', [204017643]), ('San Rocco (17b)', '17b Sciovia San Rocco', [204017644]), ('Doss 18 (18)', '18 Sciovia Doss 18', [49766786]), ('Fontane Vetta (19)', '19 Seggiovia Fontane Vetta', [37991704]),
   ('Ski School Area (20)', '20 Sciovia Ski School Area', [322942777]), ('Del Sole (21)', '21 Sciovia Del Sole', [322942778]), ('Pian della Volpe (22)', '22 Sciovia Pian Della Volpe', [322942779]), ('Campo Scuola (23)', '23 Seggiovia Campo Scuola', [204017645]),
   ('Mini Lift Scuola (24)', '24 Sciovia Mini Lift Scuola', [204017647]), ('Livigno Centro - Tagliede (25)', '25 Telecabina Livigno Centro Tagliede', [37991706]), ('Olympic Park (26)', '26 Seggiovia Olympic Park', 'olympic'), ('Tagliede - Costaccia (27)', '27 Telecabina Tagliede Costaccia', [49766985]),
   ('Valandrea - Vetta (28)', '28 Seggiovia Valandrea Vetta', [37991703]), ('Botarel (29a)', '29a Seggiovia Botarel', [204017649]), ('Valandrea (29b)', '29b Sciovia Valandrea', [204017648]), ('Cassana (30)', '30 Telecabina Cassana', [204017650]),
   ('Tappeto Carosello 3000', None, [1502771408]), ("Tappeto Passo d'Eira", None, [761337672]), ('Tappeto Cassana', None, [761566112]), ('Tappeto Tagliede', None, [1360455738]), ('Tappeto Campo Scuola', None, [1364682504]), ('Tappeto Valandrea', None, [1365958914])]),
}
# Seggiovia 26 (nuova, non su OpenStreetMap): posizione STIMATA con i dati ufficiali (arrivo 2015 m, 648 m in orizzontale, partenza accanto alla telecabina 3 sulla cartina 2026-27).
OLYMPIC = [(46.5385, 10.1428), (46.5372, 10.1512)]
# Valtournenche: nome su OpenStreetMap -> nome su Skilife, abbinati per numero e nome ("Rientro 1" solo per numero).
# "Gran Pista di Valtournenche" non è nell'elenco di Skilife e resta senza stato.
CHIAVI_VT = {
 'VT 1 Reine Bianche': 'R BLANCHE',
 'VT 1a Chateau': 'CHATEAU',
 'VT 1b Trecar': 'TRECAR',
 'VT 2 Campetto': 'CAMPETTO',
 'VT 3 Crot': 'CROTS',
 'VT 4 Motta': 'MOTTA',
 'VT 5 S. Canestrini': 'CANESTRINI',
 'VT 5a Canestrini bis': 'CANESTRINI BIS',
 'VT 6 Canalino': 'CANALINO',
 'VT 7 Rientro 1': '100 FONTAINE',
 'VT 8 Roisette': 'ROISETTE',
 "VT 8a Becca d'Aran": "BECCA D'ARAN",
 'VT 8b Salette': 'SALETTE',
 'VT 9 Baracon': 'BARACON',
 'VT 10 Du Col': 'DU COL',
 'VT 11 Gran Sometta': 'GRAN SOMETTA',
 'VT 12 Gran Lago': 'GRAN LAGO',
 'VT 14 Tunnel': 'TUNNEL',
 'VT 15 E. Noussan': 'E NOUSSAN',
 'VT 15a Sigari': 'SIGARI',
 'VT 16 Gran Collet': 'GRAN COLLET',
}
VT_INCERTE = {'VT 7 Rientro 1'}
VT_NON_DISEGNATE = [('VT 18', 'Parco Giochi (Valtournenche)', 'PARCO GIOCHI'), ('VT 20', 'Ski Cross (Valtournenche)', 'SKI CROSS')]
# Impianto per salire dove la vicinanza delle stazioni non basta o sbaglia (scelto guardando tracciati e quote).
SALITE = {
 'livigno': {'Capriolo': 'Mottolino (3)', 'Libellula': 'Monte Sponda (5)', 'Trepalle I': 'Trepalle (8)', 'Nera': 'Valfin Monte Neve (4)', 'Scoiattolo': 'Valfin Monte Neve (4)', 'Autostrada': 'Valfin Monte Neve (4)', 'Ski Wegg': 'Valfin Monte Neve (4)', 'OSM 20 Delle Cime': 'Valfin Monte Neve (4)', 'OSM 24 Paradisin': 'Valfin Monte Neve (4)', 'OSM 25 Planon': 'Valfin Monte Neve (4)', 'OSM 26 Giorgio Rocca': 'Teola Pianoni Bassi (1)', 'OSM 2 Pemonte 2': 'Mottolino (3)',
  'Mottolino I': 'Mottolino (3)', 'Degli amanti': 'Mottolino (3)', 'Ermellini': 'Yepi Lift (7)', 'Passo Eira II': 'Yepi Lift (7)', 'Marmotta': 'Monte Sponda (5)', 'Pernice': 'Monte Sponda (5)', 'Rondinella': 'Monte Sponda (5)', 'Sponda FIS': 'Monte Sponda (5)', 'Sponda': 'Trepalle (8)', 'Trepalle II': 'Trepalle (8)',
  'Blesaccia II': 'Altavista (16)', 'Canalino': 'Altavista (16)', 'Diagonale': 'Altavista (16)', 'Zuelli': 'Altavista (16)', 'Femminile': 'Altavista (16)', 'Centrale': 'Carosello 3000 II (12)', 'Polvere': 'Carosello 3000 II (12)', 'Gessi': 'Federia (14)', 'K.L.': 'Federia (14)', 'Rin': 'Fontane Vetta (19)', 'Bellavista': 'Fontane Vetta (19)',
  'Larice - FIS': 'Tagliede - Costaccia (27)', 'Natale': 'Tagliede - Costaccia (27)', 'Zeta': 'Livigno Centro - Tagliede (25)', 'Valandrea': 'Tagliede - Costaccia (27)', 'Costaccia': 'Tagliede - Costaccia (27)', 'Valandrea I': 'Botarel (29a)', 'Fontana nord': 'Valandrea - Vetta (28)', 'Valle': 'Fontane Vetta (19)', 'Verdolin': 'Trepalle (8)', 'Paramountains': 'Trepalle (8)', 'Federia destra': 'Federia (14)', 'Federia sinistra': 'Federia (14)', 'Cassana': 'Cassana (30)', 'Cunabella': 'Valandrea - Vetta (28)'},
 'cervinia': {'7': 'Laghi Cime Bianche - Plateau Rosa (F)', '7BIS': 'Laghi Cime Bianche - Plateau Rosa (F)', '35': 'Laghi Cime Bianche - Plateau Rosa (F)', '5A': 'Breuil - Plan Maison (A)', '36': 'Lago Goillet (Z)', '37': 'Lago Goillet (Z)', '38': 'Lago Goillet (Z)', '39': 'Lago Goillet (Z)', 'VT 1 Reine Bianche': 'Bec Carré (Valtournenche)', 'VT 16 Gran Collet': 'Bec Carré (Valtournenche)', 'VT 1b Trecar': 'Bec Carré (Valtournenche)', 'VT 6 Canalino': 'Bec Carré (Valtournenche)'},
 'alagna': {'C7': 'Lago Ciarcerio - Belvedere', 'C8': 'Lago Ciarcerio - Belvedere', 'G3b': 'Punta Jolanda', 'G6': 'Stafal - Gabiet', 'C19': 'Champoluc - Crest', 'V14': 'Alagna - Pianalunga', 'V3': 'Pianalunga - Cimalegna - Salati'},
 'bormio': {'A3': 'Bormio - Bormio 2000', 'A4': 'Bormio - Bormio 2000', 'W': 'Bormio - Bormio 2000', 'V': 'Bormio - Bormio 2000', 'OSM S5 Skiweg Bormio': 'Bormio - Bormio 2000'},
 'san-domenico': {'Diei 3': 'Ciamporino'},
 'pila': {'14': 'Gorraz Gran Grimod', '23': 'La Nouva', '29': 'Aosta - Pila'},
}
SD_COL = {'Campo Scuola': 'blu', 'Baby': 'blu', 'Salarioli': 'blu', 'La Valletta': 'nera', 'Bondolero 1': 'nera', 'Bondolero 2': 'nera', 'La Sella': 'rossa', 'Bondolero 3': 'rossa'}
R = sys.argv[1]
carica = lambda n: json.load(open(os.path.join(R, n + '.json')))

def bello(s):
    """MAIUSCOLO della fonte -> Maiuscole Normali."""
    t = re.sub(r"[^\W\d_]+", lambda m: m.group(0).capitalize(), s.lower())
    return re.sub(r'\b(De|Dei|Del|Della|Delle|Di|La|Il)\b', lambda m: m.group(0).lower() if m.start() else m.group(0), t)

for ID in sys.argv[2:]:
    A = AREE[ID]; S, N, W, E = A['riq']; LAT0, LON0 = (S + N) / 2, (W + E) / 2; KX, KY = 111320 * math.cos(math.radians(LAT0)), 111320; CELL = float(A['cella'])
    nx, nz = int((E - W) * KX // CELL) + 1, int((N - S) * KY // CELL) + 1; x0, z0 = -(nx - 1) * CELL / 2, -(nz - 1) * CELL / 2
    LO, LA = np.meshgrid(LON0 + (x0 + np.arange(nx) * CELL) / KX, LAT0 - (z0 + np.arange(nz) * CELL) / KY); H = dem.sample(LA, LO)
    OUT = ID + '/3d'; os.makedirs(OUT, exist_ok=True)
    json.dump({'_nota': 'Uint16 little-endian in base64 (vedi strumenti/).', 'dati': base64.b64encode(np.clip(np.round(H * 10), 0, 65535).astype('<u2').tobytes()).decode()}, open(OUT + '/terreno.json', 'w'))
    xz = lambda la, lo: ((lo - LON0) * KX, -(la - LAT0) * KY)
    def alt(x, z):
        i, j = (x - x0) / CELL, (z - z0) / CELL; a, b = min(nx - 2, max(0, int(i))), min(nz - 2, max(0, int(j))); f, g = i - a, j - b
        return (H[b, a] * (1 - f) + H[b, a + 1] * f) * (1 - g) + (H[b + 1, a] * (1 - f) + H[b + 1, a + 1] * f) * g
    def dens(c, passo=12.0):
        o = [c[0]]
        for a, b in zip(c, c[1:]):
            k = max(1, int(math.dist(a, b) // passo)); o += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(1, k + 1)]
        return [[round(x, 1), round(z, 1)] for x, z in o]
    EL = {(e['type'], e['id']): e for f in A['osm'] for e in carica('osm/' + f)['elements']}
    punti = lambda w: [EL['node', n] for n in w['nodes'] if ('node', n) in EL]
    UFF = {}
    for f in A['uff']:
        pre = {'sl-alagna': 'Alagna: ', 'sl-gressoney': 'Gressoney: ', 'sl-champoluc': 'Champoluc: '}.get(f, '')
        for k, v in carica(f).items():
            if k == 'Skia' or k == 'SB' and not v[1]: continue
            UFF[k] = {'n': k, 'nome': v[0] if ID in ('bormio', 'san-domenico', 'livigno') else bello(v[0]), 'colore': COL.get(v[1], 'raccordo'), 'chiave': (k + ' ' + v[0]) if ID == 'bormio' else pre + v[0]}
    if ID == 'alagna': UFF['G3b'] = {'n': 'G3b', 'sigla': 'G3', 'nome': 'Jolanda parte bassa', 'colore': 'rossa', 'chiave': 'Gressoney: JOLANDA parte bassa'}
    if ID == 'cervinia':
        # 16 e 16BI hanno lo stesso nome: aggiorna.py aggiunge il numero, qui serve la stessa chiave
        nomi = [u['chiave'] for u in UFF.values()]
        for k, u in UFF.items():
            if nomi.count(u['chiave']) > 1: u['chiave'] += f' ({k})'
        for n, nome, ch in VT_NON_DISEGNATE: UFF[n] = {'n': n, 'sigla': n[3:], 'nome': nome, 'colore': 'raccordo', 'chiave': 'Valtournenche: ' + ch}
    if ID == 'san-domenico':
        for u in UFF.values(): u['sigla'] = ''
    if ID == 'livigno':  # terzo campo = numero di mottolino.com, dove c'è
        for k, v in carica('uff-livigno').items(): UFF[k]['sigla'] = v[2]
    CFG = carica('cfg-' + ID); regole = CFG.get('assegna')
    confine = [(s[i], s[i + 1]) for s in (carica('osm/border-cervinia') if ID == 'cervinia' else []) for i in range(len(s) - 1)]
    def italia(la, lo):
        return not confine or sum(1 for a, b in confine if (a[1] > lo) != (b[1] > lo) and a[0] + (lo - a[1]) / (b[1] - a[1]) * (b[0] - a[0]) > la) % 2 == 1

    def ufficiale(w, t, nome, ref, la):
        """Numero dell'elenco ufficiale, o None se non riconoscibile con sicurezza."""
        if regole:
            for r in regole:
                if (r.get('id') is None or r['id'] == w['id']) and (r.get('ref') is None or r['ref'] == ref) and (r.get('nome') is None or re.search(r['nome'], nome, re.I)): return r['uff'][0]
            return None
        if ID == 'alagna':
            if ref == 'G3' and w['id'] == 33202040: return 'G3b'
            k = 'B8' if ref == 'B8-B9' else ref
            return k if k in UFF else None
        if la < 45.918: return None  # Valtournenche: numeri uguali a quelli di Cervinia ma piste diverse
        k = re.split(r'\s*/\s*', ref)[0]
        k = {'24bis': '24BI', '29bis': '29B', '3bis': '3B', '5bis': '5BIS', '6bis': '6B', '8bis': '8B', '9bis': '9B', '5a': '5A', '17': '16'}.get(k, k)
        if k == '7': k = '7A'  # su OSM è la "Ventina Ghiacciaio"
        return k if k in UFF else None

    # tracciati abbinati o ricostruiti a parte: [{n, p: [[lat, lon]...], stima, fonte, osm, osmParziale, colore, affidabilita}]
    extra = carica('piste-extra-' + ID) if os.path.exists(os.path.join(R, f'piste-extra-{ID}.json')) else []
    tolte = {x['osm'] for x in extra if x.get('osm') and not x.get('osmParziale')}  # vie OSM già dentro "extra": non vanno disegnate due volte
    coperti = {}
    for x in extra:
        if x.get('osm') and x.get('osmParziale'):
            v = punti(EL['way', x['osm']])  # il nodo OSM più vicino (coordinate arrotondate nel file)
            c = [min(v, key=lambda n: math.dist((n['lat'], n['lon']), q[:2]))['id'] for q in x['p']]; coperti.setdefault(x['osm'], set()).update(frozenset(z) for z in zip(c, c[1:]))
    def resti(w, q):
        """Tratti della via che non stanno già in "extra"."""
        if w['id'] not in coperti: return [q]
        out, cur = [], [q[0]]
        for a, b in zip(q, q[1:]):
            if frozenset((a['id'], b['id'])) in coperti[w['id']]:
                out.append(cur); cur = [b]
            else: cur.append(b)
        return [t for t in out + [cur] if len(t) > 1]

    piste, visti = [], set()
    for (ty, _), w in EL.items():
        t = w.get('tags', {})
        if ty != 'way' or t.get('piste:type') != 'downhill' or t.get('area') == 'yes' or t.get('piste:difficulty') == 'freeride': continue
        q = punti(w)
        if len(q) < 2: continue
        la, lo = sum(p['lat'] for p in q) / len(q), sum(p['lon'] for p in q) / len(q); b = CFG['bbox']
        nome = (t.get('piste:name') or t.get('name') or '').strip(); ref = (t.get('piste:ref') or t.get('ref') or '').strip()
        nome = CFG.get('nomi', {}).get(nome, nome)
        if w['id'] in CFG.get('senza_nome', []): nome = ref = ''  # nome OSM dubbio: resta solo il tracciato
        if not (b[0] <= la <= b[2] and b[1] <= lo <= b[3]) or not italia(la, lo) or re.search('bikepark|progetto|stillgelegt|Matterhorn|Grenz|Furggsattel|Theodulgl|Gandegg', nome, re.I) or (ID == 'cervinia' and re.match(r'(7[1-9]|8\d)', ref)): continue
        if w['id'] in tolte: continue
        parti = [dens([xz(p['lat'], p['lon']) for p in t_]) for t_ in resti(w, q)]
        for c in parti:
            if alt(*c[0]) < alt(*c[-1]): c.reverse()
        k = ufficiale(w, t, nome, ref, la); col = COL.get(t.get('piste:difficulty'), 'rossa')
        pezzi = [(k, c) for c in parti]
        if ID == 'bormio' and ref == 'C3' and parti:  # un solo tracciato OSM per C2 (sopra 2408 m) e C3 (sotto), quote dell'elenco ufficiale
            c = parti[0]; i = next((i for i, p in enumerate(c) if alt(*p) < 2408), len(c)); pezzi = [(k, c[max(0, i - 1):] if j else c[:i]) for j, k in enumerate(('C2', 'C3'))]
        for k, c in pezzi:
            if len(c) < 2: continue
            if k:
                u = UFF[k]; visti.add(k); p = dict(u, p=c)
                if p['colore'] == 'raccordo': p['colore'] = col
                if k in CFG.get('incerte', []): p['incerta'] = True
                if ID in ('cervinia', 'alagna') and nome and k not in ('B2', 'B8', 'G3', 'G3b', '16'): p['nome'] = re.sub(r'\s*\(.*\)$', '', nome)
            elif nome:  # tracciato con nome OSM che l'elenco ufficiale non ha o non permette di riconoscere: disegnato, senza stato
                p = {'n': ('VT ' if ID == 'cervinia' and la < 45.918 else 'OSM ') + (ref + ' ' if ref else '') + nome, 'sigla': ref, 'nome': nome + (' (Valtournenche)' if ID == 'cervinia' and la < 45.918 else ''), 'colore': col, 'chiave': None, 'p': c}
                if p['n'] in CHIAVI_VT: p['chiave'] = 'Valtournenche: ' + CHIAVI_VT[p['n']]
                if p['n'] in VT_INCERTE: p['incerta'] = True
            else: p = {'n': None, 'nome': 'Raccordo', 'colore': 'raccordo', 'p': c}
            piste.append(p)
    for x in extra:
        if x['n'] not in UFF: print('   piste-extra: chiave sconosciuta', x['n']); continue
        fuori = [q for q in x['p'] if not (S <= q[0] <= N and W <= q[1] <= E)]
        if len(x['p']) < 2 or fuori: print('   piste-extra: tracciato non valido', x['n']); continue
        c = dens([xz(*q[:2]) for q in x['p']])
        if alt(*c[0]) < alt(*c[-1]): c.reverse()
        p = dict(UFF[x['n']], p=c); p['colore'] = x.get('colore') or (COL.get(EL.get(('way', x.get('osm')), {}).get('tags', {}).get('piste:difficulty'), 'blu') if p['colore'] == 'raccordo' else p['colore'])
        if x.get('stima'): p['stima'] = True
        elif x.get('affidabilita') == 'bassa': p['incerta'] = True
        visti.add(x['n']); piste.append(p)
    # stesso numero = stesso nome (quello del tratto più lungo)
    for k in {p['n'] for p in piste if p['n']}:
        g = [p for p in piste if p['n'] == k]; m = max(g, key=lambda p: len(p['p']))
        for p in g: p['nome'], p['colore'] = m['nome'], m['colore']
    for p in piste:  # colori della cartina 2026-27 (il sito e OSM non li danno tutti)
        if ID == 'san-domenico' and p.get('n') in SD_COL: p['colore'] = SD_COL[p['n']]

    if os.path.exists(os.path.join(R, f'note-{ID}.json')):  # misure dei gestori, note sulle fonti, impianti delle piste non disegnate
        NO = carica('note-' + ID)
        for p in piste:
            if p['n'] in NO['misure']: p['misure'] = NO['misure'][p['n']]
            if p['n'] in NO['note']: p['nota'] = NO['note'][p['n']]
        for k, u in UFF.items():
            if k not in visti and k in NO['impianti']: u['dove'] = ', '.join(NO['impianti'][k])

    imp = []
    for nome, chiave, vie in A['impianti']:
        if vie == 'funicolare':
            q = {n['id']: n for (ty, _), w in EL.items() if ty == 'way' and w.get('tags', {}).get('railway') == 'funicular' for n in punti(w)}
            q = sorted(q.values(), key=lambda n: n['lon']); t = {}; tipo = 'funicolare'
        elif vie == 'olympic':
            q = [{'lat': a, 'lon': b} for a, b in OLYMPIC]; t = {'aerialway:occupancy': '4'}; tipo = 'seggiovia'
        else:
            w = EL['way', vie[0]]; t = w['tags']; q = punti(w); tipo = TIPO[t['aerialway']]
            for v in vie[1:]:
                r = punti(EL['way', v]); q = (r[::-1] + q[1:]) if r[0]['id'] == q[0]['id'] else (q + r[1:])
        c = [xz(p['lat'], p['lon']) for p in q]
        if alt(*c[0]) > alt(*c[-1]): c.reverse()
        if tipo in ('sciovia', 'funicolare') or vie == 'olympic': c = dens(c, 25.0 if tipo == 'funicolare' else 60.0)  # sostegni non sempre su OSM
        occ = t.get('aerialway:occupancy', '')
        if chiave == '3 Telecabina Mottolino': occ = ''  # fonti discordi: skipasslivigno.com 10, livigno.eu 12, OpenStreetMap 8
        imp.append({'nome': nome, 'chiave': chiave, 'osm': t.get('name'), 'tipo': tipo, 'posti': int(occ) if occ.isdigit() else None, 'bolla': t.get('aerialway:bubble') == 'yes', 'p': [[round(x, 1), round(z, 1)] for x, z in c]})
    a, b = xz(A['zona'][2], A['zona'][1]), xz(A['zona'][0], A['zona'][3])
    scena = {'_nota': 'Generato da strumenti/scena3d.py: OpenStreetMap (ODbL) + AWS Terrain Tiles. Metri: x est, z sud, origine al centro del riquadro.',
             'sito': {'titolo': A['titolo'], 'nome': A['nome'], 'lat': round(LAT0, 3), 'lon': round(LON0, 3), 'vista': A['vista'], 'quotaVista': A['alza'], 'crediti': CR + ' · ' + STATO[ID], 'foto': None,
                      'luoghi': [dict(zip(('nome', 'x', 'z'), (n, *map(round, xz(la, lo))))) for n, la, lo in A['luoghi']]},
             'terreno': {'file': 'terreno.json', 'nx': nx, 'nz': nz, 'cella': CELL, 'x0': x0, 'z0': z0, 'scala': 0.1, 'zonaSci': [round(a[0]), round(a[1]), round(b[0]), round(b[1])]},
             'piste': piste, 'impianti': imp, 'ufficiali': list(UFF.values()), 'salita': SALITE.get(ID, {})}
    vecchia = OUT + '/scena.json'
    if os.path.exists(vecchia):  # zonaSci e attribuzione della foto li decide ortofoto.py
        v = json.load(open(vecchia)); scena['terreno']['zonaSci'] = v['terreno']['zonaSci']; scena['sito']['foto'] = v['sito'].get('foto')
    elif os.path.exists(OUT + '/foto.json'):  # prima volta: dalla foto di base3d.py
        v = json.load(open(OUT + '/foto.json')); scena['terreno']['zonaSci'] = v['zonaSci']; scena['sito']['foto'] = ' · '.join(v['crediti'])
    json.dump(scena, open(vecchia, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(f'== {ID}: griglia {nx}x{nz}, quote {H.min():.0f}-{H.max():.0f}, {len(piste)} tratti, disegnate {len(visti)}/{len(UFF)}, senza stato {len({p["n"] for p in piste if p["n"] and not p.get("chiave")})}, impianti {len(imp)}')
    print('   mancano:', sorted(set(UFF) - visti))
    if not os.path.exists(ID + '/data.json'): print('   data.json non c\'è ancora: chiavi non controllate'); continue
    D = json.load(open(ID + '/data.json'))['impianti']; nomi = set(D['listaAperti'] + D['listaChiusi'])
    print('   impianti della fonte non disegnati:', sorted(nomi - {i['chiave'] for i in imp}), '| chiavi sconosciute:', sorted({i['chiave'] for i in imp if i['chiave']} - nomi))
    print('   piste chiuse non in elenco:', sorted(set(D['pisteChiuse']) - {u['chiave'] for u in UFF.values()}))
