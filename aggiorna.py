#!/usr/bin/env python3
"""Aggiorna i data.json dei comprensori (configurati in comprensori.json) e riepilogo.json per la home senza IA.

Fonti:
- Open-Meteo (senza chiave, uso non commerciale, CC BY 4.0): scelta automatica dei modelli,
  ECMWF IFS e MeteoSwiss ICON-CH2, alla quota di riferimento di ogni comprensorio
- MET Norway / Yr (api.met.no, senza chiave, CC BY 4.0)
- Bollettino meteo del Centro Funzionale della Regione Valle d'Aosta (solo comprensori VdA)
- Bollettini valanghe AINEVA in formato EAWS JSON su static.avalanche.report
- Skilife (Consorzio impianti a fune VdA): stato impianti e piste, dove disponibile

Con --solo-impianti aggiorna solo lo stato degli impianti (mattina, ogni 15 minuti): meteo, valanghe e
bollettino restano quelli dell'ultimo aggiornamento completo, con la loro ora.

Se una fonte non risponde, la sezione mantiene il dato precedente e viene segnata come incerta.
Solo libreria standard di Python.
"""
import html
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Rome")
NOW = datetime.now(TZ)
OUT = "data.json"
# MET Norway chiede un User-Agent con nome dell'app e un contatto (qui il sito del progetto)
UA = "sci-meteo/1.0 https://github.com/Brasc0/sci-meteo"

# Orari previsti dei run (ora italiana), devono corrispondere ai cron del workflow (c'è un test che lo controlla)
ORARI_IMPIANTI = [(7, 27), (7, 42), (7, 57)] + [(h, m) for h in (8, 9) for m in (12, 27, 42, 57)]
ORARI_COMPLETI = [(0, 12), (6, 20)] + [(h, 12) for h in range(10, 19)] + [(20, 27)]
ORARI = sorted(ORARI_IMPIANTI + ORARI_COMPLETI)

with open("comprensori.json", encoding="utf-8") as _f:
    IMPIANTI = json.load(_f)["impianti"]
GRADI = {"low": 1, "moderate": 2, "considerable": 3, "high": 4, "very_high": 5}
NOMI_GRADO = {1: "debole", 2: "moderato", 3: "marcato", 4: "forte", 5: "molto forte"}
GIORNI = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"]
WMO = {
    0: "Sereno", 1: "Poco nuvoloso", 2: "Parzialmente nuvoloso", 3: "Coperto",
    45: "Nebbia", 48: "Nebbia con brina", 51: "Pioviggine debole", 53: "Pioviggine",
    55: "Pioviggine intensa", 56: "Pioviggine gelata", 57: "Pioviggine gelata",
    61: "Pioggia debole", 63: "Pioggia", 65: "Pioggia forte", 66: "Pioggia gelata",
    67: "Pioggia gelata forte", 71: "Neve debole", 73: "Neve moderata", 75: "Neve forte",
    77: "Granelli di neve", 80: "Rovesci deboli", 81: "Rovesci", 82: "Rovesci forti",
    85: "Rovesci di neve deboli", 86: "Rovesci di neve forti", 95: "Temporale",
    96: "Temporale con grandine", 99: "Temporale con grandine",
}


_HOST_GIU = set()  # host che in questo run non hanno risposto a nessun tentativo: non li riprova


def get(url, timeout=30, tentativi=3):
    host = url.split("/")[2]
    if host in _HOST_GIU:
        raise RuntimeError(f"{host} non ha risposto prima in questo aggiornamento")
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "it-IT,it;q=0.9"})
    for n in range(tentativi):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if e.code < 500:
                raise
            print(f"tentativo {n + 1} fallito per {url}: {e}", file=sys.stderr)
            if n == tentativi - 1:
                raise
            time.sleep(10)
        except Exception as e:
            print(f"tentativo {n + 1} fallito per {url}: {e}", file=sys.stderr)
            if n == tentativi - 1:
                _HOST_GIU.add(host)
                raise
            time.sleep(10)


def fmt_ora(dt):
    return f"{GIORNI[dt.weekday()].lower()} {dt:%d/%m}, ore {dt.hour}:{dt:%M}"


def prossimo_run():
    for d in range(0, 2):
        giorno = (NOW + timedelta(days=d)).date()
        for h, m in ORARI:
            t = datetime(giorno.year, giorno.month, giorno.day, h, m, tzinfo=TZ)
            if t > NOW:
                return t
    return None


# ---------- Meteo ----------
GIORNI_METEO = 7
GIORNI_AFFIDABILI = 4  # dal 5° giorno in poi la previsione è segnata come tendenza
# Finestra di un giorno: dalle 6 del giorno alle 6 del giorno dopo, divisa in tre fasce.
# Il totale del giorno è la somma delle tre fasce (stessa finestra), per neve e pioggia.
FASCE = (("Mattina", "6-12", 6, 12), ("Pomeriggio", "12-18", 12, 18), ("Notte", "18-6", 18, 30))
NEVE_CM_PER_MM = 0.7  # stesso rapporto usato da Open-Meteo (cm di neve = mm d'acqua x 0,7)


def ora_intera(dt):
    return dt.replace(minute=0, second=0, microsecond=0)


def aggrega_giorno(day, periodi, istanti, adesso, indice=0):
    """Aggrega su una finestra 6-6 i dati di una fonte.

    periodi: dict con inizio (datetime locale), ore (durata), neve (cm), pioggia (mm), prob (% o None),
             codice (WMO o None), raffica (km/h o None). Le quantità di un periodo di più ore sono
             divise in parti uguali sulle singole ore (approssimazione per i blocchi di 6 ore di Yr).
    istanti: dict con t (datetime locale), temp, zero (valori istantanei).
    adesso:  ora dell'aggiornamento; le ore precedenti a quella in corso non vengono contate,
             così "oggi" vuol dire per tutte le fonti "dall'ora dell'aggiornamento in poi".
    Restituisce None se nella finestra non c'è nessun dato.
    """
    d0 = datetime.fromisoformat(day).replace(tzinfo=TZ)
    taglio = ora_intera(adesso)
    fasce = []
    for nome, ore_txt, h0, h1 in FASCE:
        fasce.append({"nome": nome, "ore": ore_txt, "inizio": d0 + timedelta(hours=h0), "fine": d0 + timedelta(hours=h1),
                      "neve": 0.0, "pioggia": 0.0, "prob": [], "temp": [], "coperte": 0, "codici": [], "raffiche": []})
    for p in periodi:
        n = max(1, int(p["ore"]))
        for k in range(n):
            s = p["inizio"] + timedelta(hours=k)
            if s < taglio:
                continue
            for f in fasce:
                if f["inizio"] <= s < f["fine"]:
                    f["neve"] += (p["neve"] or 0) / n
                    f["pioggia"] += (p["pioggia"] or 0) / n
                    f["coperte"] += 1
                    if p.get("prob") is not None:
                        f["prob"].append(p["prob"])
                    if p.get("codice") is not None:
                        f["codici"].append(p["codice"])
                    if p.get("raffica") is not None:
                        f["raffiche"].append(p["raffica"])
                    break
    for i in istanti:
        if i["t"] < taglio:
            continue
        for f in fasce:
            if f["inizio"] <= i["t"] < f["fine"] and i.get("temp") is not None:
                f["temp"].append(i["temp"])
                break
    if not any(f["coperte"] for f in fasce):
        return None
    # Zero termico: ore 6-18 del giorno; se sono già passate (oggi sera) le ore che restano nella finestra.
    z_da, z_a = max(taglio, d0 + timedelta(hours=6)), d0 + timedelta(hours=18)
    zero_ore = "6-18"
    if z_da >= z_a:
        z_da, z_a = taglio, d0 + timedelta(hours=30)
        zero_ore = f"dalle {taglio.hour} alle 6"
    elif z_da > d0 + timedelta(hours=6):
        zero_ore = f"{z_da.hour}-18"
    zeri = [i["zero"] for i in istanti if i.get("zero") is not None and z_da <= i["t"] < z_a]
    temps = [t for f in fasce for t in f["temp"]]
    codici = [x for f in fasce for x in f["codici"]]
    raffiche = [x for f in fasce for x in f["raffiche"]]
    out_fasce = []
    for f in fasce:
        attese = int((f["fine"] - max(f["inizio"], taglio)).total_seconds() // 3600)
        if f["fine"] <= taglio:
            stato, da = "passata", None
        elif f["inizio"] < taglio:
            stato, da = "parziale", taglio.hour
        elif f["coperte"] >= attese:
            stato, da = "intera", None
        elif f["coperte"] == 0:
            stato, da = "mancante", None
        else:
            stato, da = "incompleta", None
        dati = stato not in ("passata", "mancante")
        out_fasce.append({
            "nome": f["nome"], "ore": f["ore"], "stato": stato, "dalle": da, "oreConDati": f["coperte"],
            "oreAttese": attese if stato != "passata" else 0,
            "neveCm": round(f["neve"], 1) if dati else None,
            "neveTracce": dati and 0 < f["neve"] < 0.05,
            "pioggiaMm": round(f["pioggia"], 1) if dati else None,
            "probabilita": max(f["prob"]) if dati and f["prob"] else None,
            "tMedia": round(sum(f["temp"]) / len(f["temp"])) if dati and f["temp"] else None,
            # Fenomeno più intenso nella fascia (codice WMO; per Yr convertito dal simbolo): serve per l'icona
            "codice": max(f["codici"]) if dati and f["codici"] else None,
        })
    # Il totale del giorno è la somma delle fasce già arrotondate: così coincide con quello che si legge.
    neve = sum(f["neveCm"] or 0 for f in out_fasce)
    neve_grezza = sum(f["neve"] for f in fasce)
    pioggia = sum(f["pioggiaMm"] or 0 for f in out_fasce)
    codice = max(codici) if codici else None
    cielo = WMO.get(codice, "n.d.") if codice is not None else "n.d."
    quando = [f["nome"].lower() for f in out_fasce if (f["neveCm"] or 0) >= 0.5]
    descr = (f"Neve soprattutto: {', '.join(quando)}. " if quando else "") + f"Fenomeno più intenso: {cielo.lower()}"
    if zeri:
        z0, z1 = round(min(zeri), -2), round(max(zeri), -2)
        zero = f"{z0:.0f} m" if z0 == z1 else f"{z0:.0f}-{z1:.0f} m"
    else:
        zero = None
    oggi = d0.date() == adesso.date()
    notte_in_corso = d0.date() == adesso.date() - timedelta(days=1) and adesso.hour < 6
    return {
        "giorno": f"{GIORNI[d0.weekday()]} {d0.day}",
        "data": day,
        "finestra": f"dalle {taglio.hour}:00 alle 6 di oggi" if notte_in_corso
                    else f"dalle {taglio.hour}:00 di oggi alle 6 di domani" if oggi and taglio > d0 + timedelta(hours=6)
                    else f"dalle 6 di {GIORNI[d0.weekday()].lower()} alle 6 del giorno dopo",
        "oggiDaAdesso": notte_in_corso or (oggi and taglio > d0 + timedelta(hours=6)),
        "codice": codice,
        "min": round(min(temps)) if temps else None,
        "max": round(max(temps)) if temps else None,
        "neveCm": round(neve, 1),
        "neveTracce": round(neve, 1) == 0 and neve_grezza > 0,
        "pioggiaMm": round(pioggia, 1),
        "neve": descr,
        "zero": zero,
        "zeroOre": zero_ore if zero else None,
        "raffiche": round(max(raffiche)) if raffiche else None,
        "tendenza": indice >= GIORNI_AFFIDABILI,
        "fasce": out_fasce,
    }


def giorni_da(periodi, istanti, adesso, primo_giorno=None):
    """Applica aggrega_giorno ai giorni da oggi (o primo_giorno) in avanti."""
    g0 = primo_giorno or adesso.date()
    out = []
    # Prima delle 6 la notte in corso appartiene alla finestra 6-6 del giorno prima: senza quella riga
    # le ore da adesso alle 6 non comparirebbero da nessuna parte.
    inizio = -1 if adesso.hour < 6 and primo_giorno is None else 0
    for i in range(inizio, GIORNI_METEO):
        day = (g0 + timedelta(days=i)).isoformat()
        g = aggrega_giorno(day, periodi, istanti, adesso, i)
        if g:
            out.append(g)
    return out


def periodi_openmeteo(hourly):
    """Open-Meteo: neve, pioggia, rovesci, probabilità, raffiche e codice si riferiscono all'ora precedente
    l'orario indicato; temperatura e zero termico sono istantanei all'orario indicato."""
    periodi, istanti = [], []
    for i, t in enumerate(hourly["time"]):
        fine = datetime.fromisoformat(t).replace(tzinfo=TZ)
        neve = hourly["snowfall"][i]
        if hourly["temperature_2m"][i] is not None or hourly["freezing_level_height"][i] is not None:
            istanti.append({"t": fine, "temp": hourly["temperature_2m"][i], "zero": hourly["freezing_level_height"][i]})
        if neve is None:
            continue  # ora senza dato (oltre l'orizzonte del modello): non conta come 0
        pioggia = (hourly["rain"][i] or 0) + (hourly.get("showers", [None] * (i + 1))[i] or 0)
        periodi.append({"inizio": fine - timedelta(hours=1), "ore": 1, "neve": neve or 0, "pioggia": pioggia,
                        "prob": hourly["precipitation_probability"][i],
                        "codice": hourly["weather_code"][i], "raffica": hourly["wind_gusts_10m"][i]})
    return periodi, istanti


def meteo(c, modello=None, adesso=None):
    # Un giorno in più per avere anche la notte dell'ultimo giorno mostrato
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={c['lat']}&longitude={c['lon']}&elevation={c['quota']}"
        "&hourly=snowfall,rain,showers,precipitation_probability,temperature_2m,freezing_level_height,"
        "weather_code,wind_gusts_10m"
        f"&timezone=Europe%2FRome&forecast_days={GIORNI_METEO + 1}"
        + (f"&models={modello}" if modello else "")
    )
    periodi, istanti = periodi_openmeteo(json.loads(get(url))["hourly"])
    giorni = giorni_da(periodi, istanti, adesso or NOW)
    if not giorni:
        raise ValueError("nessun giorno disponibile")
    return giorni


# ---------- MET Norway / Yr ----------
YR = {
    "clearsky": ("Sereno", 0), "fair": ("Poco nuvoloso", 1), "partlycloudy": ("Parzialmente nuvoloso", 2),
    "cloudy": ("Coperto", 3), "fog": ("Nebbia", 45),
    "lightrain": ("Pioggia debole", 61), "rain": ("Pioggia", 63), "heavyrain": ("Pioggia forte", 65),
    "lightrainshowers": ("Rovesci deboli", 80), "rainshowers": ("Rovesci", 81), "heavyrainshowers": ("Rovesci forti", 82),
    "lightsleet": ("Pioggia mista a neve debole", 66), "sleet": ("Pioggia mista a neve", 66), "heavysleet": ("Pioggia mista a neve forte", 67),
    "lightsleetshowers": ("Rovesci di pioggia mista a neve", 66), "sleetshowers": ("Rovesci di pioggia mista a neve", 66),
    "heavysleetshowers": ("Rovesci forti di pioggia mista a neve", 67),
    "lightsnow": ("Neve debole", 71), "snow": ("Neve moderata", 73), "heavysnow": ("Neve forte", 75),
    "lightsnowshowers": ("Rovesci di neve deboli", 85), "snowshowers": ("Rovesci di neve", 85), "heavysnowshowers": ("Rovesci di neve forti", 86),
}


def yr_simbolo(code):
    base = (code or "").split("_")[0]
    if "thunder" in base:
        return ("Temporale", 95)
    return YR.get(base, ("n.d.", None))


def periodi_yr(ts):
    """MET Norway: next_1_hours / next_6_hours coprono l'intervallo che inizia all'orario indicato.
    Yr non dà i cm di neve: la precipitazione è neve se il simbolo è neve, o se la temperatura è
    sotto +0,5 °C e il simbolo non è pioggia; i cm sono stimati con lo stesso rapporto di Open-Meteo."""
    periodi, istanti, fine = [], [], None
    for e in ts:
        t = datetime.fromisoformat(e["time"].replace("Z", "+00:00")).astimezone(TZ)
        dati = e["data"]
        temp = dati["instant"]["details"].get("air_temperature")
        istanti.append({"t": t, "temp": temp, "zero": None})
        if fine and t < fine:
            continue
        for chiave, ore in (("next_1_hours", 1), ("next_6_hours", 6)):
            blocco = dati.get(chiave)
            if blocco and "precipitation_amount" in blocco.get("details", {}):
                mm = blocco["details"]["precipitation_amount"]
                sym = blocco["summary"]["symbol_code"]
                neve = "snow" in sym or (temp is not None and temp < 0.5 and "rain" not in sym)
                periodi.append({"inizio": t, "ore": ore, "neve": mm * NEVE_CM_PER_MM if neve else 0,
                                "pioggia": 0 if neve else mm, "prob": None,
                                "codice": yr_simbolo(sym)[1], "raffica": None})
                fine = t + timedelta(hours=ore)
                break
    return periodi, istanti


def meteo_yr(c, adesso=None):
    url = (f"https://api.met.no/weatherapi/locationforecast/2.0/complete"
           f"?lat={c['lat']:.4f}&lon={c['lon']:.4f}&altitude={c['quota']}")
    periodi, istanti = periodi_yr(json.loads(get(url))["properties"]["timeseries"])
    giorni = giorni_da(periodi, istanti, adesso or NOW)
    if not giorni:
        raise ValueError("nessun giorno disponibile")
    return giorni


# ---------- Bollettino Centro Funzionale VdA ----------
CF_URL = "https://cf.regione.vda.it/it/bollettino-meteo"
MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto",
        "settembre", "ottobre", "novembre", "dicembre"]
RE_GIORNO = re.compile(r"^(Lunedì|Martedì|Mercoledì|Giovedì|Venerdì|Sabato|Domenica) (\d{1,2}) (\w+) (\d{4})$")


def righe_testo(pagina):
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", pagina)
    s = re.sub(r"(?s)<!--.*?-->", " ", s)
    s = re.sub(r"(?i)<br\s*/?>|</(p|div|h\d|li|tr|td|th|strong|span)>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    return [r for r in (re.sub(r"\s+", " ", x).strip() for x in s.split("\n")) if r]


def dopo(righe, etichetta, n=1):
    """Le n righe che seguono la prima riga uguale a etichetta (None se manca)."""
    for i, r in enumerate(righe):
        if r == etichetta and i + n < len(righe):
            return righe[i + 1:i + 1 + n]
    return None


def cfvda():
    righe = righe_testo(get(CF_URL))
    inizio = next(i for i, r in enumerate(righe) if r == "Bollettino meteorologico")
    righe = righe[inizio:]
    emesso = None
    if righe[1].startswith("Emesso") and len(righe) > 2:
        emesso = (righe[1].replace("Emesso ", "") + " " + righe[2]).strip()
    situazione = (dopo(righe, "Situazione generale") or [None])[0]
    fine = next((i for i, r in enumerate(righe) if r == "Tendenza successiva"), len(righe))
    starts = [i for i, r in enumerate(righe[:fine]) if RE_GIORNO.match(r)]
    giorni = []
    for k, a in enumerate(starts):
        b = starts[k + 1] if k + 1 < len(starts) else fine
        blocco = righe[a:b]
        m = RE_GIORNO.match(blocco[0])
        mese = MESI.index(m.group(3).lower()) + 1
        data = f"{m.group(4)}-{mese:02d}-{int(m.group(2)):02d}"

        def campo(nome):
            v = dopo(blocco, nome)
            return v[0] if v else None

        def minmax(loc):
            v = dopo(blocco, loc, 2)
            if v and all(re.fullmatch(r"-?\d+ °C", x) for x in v):
                return {"min": int(v[0].split()[0]), "max": int(v[1].split()[0])}
            return None

        giorni.append({
            "giorno": f"{m.group(1)} {int(m.group(2))}",
            "data": data,
            "previsione": campo("Previsione"),
            "temperature": campo("Temperature"),
            "venti": campo("Venti"),
            "zeroTermico": (campo("Zero Termico:") or "").replace("»", "→").replace("m", " m").strip() or None,
            "temp1500": (campo("Temp 1500 m:") or "").replace("»", "→") or None,
            "temp3000": (campo("Temp 3000 m:") or "").replace("»", "→") or None,
            "aosta": minmax("Aosta"),
            "cogne": minmax("Cogne"),
            "segnalazioni": campo("Segnalazioni"),
        })
    if not giorni or not any(g["previsione"] for g in giorni):
        raise ValueError("struttura del bollettino cambiata")
    tendenza = None
    if fine < len(righe):
        coda = righe[fine + 1:]
        date = [r for r in coda[:6] if re.match(r"^[A-Z]{3} \d{1,2} [A-Z]{3} \d{4}$", r)]
        testo_t = (dopo(coda, "Attendibilità") or [None])[0]
        if testo_t:
            tendenza = {"giorni": [d.title() for d in date], "testo": testo_t}
    return {"emesso": emesso, "situazione": situazione, "giorni": giorni,
            "tendenza": tendenza, "url": CF_URL}


# ---------- Valanghe ----------
_BOLLETTINI = {}


def bollettino(giorno, regione):
    s = giorno.isoformat()
    chiave = (s, regione)
    if chiave not in _BOLLETTINI:
        try:
            _BOLLETTINI[chiave] = json.loads(get(f"https://static.avalanche.report/eaws_bulletins/{s}/{s}-{regione}.json"))
        except Exception:
            _BOLLETTINI[chiave] = None
    return _BOLLETTINI[chiave]


def limite_quota(v):
    """Il formato EAWS dà una quota in metri oppure "treeline" (limite del bosco)."""
    return "il limite del bosco" if str(v).strip().lower() == "treeline" else f"{v} m"


def file_regione(zona):
    """File EAWS che contiene la zona: IT-23-AO-04 sta in IT-23; Livigno (IT-25-SO-LI) ha un bollettino e un file suoi."""
    return zona[:5] if re.search(r"-\d+$", zona) else zona


def ora_bollettino(s):
    """Orario EAWS; senza fuso (bollettino di Livigno) è ora italiana."""
    t = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return t.astimezone(TZ) if t.tzinfo else t.replace(tzinfo=TZ)


def descrivi(bul):
    ratings = bul.get("dangerRatings", [])
    gmax = max((GRADI.get(r.get("mainValue"), 0) for r in ratings), default=0)
    parti = []
    for r in ratings:
        n = GRADI.get(r.get("mainValue"))
        if not n:
            continue
        el = r.get("elevation") or {}
        giu, su = el.get("lowerBound"), el.get("upperBound")
        if giu and su:
            # Livigno divide in tre fasce: la fascia "dal limite del bosco al limite del bosco" è quella a cavallo del limite
            q = "intorno al limite del bosco" if giu == su else f"sopra {limite_quota(giu)} e sotto {limite_quota(su)}"
        elif el.get("lowerBound"):
            q = f"sopra {limite_quota(el['lowerBound'])}"
        elif el.get("upperBound"):
            q = f"sotto {limite_quota(el['upperBound'])}"
        else:
            q = "a tutte le quote"
        per = {"earlier": " (mattina)", "later": " (pomeriggio)"}.get(r.get("validTimePeriod"), "")
        parti.append(f"{n} {NOMI_GRADO[n]} {q}{per}")
    return gmax, "; ".join(parti) or "n.d."


def valanghe(c):
    zone = c["valanghe"]["zone"]
    regioni = sorted({file_regione(z) for z in zone})  # es. IT-21, IT-23
    oggi = NOW.date()
    out = []
    for g in (oggi, oggi + timedelta(days=1), oggi + timedelta(days=2)):
        bul_tutti = []
        for regione in regioni:
            b = bollettino(g, regione)
            if b:
                bul_tutti += b.get("bulletins", [])
        if not bul_tutti:
            continue
        trovati = []  # un bollettino per zona; zone diverse possono avere bollettini diversi
        for zid, znome in zone.items():
            for bul in bul_tutti:
                if zid in {r.get("regionID") for r in bul.get("regions", [])}:
                    if not any(x[0] is bul for x in trovati):
                        trovati.append((bul, [znome]))
                    else:
                        next(x for x in trovati if x[0] is bul)[1].append(znome)
                    break
        if not trovati:
            continue
        parti, gmax, pubs, senza_ora, fini = [], 0, [], [], []
        for bul, nomi in trovati:
            m, det = descrivi(bul)
            gmax = max(gmax, m)
            parti.append((f"{' e '.join(nomi)}: " if len(trovati) > 1 else "") + det)
            if bul.get("publicationTime"):
                pubs.append(ora_bollettino(bul["publicationTime"]))
            else:
                senza_ora += nomi
            fine = (bul.get("validTime") or {}).get("endTime")
            if fine:
                fini.append(ora_bollettino(fine))
        out.append({
            "giorno": f"{GIORNI[g.weekday()]} {g.day}",
            "data": g.isoformat(),
            "max": gmax,
            "dettaglio": " · ".join(parti),
            "pubblicato": (fmt_ora(max(pubs)) if pubs else "a un'ora non indicata")
                          + (f" ({' e '.join(senza_ora)}: ora non indicata)" if pubs and senza_ora else ""),
            "validoFino": fmt_ora(min(fini)) if fini else None,
            "zoneNelBollettino": [n for _, nomi in trovati for n in nomi],
            "url": f"https://static.avalanche.report/eaws_bulletins/{g.isoformat()}/{g.isoformat()}-{regioni[0]}.json",
        })
    if not out:
        raise RuntimeError("nessun bollettino valanghe trovato")
    return out


# ---------- Impianti ----------
def testo(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def stati_piste(righe):
    """Divide le piste (nome, numero, stato) in chiuse, riservate e senza stato; le altre sono aperte.
    Se due piste hanno lo stesso nome (Cervinia 16 e 16BI) il numero va nel nome, per distinguerle."""
    nomi = [n for n, _, _ in righe]
    chiuse, riservate, nd = [], [], []
    for nome, num, stato in righe:
        if nomi.count(nome) > 1:
            nome = f"{nome} ({num})"
        st = stato.lower()
        if "riservat" in st:
            riservate.append(nome)
        elif st.startswith(("chius", "fuori servizio")):
            chiuse.append(nome)
        elif not st.startswith("apert"):
            nd.append(nome)
    return chiuse, riservate, nd


def skilife_area(slug, cerca=None):
    page = get(f"https://www.skilife.ski/{slug}/piste-e-impianti/")
    t = testo(page)

    def coppia(label):
        m = re.search(label + r"\s+(\d+)\s*/\s*(\d+)", t)
        if not m:
            raise RuntimeError("non trovato: " + label)
        return int(m.group(1)), int(m.group(2))

    ia, it = coppia("Impianti aperti")
    pa, pt = coppia("Piste aperte")
    m = re.search(r"Impianti fuori servizio\s+(\d+)\s+Ultimo aggiornamento:\s*(\d\d-\d\d-\d{4} \d\d:\d\d)", t)
    agg = datetime.strptime(m.group(2), "%d-%m-%Y %H:%M").replace(tzinfo=TZ) if m else None

    # Tabella impianti
    lift = page.split('id="cdh-lift"', 1)
    aperti, chiusi = [], []
    if len(lift) == 2:
        for blocco in re.findall(r'<tr class="accordion-header">(.*?)</tr>', lift[1], re.S):
            celle = re.findall(r"<td[^>]*>(.*?)</td>", blocco, re.S)
            if len(celle) < 2:
                continue
            nome = re.sub(r"^\d+\s*-\s*", "", testo(celle[0]))
            stato = testo(celle[1]).lower()
            (aperti if stato.startswith("aperto") else chiusi).append(nome)

    # Tabella piste (versione desktop, prima del blocco impianti)
    righe = []
    slope = page.split('id="cdh-slope"', 1)
    if len(slope) == 2:
        desk = slope[1].split("cdh-table-mobile", 1)[0]
        for riga in re.findall(r"<tr>(.*?)</tr>", desk, re.S):
            celle = re.findall(r"<td[^>]*>(.*?)</td>", riga, re.S)
            if len(celle) >= 3:
                righe.append((testo(celle[0]), testo(celle[1]), testo(celle[2])))
    piste_chiuse, piste_riservate, piste_nd = stati_piste(righe)

    if len(aperti) + len(chiusi) != it:
        print(f"avviso: elenco impianti {len(aperti)}+{len(chiusi)} diverso dal totale {it}", file=sys.stderr)

    neve = re.search(r"Bollettino Neve e Temperature\s+(\d+)\s*cm", t)
    tele = next((n for n in aperti + chiusi if cerca in n.lower()), None) if cerca else None
    return {
        "aperti": ia, "totale": it,
        "piste": {"aperte": pa, "totale": pt},
        "listaAperti": aperti, "listaChiusi": chiusi,
        "pisteChiuse": piste_chiuse, "pisteRiservate": piste_riservate, "pisteNd": piste_nd,
        "neveSuoloCm": int(neve.group(1)) if neve else None,
        "telecabinaAperta": (tele in aperti) if tele else None,
        "agg": agg,
    }


def impianti_skilife(c):
    aree = c["skilife"] if isinstance(c["skilife"], list) else [{"slug": c["skilife"], "nome": None}]
    cerca = (c.get("telecabina") or {}).get("cerca")
    parti = [(a, skilife_area(a["slug"], cerca)) for a in aree]
    multi = len(parti) > 1

    def pref(a, lista):
        # prefisso: false = area principale, i nomi restano come su Skilife
        return [f"{a['nome']}: {x}" for x in lista] if multi and a.get("prefisso", True) else lista

    date = [d["agg"] for _, d in parti if d["agg"]]
    neve = [(a["nome"], d["neveSuoloCm"]) for a, d in parti if d["neveSuoloCm"] is not None]
    out = {
        "fonte": "Skilife",
        "aperti": sum(d["aperti"] for _, d in parti), "totale": sum(d["totale"] for _, d in parti),
        "piste": {"aperte": sum(d["piste"]["aperte"] for _, d in parti),
                  "totale": sum(d["piste"]["totale"] for _, d in parti)},
        "listaAperti": [x for a, d in parti for x in pref(a, d["listaAperti"])],
        "listaChiusi": [x for a, d in parti for x in pref(a, d["listaChiusi"])],
        "pisteChiuse": [x for a, d in parti for x in pref(a, d["pisteChiuse"])],
        "pisteRiservate": [x for a, d in parti for x in pref(a, d["pisteRiservate"])],
        "pisteNd": [x for a, d in parti for x in pref(a, d["pisteNd"])],
        "neveSuoloCm": next((d["neveSuoloCm"] for a, d in parti if a.get("prefisso") is False and d["neveSuoloCm"] is not None),
                            min(v for _, v in neve) if neve else None),
        "telecabinaAperta": parti[0][1]["telecabinaAperta"],
        "aggiornatoFonte": fmt_ora(min(date)) if date else None,
        "aggiornatoFonteIso": min(date).isoformat(timespec="minutes") if date else None,
        "ultimaOraFonteIso": max(date).isoformat(timespec="minutes") if date else None,
        "letto": fmt_ora(NOW), "lettoIso": NOW.isoformat(timespec="minutes"),
        "vecchio": bool(date and NOW - min(date) > timedelta(hours=20)),
    }
    if multi:
        out["perArea"] = [{"nome": a["nome"], "aperti": d["aperti"], "totale": d["totale"],
                           "piste": d["piste"], "neveSuoloCm": d["neveSuoloCm"]} for a, d in parti]
        if neve:
            out["neveSuoloTesto"] = ", ".join(f"{n} {v} cm" for n, v in neve)
    return out


def impianti_bormio(c):
    """Pagina ufficiale bormioski.eu: tabella impianti e piste (solo il settore Bormio, non S. Colombano)."""
    url = "https://www.bormioski.eu/info-impianti-e-piste/"
    t = testo(re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", get(url)))
    i = t.find("Bormio Cima Piazzi-San Colombano StatoTipo")
    if i < 0:
        i = t.find("StatoTipo")
    blocco = t[i:]
    seconda = blocco.find("StatoTipo", blocco.find("StatoTipo") + 9)
    lift = blocco[:seconda] if seconda > 0 else blocco
    tipi = r"(Cabinovia|Funivia|Seggiovia \d posti|Tappeto|Sciovia|Telecabina|Skilift)"
    aperti, chiusi = [], []
    for m in re.finditer(r"(Aperto|Chiuso) (\d+) (.+?) " + tipi, lift):
        (aperti if m.group(1) == "Aperto" else chiusi).append(f"{m.group(3).strip(' -')} ({m.group(4).lower()})")
    piste_ap, piste_ch, piste_nd = [], [], []
    for m in re.finditer(r"([A-Z]\d?) (.+?) (Blu|Rossa|Nera) (\S+) (Bormio|S\. Colombano) ", t):
        if m.group(5) != "Bormio":
            continue
        nome = f"{m.group(1)} {m.group(2)}"
        # altri valori (es. "N/D"): la fonte non dà lo stato, non vanno letti come chiusura
        {"Aperto": piste_ap, "Chiuso": piste_ch}.get(m.group(4), piste_nd).append(nome)
    if len(aperti) + len(chiusi) < 5 or len(piste_ap) + len(piste_ch) + len(piste_nd) < 10:
        raise RuntimeError("struttura della pagina bormioski.eu cambiata")
    return {
        "fonte": "bormioski.eu", "aperti": len(aperti), "totale": len(aperti) + len(chiusi),
        "piste": {"aperte": len(piste_ap), "totale": len(piste_ap) + len(piste_ch) + len(piste_nd)},
        "listaAperti": aperti, "listaChiusi": chiusi, "pisteChiuse": piste_ch, "pisteRiservate": [], "pisteNd": piste_nd,
        "neveSuoloCm": None, "telecabinaAperta": None,
        "aggiornatoFonte": None, "aggiornatoFonteIso": None, "letto": fmt_ora(NOW), "lettoIso": NOW.isoformat(timespec="minutes"), "vecchio": False,
    }


def impianti_san_domenico(c):
    """Pagina ufficiale san-domenico.com, Situazione impianti."""
    url = "https://www.san-domenico.com/inverno/info-live/situazione-impianti/"
    t = testo(re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", get(url)))
    a = t.find("Stato impianti")
    b = t.find("Stato piste", a)
    e = t.find("Mappa invernale", b)
    if a < 0 or b < 0:
        raise RuntimeError("struttura della pagina san-domenico.com cambiata")
    aperti, chiusi, piste_ap, piste_ch = [], [], [], []
    for m in re.finditer(r"(?:Artboard(?: Copy)?(?: \d+)?\s+)?(?:[A-Z]{2,4}\d\s+)?(.+?) (Aperto|Chiuso) \d+ m", t[a + 14:b]):
        nome = re.sub(r"^.*?Dislivello\W*", "", m.group(1)).strip()
        nome = re.sub(r"^Artboard( Copy)?( \d+)?\s*", "", nome)
        nome = re.sub(r"^[A-Z]{2,4}\d\s+", "", nome)
        (aperti if m.group(2) == "Aperto" else chiusi).append(nome)
    for m in re.finditer(r"(.+?) (Aperto|Chiuso) \d+ m", t[b + 11:e if e > 0 else None]):
        nome = re.sub(r"^.*?Dislivello\W*", "", m.group(1)).strip()
        (piste_ap if m.group(2) == "Aperto" else piste_ch).append(nome)
    if len(aperti) + len(chiusi) < 3 or len(piste_ap) + len(piste_ch) < 5:
        raise RuntimeError("struttura della pagina san-domenico.com cambiata")
    return {
        "fonte": "san-domenico.com", "aperti": len(aperti), "totale": len(aperti) + len(chiusi),
        "piste": {"aperte": len(piste_ap), "totale": len(piste_ap) + len(piste_ch)},
        "listaAperti": aperti, "listaChiusi": chiusi, "pisteChiuse": piste_ch, "pisteRiservate": [], "pisteNd": [],
        "neveSuoloCm": None, "telecabinaAperta": None,
        "aggiornatoFonte": None, "aggiornatoFonteIso": None, "letto": fmt_ora(NOW), "lettoIso": NOW.isoformat(timespec="minutes"), "vecchio": False,
    }


URL_LIVIGNO = "https://www.skipasslivigno.com/it/impianti-e-piste/"
# Riquadro "Livigno live" che il sito carica in ogni pagina (lettura consentita da robots.txt)
URL_LIVIGNO_LIVE = "https://www.skipasslivigno.com/wp/wp-admin/admin-ajax.php?action=getSkipassWidgetData&lang=it"


def leggi_livigno(pagina, live):
    """Impianti dalla pagina ufficiale; dal riquadro live la percentuale di piste aperte e la neve (valle / quota)."""
    aperti, chiusi = [], []
    for nome, blocco in re.findall(r'modal-second-type__title[^>]*>(.*?)</h3>(.*?)(?=modal-second-type__title|\Z)', pagina, re.S):
        num = re.search(r"Impianto <strong>n[^<]*?(\d+ ?[a-z]?)</strong>", blocco)
        stato = re.search(r"Stato attuale:\s*</span>\s*<span>\s*(\w+)", blocco)
        if not num or not stato:
            continue  # gli altri riquadri della pagina (parcheggi, biglietterie, rifugi)
        if stato.group(1) not in ("Aperto", "Chiuso"):
            raise RuntimeError(f"skipasslivigno.com: stato sconosciuto {stato.group(1)!r}")
        (aperti if stato.group(1) == "Aperto" else chiusi).append(f"{num.group(1).replace(' ', '')} {testo(nome)}")
    if len(set(aperti + chiusi)) != len(aperti) + len(chiusi) or len(aperti) + len(chiusi) < 20:
        raise RuntimeError("struttura della pagina skipasslivigno.com cambiata")
    piste = {testo(r) for r in re.findall(r'<td class="uppercase">.*?</td>\s*<td>(.*?)</td>\s*<td class="custom-bullet', pagina, re.S)}
    perc = re.search(r"(\d+)\s*%\s*aperte", live)
    neve = re.search(r"(\d+) cm / (\d+) cm", live)

    def ordine(n):
        return int(re.match(r"\d+", n).group()), n
    return {
        "aperti": len(aperti), "totale": len(aperti) + len(chiusi),
        # Solo una percentuale: lo stato delle singole piste non c'è, quindi "aperte" resta vuoto
        "piste": {"aperte": None, "totale": len(piste) or None,
                  "percento": int(perc.group(1)) if perc and int(perc.group(1)) <= 100 else None},
        "listaAperti": sorted(aperti, key=ordine), "listaChiusi": sorted(chiusi, key=ordine),
        "neveSuoloTesto": f"{neve.group(1)} cm in valle, {neve.group(2)} cm in quota" if neve else None,
    }


def impianti_livigno(c):
    """Sito ufficiale dello skipass di Livigno: nessuna ora del dato."""
    pagina = get(URL_LIVIGNO)
    try:
        live = testo(json.loads(get(URL_LIVIGNO_LIVE, tentativi=1))["livignoLive"])
    except Exception as e:  # senza il riquadro live restano gli impianti
        print(f"livigno, riquadro live: {e}", file=sys.stderr)
        live = ""
    return {
        "fonte": "skipasslivigno.com", **leggi_livigno(pagina, live),
        "pisteChiuse": [], "pisteRiservate": [], "pisteNd": [],
        "neveSuoloCm": None, "telecabinaAperta": None,
        "aggiornatoFonte": None, "aggiornatoFonteIso": None, "letto": fmt_ora(NOW), "lettoIso": NOW.isoformat(timespec="minutes"), "vecchio": False,
    }


FONTI_IMPIANTI = {"bormio": impianti_bormio, "san-domenico": impianti_san_domenico, "livigno": impianti_livigno}


def impianti(c):
    if c.get("skilife"):
        return impianti_skilife(c)
    return FONTI_IMPIANTI[c["impiantiUfficiali"]](c)


# ---------- Chiusura serale ----------
ORA_SERA = 16  # da quest'ora un calo degli impianti aperti è la chiusura di fine giornata
CAMPI_GIORNATA = ("aperti", "totale", "piste", "listaAperti", "listaChiusi", "pisteChiuse", "pisteRiservate", "pisteNd",
                  "telecabinaAperta", "perArea", "aggiornatoFonte", "aggiornatoFonteIso", "letto", "lettoIso")


def istante_dato(imp):
    iso = imp.get("ultimaOraFonteIso") or imp.get("aggiornatoFonteIso") or imp.get("lettoIso")
    return datetime.fromisoformat(iso).astimezone(TZ) if iso else None


def fotografia(imp):
    """Stato di giornata (dato prima delle 16 con almeno un impianto aperto), altrimenti None."""
    t = istante_dato(imp)
    if not t or t.hour >= ORA_SERA or not imp.get("aperti"):
        return None
    return {"data": t.date().isoformat(), **{k: imp[k] for k in CAMPI_GIORNATA if k in imp}}


def con_giornata(nuovo, vecchio):
    """Alcune fonti (Cervinia su Skilife) la sera segnano tutto chiuso: letto così sembrerebbe chiuso tutto il giorno.
    In quel caso i numeri restano quelli dell'ultima lettura di giornata e "serale" dice la chiusura della fonte."""
    vecchio = vecchio or {}
    foto = fotografia(nuovo)
    if foto:
        return {**nuovo, "giornata": foto, "serale": None}
    t = istante_dato(nuovo)
    foto = vecchio.get("giornata") or (fotografia(vecchio) if vecchio.get("lettoIso") else None)
    if not t or not foto or foto["data"] != t.date().isoformat():
        return {**nuovo, "giornata": None, "serale": None}
    if nuovo["aperti"] >= foto["aperti"]:
        return {**nuovo, "giornata": foto, "serale": None}
    serale = {"aperti": nuovo["aperti"], "ora": fmt_ora(t), "oraIso": t.isoformat(timespec="minutes"),
              "letto": nuovo["letto"], "lettoIso": nuovo["lettoIso"],
              "listaAperti": nuovo["listaAperti"], "pisteChiuse": nuovo["pisteChiuse"]}
    return {**nuovo, **{k: v for k, v in foto.items() if k != "data"}, "giornata": foto, "serale": serale}


def ha_impianti(c):
    return bool(c.get("skilife") or c.get("impiantiUfficiali"))


# ---------- Sintesi: solo dati, nessuna soglia ----------
def descr_ora_impianti(imp):
    """Testo sull'ora del dato impianti: separa l'ora del dato (se la fonte la dà) dall'ora di lettura."""
    if imp.get("aggiornatoFonte"):
        letto = f", letto {imp['letto']}" if imp.get("letto") else ""
        return f"ora indicata dalla fonte: {imp['aggiornatoFonte']}{letto}"
    return f"letto il {imp.get('letto', 'n.d.')}, ora del dato non indicata dalla fonte"


def descr_piste(p):
    if p["aperte"] is not None:
        return f"piste {p['aperte']} su {p['totale']}"
    return f"piste aperte {p['percento']}%" if p.get("percento") is not None else "stato delle piste non indicato"


def sintesi(c, imp, val, giorni=None):
    """Solo impianti e valanghe: la neve prevista la scrive la pagina secondo la fonte selezionata."""
    frasi = []
    if imp:
        serale = imp.get("serale")
        piste = descr_piste(imp["piste"])
        frasi.append(f"Impianti aperti {'in giornata ' if serale else ''}{imp['aperti']} su {imp['totale']}, {piste} ({imp.get('fonte', 'Skilife')}, {descr_ora_impianti(imp)}).")
        if serale:
            frasi.append(f"Chiusura serale segnata dalla fonte: {serale['ora']}.")
        if imp.get("telecabinaAperta") is not None:
            frasi.append(c["telecabina"]["nome"] + (" aperta." if imp["telecabinaAperta"] else " chiusa."))
    elif not ha_impianti(c):
        frasi.append("Stato impianti non disponibile in automatico.")
    if val:
        frasi.append("Pericolo valanghe, grado massimo tra le zone vicine: "
                     + "; ".join(f"{v['giorno'].lower()} {v['max']} {NOMI_GRADO.get(v['max'], '')}".rstrip() for v in val) + ".")
    return " ".join(frasi)


def percorso(c, nome):
    return f"{c['cartella']}/{nome}"


_CF = {}


def cfvda_una_volta(c):
    if "dato" not in _CF:
        try:
            _CF["dato"] = cfvda()
        except Exception as e:
            _CF["dato"] = e
    if isinstance(_CF["dato"], Exception):
        raise _CF["dato"]
    return _CF["dato"]


def intestazione(completo):
    """Ore della pagina: ultimo aggiornamento (anche dei soli impianti), ultimo completo e prossimo previsto."""
    prox = prossimo_run()
    return {
        "aggiornato": fmt_ora(NOW),
        "aggiornatoIso": NOW.isoformat(timespec="seconds"),
        "aggiornatoCompleto": completo,
        "prossimo": fmt_ora(prox) if prox else "n.d.",
    }


def leggi_impianti(c, old):
    """Stato impianti; se la fonte non risponde resta il dato precedente, segnalato."""
    try:
        return {"impianti": con_giornata(impianti(c), old.get("impianti")), "impiantiOra": fmt_ora(NOW), "impiantiErrore": None}, True
    except Exception as e:
        print(f"errore {c['id']} impianti: {e}", file=sys.stderr)
        ora = old.get("impiantiOra")
        return {"impianti": old.get("impianti"), "impiantiOra": ora,
                "impiantiErrore": senza_fonte(ora, old.get("impianti"))}, False


def senza_fonte(ora, dato):
    """Messaggio quando una fonte non risponde: dice "dato precedente" solo se un dato precedente c'è."""
    if not dato:
        return "Fonte non raggiungibile: nessun dato ancora disponibile"
    return "Fonte non raggiungibile: mostro il dato precedente" + (f" ({ora})" if ora else "")


def leggi_dati(c):
    try:
        with open(percorso(c, "data.json"), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def scrivi_dati(c, data):
    with open(percorso(c, "data.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)


def aggiorna_solo_impianti(c):
    """Cambia solo gli impianti e le ore della pagina; tutto il resto di data.json resta com'era."""
    data = leggi_dati(c)
    if not data:
        raise RuntimeError(f"{c['id']}: data.json mancante o illeggibile, serve un aggiornamento completo")
    nuovi, ok = leggi_impianti(c, data)
    data.update(nuovi)
    data.update(intestazione(data.get("aggiornatoCompleto") or data.get("meteoOra")))
    data["sintesi"] = sintesi(c, data["impianti"], data.get("valanghe"))
    scrivi_dati(c, data)
    print(f"{c['id']}: solo impianti, {'ok' if ok else 'fonte non raggiungibile'}")
    return data


def aggiorna(c):
    old = leggi_dati(c)
    fonti = [
        ("meteo", lambda: meteo(c)),
        ("meteoEcmwf", lambda: meteo(c, "ecmwf_ifs")),
        ("meteoCh2", lambda: meteo(c, "meteoswiss_icon_ch2")),
        ("meteoYr", lambda: meteo_yr(c)),
        ("valanghe", lambda: valanghe(c)),
    ]
    if c.get("cfvda"):
        fonti.append(("cfvda", lambda: cfvda_una_volta(c)))
    errori = []
    r = {}
    for nome, fn in fonti:
        try:
            r[nome] = fn()
            r[nome + "Ora"] = fmt_ora(NOW)
            r[nome + "Errore"] = None
        except Exception as e:
            print(f"errore {c['id']} {nome}: {e}", file=sys.stderr)
            errori.append(nome)
            r[nome] = old.get(nome)
            r[nome + "Ora"] = old.get(nome + "Ora")
            r[nome + "Errore"] = senza_fonte(old.get(nome + "Ora"), old.get(nome))
    n_fonti = len(fonti)
    r["impianti"] = None
    if ha_impianti(c):
        nuovi, ok = leggi_impianti(c, old)
        r.update(nuovi)
        n_fonti += 1
        if not ok:
            errori.append("impianti")
    data = {
        **intestazione(fmt_ora(NOW)),
        "impianto": {k: c.get(k) for k in ("id", "nome", "sottotitolo", "zona", "quota", "notaImpianti", "puntoMeteo")},
        "sintesi": sintesi(c, r["impianti"], r["valanghe"]),
        **r,
        "zoneValanghe": list(c["valanghe"]["zone"].values()),
        "zoneValangheNota": c["valanghe"].get("notaZone"),
    }
    scrivi_dati(c, data)
    print(f"{c['id']}: errori {errori or 'nessuno'}")
    return data, len(errori) == n_fonti


def somma_neve(giorni, n):
    """Somma della neve (Open-Meteo) sulle prime n finestre 6-6 da adesso, con l'etichetta della finestra."""
    g = giorni[:n]
    if not g:
        return None, None
    fine = datetime.fromisoformat(g[-1]["data"]) + timedelta(days=1)
    return round(sum(x.get("neveCm") or 0 for x in g), 1), f"da adesso a {GIORNI[fine.weekday()].lower()} {fine.day} ore 6"


def scheda_home(c, d):
    imp = d.get("impianti") or None
    oggi = NOW.date().isoformat()
    # Prima delle 6 la notte in corso sta nella riga del giorno prima
    da = oggi if NOW.hour >= 6 else (NOW.date() - timedelta(days=1)).isoformat()
    giorni = [g for g in (d.get("meteo") or []) if g.get("data", "") >= da]
    val = next((v for v in (d.get("valanghe") or []) if v.get("data") == oggi), None)
    notte = 1 if giorni and giorni[0]["data"] < oggi else 0
    n3, f3 = somma_neve(giorni, 3 + notte)
    n7, f7 = somma_neve(giorni, 7 + notte)
    return {
        "id": c["id"], "nome": c["nome"], "sottotitolo": c.get("sottotitolo"), "zona": c["zona"],
        "quota": c["quota"], "url": c["cartella"] + "/", "puntoMeteo": c.get("puntoMeteo"),
        "impAperti": imp["aperti"] if imp else None, "impTotale": imp["totale"] if imp else None,
        "pisteAperte": imp["piste"]["aperte"] if imp else None, "pisteTotale": imp["piste"]["totale"] if imp else None,
        **({"pistePercento": imp["piste"]["percento"]} if imp and imp["piste"].get("percento") is not None else {}),
        "suolo": imp.get("neveSuoloCm") if imp else None,
        "suoloTesto": imp.get("neveSuoloTesto") if imp else None,
        "impiantiOraDato": imp.get("aggiornatoFonte") if imp else None,
        "impiantiLetto": imp.get("letto") if imp else None,
        "impiantiOraDatoIso": imp.get("aggiornatoFonteIso") if imp else None,
        "impiantiLettoIso": imp.get("lettoIso") if imp else None,
        "impiantiSerale": (imp.get("serale") or {}).get("oraIso") if imp else None,
        "fonteImpianti": imp.get("fonte", "Skilife") if imp else None,
        "impiantiErrore": d.get("impiantiErrore"),
        "neve3gg": n3, "neve3ggFinestra": f3,
        "neve7gg": n7, "neve7ggFinestra": f7,
        "valanghe": val["max"] if val else None,
        "valangheNome": NOMI_GRADO.get(val["max"]) if val else None,
        "valangheValidoFino": val.get("validoFino") if val else None,
        "valangheZone": d.get("zoneValanghe"),
    }


def main(solo_impianti=False):
    schede, giu = [], []
    for c in IMPIANTI:
        if solo_impianti:
            # Una fonte giù al mattino non fa fallire il run: lo segnala la pagina, e si riprova dopo 15 minuti
            d, tutto_giu = aggiorna_solo_impianti(c), False
        else:
            d, tutto_giu = aggiorna(c)
        completo = d["aggiornatoCompleto"]
        schede.append(scheda_home(c, d))
        giu.append(tutto_giu)
    with open("riepilogo.json", "w", encoding="utf-8") as f:
        json.dump({"aggiornato": fmt_ora(NOW), "aggiornatoCompleto": completo, "impianti": schede}, f, ensure_ascii=False, indent=1)
    # Fallisce solo se tutte le fonti di tutti i comprensori sono giù, così GitHub avvisa via email
    if all(giu):
        sys.exit(1)


if __name__ == "__main__":
    main(solo_impianti="--solo-impianti" in sys.argv[1:])
