"""Test con dati di prova (nessuna rete). Da lanciare dalla cartella del repo:
    python3 -m unittest discover -s tests -v
"""
import json
import os
import random
import sys
import unittest
from datetime import datetime, timedelta

RADICE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(RADICE)
sys.path.insert(0, RADICE)
import aggiorna as A  # noqa: E402

TZ = A.TZ
G0 = "2026-12-19"


def ora(giorno, h):
    return datetime.fromisoformat(giorno).replace(tzinfo=TZ) + timedelta(hours=h)


def hourly_openmeteo(giorno, ore, neve=lambda h: 0.0, pioggia=lambda h: 0.0, zero=lambda h: 1500.0,
                     temp=lambda h: -2.0, prob=lambda h: 50):
    """Fixture nel formato Open-Meteo: ogni valore è dell'ora PRECEDENTE l'orario indicato."""
    d0 = datetime.fromisoformat(giorno)
    out = {k: [] for k in ("time", "snowfall", "rain", "showers", "precipitation_probability", "temperature_2m",
                           "freezing_level_height", "weather_code", "wind_gusts_10m")}
    for h in range(ore + 1):
        out["time"].append((d0 + timedelta(hours=h)).isoformat(timespec="minutes"))
        out["snowfall"].append(neve(h))
        out["rain"].append(pioggia(h))
        out["showers"].append(0.0)
        out["precipitation_probability"].append(prob(h))
        out["temperature_2m"].append(temp(h))
        out["freezing_level_height"].append(zero(h))
        out["weather_code"].append(71 if neve(h) else 3)
        out["wind_gusts_10m"].append(20.0)
    return out


def somma_fasce(g, chiave="neveCm"):
    return round(sum(f[chiave] or 0 for f in g["fasce"]), 1)


class FinestreOpenMeteo(unittest.TestCase):
    def test_finestra_6_6_e_somma_fasce(self):
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, neve=lambda h: 1.0))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        self.assertEqual([f["neveCm"] for f in g["fasce"]], [6.0, 6.0, 12.0])
        self.assertEqual(g["neveCm"], 24.0)
        self.assertEqual(g["neveCm"], somma_fasce(g))
        self.assertFalse(g["oggiDaAdesso"])
        self.assertIn("dalle 6", g["finestra"])

    def test_valore_ora_precedente(self):
        # Neve solo nel dato delle 12:00 = ora 11-12: deve stare in Mattina, non in Pomeriggio.
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, neve=lambda h: 2.0 if h == 12 else 0.0))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        self.assertEqual(g["fasce"][0]["neveCm"], 2.0)
        self.assertEqual(g["fasce"][1]["neveCm"], 0.0)

    def test_notte_va_al_giorno_dopo_fino_alle_6(self):
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, neve=lambda h: 3.0 if h == 30 else 0.0))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        self.assertEqual(g["fasce"][2]["neveCm"], 3.0)  # 5-6 del giorno dopo = notte
        g2 = A.aggrega_giorno("2026-12-20", per, ist, ora(G0, 0))
        self.assertEqual(g2["neveCm"], 0.0)

    def test_somma_coerente_con_dati_casuali(self):
        rnd = random.Random(7)
        valori = [round(rnd.choice([0, 0, 0.07, 0.14, 0.35, 1.26, 2.03]), 2) for _ in range(200)]
        piogge = [round(rnd.choice([0, 0, 0.1, 0.4, 1.3]), 1) for _ in range(200)]
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 180, neve=lambda h: valori[h], pioggia=lambda h: piogge[h]))
        for g in A.giorni_da(per, ist, ora(G0, 0)):
            self.assertEqual(g["neveCm"], somma_fasce(g), g["giorno"])
            self.assertEqual(g["pioggiaMm"], somma_fasce(g, "pioggiaMm"), g["giorno"])

    def test_oggi_da_adesso(self):
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, neve=lambda h: 1.0))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 20) + timedelta(minutes=13), 0)
        self.assertTrue(g["oggiDaAdesso"])
        self.assertEqual([f["stato"] for f in g["fasce"]], ["passata", "passata", "parziale"])
        self.assertIsNone(g["fasce"][0]["neveCm"])  # passata: nessun numero, non 0
        self.assertEqual(g["fasce"][2]["dalle"], 20)
        self.assertEqual(g["neveCm"], 10.0)  # dalle 20 alle 6 = 10 ore
        self.assertIn("dalle 20:00 di oggi", g["finestra"])
        self.assertEqual(g["zeroOre"], "dalle 20 alle 6")

    def test_ore_mancanti_non_diventano_zero(self):
        # Dati solo fino alle 15 (dato delle 15 = ora 14-15): pomeriggio incompleto, notte mancante.
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, neve=lambda h: 1.0 if h <= 15 else None))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        m, p, n = g["fasce"]
        self.assertEqual(m["stato"], "intera")
        self.assertEqual((p["stato"], p["oreConDati"], p["oreAttese"]), ("incompleta", 3, 6))
        self.assertEqual(n["stato"], "mancante")
        self.assertIsNone(n["neveCm"])

    def test_nessun_dato_nessun_giorno(self):
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 10, neve=lambda h: None))
        self.assertIsNone(A.aggrega_giorno("2026-12-25", per, ist, ora(G0, 0)))

    def test_codice_per_fascia(self):
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, neve=lambda h: 1.0 if h == 15 else 0.0))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        self.assertEqual([f["codice"] for f in g["fasce"]], [3, 71, 3])
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 20))
        self.assertIsNone(g["fasce"][0]["codice"])  # fascia passata: niente icona

    def test_tracce(self):
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, neve=lambda h: 0.01 if h == 9 else 0.0))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        self.assertEqual(g["neveCm"], 0.0)
        self.assertTrue(g["neveTracce"])
        self.assertTrue(g["fasce"][0]["neveTracce"])


class ZeroTermico(unittest.TestCase):
    def zero(self, f):
        per, ist = A.periodi_openmeteo(hourly_openmeteo(G0, 54, zero=f))
        return A.aggrega_giorno(G0, per, ist, ora(G0, 0))

    def test_valore_unico(self):
        g = self.zero(lambda h: 1410.0)
        self.assertEqual(g["zero"], "1400 m")
        self.assertEqual(g["zeroOre"], "6-18")

    def test_intervallo(self):
        self.assertEqual(self.zero(lambda h: 1400.0 + 20 * h)["zero"], "1500-1700 m")  # ore 6-17: 1520-1740

    def test_assente(self):
        g = self.zero(lambda h: None)
        self.assertIsNone(g["zero"])
        self.assertIsNone(g["zeroOre"])


class FinestreYr(unittest.TestCase):
    def ts(self, blocchi):
        out = []
        for t, ore, mm, sym, temp in blocchi:
            chiave = "next_1_hours" if ore == 1 else "next_6_hours"
            out.append({"time": t.astimezone(A.ZoneInfo("UTC")).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "data": {"instant": {"details": {"air_temperature": temp}},
                                 chiave: {"summary": {"symbol_code": sym}, "details": {"precipitation_amount": mm}}}})
        return out

    def test_blocco_6_ore_diviso_sulle_fasce(self):
        # Blocco 15-21 con 6 mm di neve: 3 ore nel pomeriggio, 3 nella notte; 0,7 cm per mm.
        per, ist = A.periodi_yr(self.ts([(ora(G0, 9), 6, 0.0, "cloudy", -3), (ora(G0, 15), 6, 6.0, "snow", -3),
                                         (ora(G0, 21), 6, 0.0, "cloudy", -3), (ora(G0, 27), 6, 0.0, "cloudy", -3)]))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        self.assertEqual(g["fasce"][1]["neveCm"], 2.1)
        self.assertEqual(g["fasce"][2]["neveCm"], 2.1)
        self.assertEqual(g["neveCm"], somma_fasce(g))
        self.assertIsNone(g["fasce"][0]["probabilita"])  # Yr non la dà: n.d., non 0

    def test_pioggia_sopra_zero(self):
        per, ist = A.periodi_yr(self.ts([(ora(G0, h), 1, 1.0, "rain", 4) for h in range(6, 31)]))
        g = A.aggrega_giorno(G0, per, ist, ora(G0, 0))
        self.assertEqual(g["neveCm"], 0.0)
        self.assertEqual(g["pioggiaMm"], 24.0)


class TestiImpianti(unittest.TestCase):
    BASE = {"aperti": 7, "totale": 10, "piste": {"aperte": 12, "totale": 20}, "telecabinaAperta": None}

    def test_ora_del_dato_presente(self):
        imp = dict(self.BASE, fonte="Skilife", aggiornatoFonte="venerdì 18/12, ore 8:30", letto="venerdì 18/12, ore 20:26")
        t = A.descr_ora_impianti(imp)
        self.assertEqual(t, "dato del venerdì 18/12, ore 8:30")

    def test_ora_del_dato_assente(self):
        imp = dict(self.BASE, fonte="bormioski.eu", aggiornatoFonte=None, letto="venerdì 18/12, ore 20:26")
        t = A.descr_ora_impianti(imp)
        self.assertIn("letto il venerdì 18/12, ore 20:26", t)
        self.assertIn("ora del dato non indicata dalla fonte", t)
        self.assertNotIn("del letto", t)

    def test_sintesi_cita_la_fonte_vera(self):
        c = {"id": "bormio", "impiantiUfficiali": "bormio"}
        imp = dict(self.BASE, fonte="bormioski.eu", aggiornatoFonte=None, letto="venerdì 18/12, ore 20:26")
        s = A.sintesi(c, imp, [{"giorno": "Sabato 19", "max": 4}])
        self.assertIn("(bormioski.eu, letto il", s)
        self.assertNotIn("Skilife", s)
        self.assertIn("grado massimo tra le zone vicine", s)
        self.assertIn("sabato 19 4 forte", s)

    def test_somma_neve_finestra(self):
        g = [{"data": "2026-12-18", "neveCm": 1.2}, {"data": "2026-12-19", "neveCm": 3.4}, {"data": "2026-12-20", "neveCm": 0.0}]
        n, f = A.somma_neve(g, 3)
        self.assertEqual(n, 4.6)
        self.assertEqual(f, "da adesso a lunedì 21 ore 6")


class Valanghe(unittest.TestCase):
    def test_massimo_tra_zone_e_validita(self):
        def bul(zone, grado, fine):
            return {"regions": [{"regionID": z} for z in zone], "publicationTime": "2026-12-18T16:00:00Z",
                    "validTime": {"startTime": "2026-12-18T16:00:00Z", "endTime": fine},
                    "dangerRatings": [{"mainValue": grado}]}
        dati = {"IT-23": {"bulletins": [bul(["IT-23-AO-04"], "moderate", "2026-12-19T23:00:00Z"),
                                        bul(["IT-23-AO-02"], "high", "2026-12-19T16:00:00Z")]},
                "IT-21": {"bulletins": [bul(["IT-21-VB-01"], "low", "2026-12-19T23:00:00Z")]}}
        orig = A.bollettino
        A.bollettino = lambda g, r: dati.get(r)
        try:
            c = {"valanghe": {"zone": {"IT-23-AO-04": "Uno", "IT-23-AO-02": "Due", "IT-21-VB-01": "Tre"}}}
            v = A.valanghe(c)[0]
        finally:
            A.bollettino = orig
        self.assertEqual(v["max"], 4)
        self.assertEqual(v["validoFino"], "sabato 19/12, ore 17:00")
        self.assertEqual(sorted(v["zoneNelBollettino"]), ["Due", "Tre", "Uno"])


class Configurazione(unittest.TestCase):
    def test_zone_e_link(self):
        for c in A.IMPIANTI:
            self.assertFalse(c["valanghe"].get("ipotesi"), c["id"])
            for z in c["valanghe"]["zone"]:
                self.assertRegex(z, r"^IT-(21|23|25)-[A-Z]{2}-\d{2}$")
            if c["id"] in ("pila", "bormio"):  # versione italiana verificata; monterosaski.eu non verificabile
                self.assertNotIn("/en/", c["ufficiale"]["url"], c["id"])
            self.assertTrue(c.get("puntoMeteo"), c["id"])
            self.assertTrue(c.get("skilife") or c.get("impiantiUfficiali"), c["id"])


class DatiGenerati(unittest.TestCase):
    """Controlla i data.json veri (dopo aggiorna.py): totale del giorno = somma delle fasce."""
    def test_totale_uguale_somma_fasce(self):
        for c in A.IMPIANTI:
            percorso = os.path.join(c["cartella"], "data.json")
            if not os.path.exists(percorso):
                continue
            with open(percorso, encoding="utf-8") as f:
                d = json.load(f)
            for chiave in ("meteo", "meteoEcmwf", "meteoCh2", "meteoYr"):
                for g in d.get(chiave) or []:
                    if "fasce" not in g or "pioggiaMm" not in g:
                        continue  # dato salvato da una versione precedente
                    self.assertEqual(g["neveCm"], somma_fasce(g), f"{c['id']} {chiave} {g['giorno']}")
                    self.assertEqual(g["pioggiaMm"], somma_fasce(g, "pioggiaMm"), f"{c['id']} {chiave} {g['giorno']}")
                    if g.get("zero") and "-" in g["zero"]:
                        a, b = g["zero"].split(" ")[0].split("-")
                        self.assertNotEqual(a, b, "zero termico con minimo e massimo uguali")


if __name__ == "__main__":
    unittest.main()
