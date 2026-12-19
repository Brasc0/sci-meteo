#!/usr/bin/env python3
"""Genera la pagina index.html di ogni comprensorio da modello.html e comprensori.json.
Da lanciare a mano dopo aver cambiato modello.html o impianti.json (non serve al workflow)."""
import html
import json
import os

with open("comprensori.json", encoding="utf-8") as f:
    IMPIANTI = json.load(f)["impianti"]
with open("modello.html", encoding="utf-8") as f:
    MODELLO = f.read()
e = html.escape

HERO_SKILIFE = """<section class="hero">
  <div>
    <div class="mute">Impianti aperti</div>
    <div class="big" id="imp">…</div>
    <div class="bar"><i id="impbar"></i></div>
    <p id="impnota" class="ora">Caricamento…</p>
  </div>
  <div>
    <div class="stat"><div class="mute">Piste aperte</div><b id="piste">…</b><div class="bar"><i id="pistebar"></i></div></div>
    <div class="stat"><div class="mute">Neve al suolo (dichiarata dal comprensorio, quota non indicata)</div><b id="suolo">…</b></div>
    <div class="stat"><div class="mute">Telecabina Aosta-Pila</div><b id="tele">…</b><p class="mute">Orario stagione 8:15-17:30, impianti in quota fino a 16:30-16:45.</p></div>
  </div>
</section>

"""
PIANTINA = """<h2>Piantina delle piste</h2>
<p class="mute">Tocca la piantina per aprirla a schermo intero.</p>
<a href="piantina.svg" class="mappa"><img src="piantina.svg" alt="Piantina delle piste e degli impianti di Pila, con le piste numerate" loading="lazy"></a>
<p class="mute">Disegnata da dati © <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer">OpenStreetMap contributors</a> (ODbL). Numeri e colori dall'elenco piste Skilife. Tracciati approssimativi: per i dettagli vale la <a href="https://pila.it/en/ski-area/ski-map/" rel="noopener noreferrer">mappa ufficiale di Pila</a>.</p>

<dialog id="mappaDlg" class="dlg" aria-label="Piantina delle piste a schermo intero">
<div class="dlgbar"><button type="button" id="mappaZ">Ingrandisci</button><button type="button" id="mappaX">Chiudi (Esc)</button></div>
<div class="dlgimg"><img src="piantina.svg" alt="Piantina delle piste e degli impianti di Pila, con le piste numerate"></div>
</dialog>

"""
DETTAGLIO = """<details class="piega"><summary>Elenco impianti aperti e chiusi</summary>
<p class="err" id="iErr"></p>
<div class="cols">
  <div><div class="mute">Aperti</div><ul id="ap"></ul></div>
  <div><div class="mute">Chiusi</div><ul id="ch"></ul><div class="mute" style="margin-top:10px">Piste chiuse</div><p id="pc"></p></div>
</div>
</details>
"""


def link(nome, url, nota="", id_nota=""):
    attr = f' id="{id_nota}"' if id_nota else ""
    return f'    <li><a href="{e(url)}" rel="noopener noreferrer">{e(nome)}</a><span class="mute"{attr}>{e(nota)}</span></li>\n'


def piantina(c):
    """Piantina senza didascalia sotto: attribuzione OSM e note vanno nella sezione Fonti (fonte_piantina)."""
    alt = f"Piantina delle piste e degli impianti di {c['nome']}"
    out = PIANTINA.replace("Piantina delle piste e degli impianti di Pila, con le piste numerate", e(alt))
    i = out.index('<p class="mute">Disegnata da dati')
    j = out.index("</p>", i) + len("</p>\n")
    return out[:i] + out[j:]


def fonte_piantina(c):
    p = c["piantina"]
    if p.get("mappaUfficiale"):
        uff = link(p["mappaUfficialeNome"][:1].upper() + p["mappaUfficialeNome"][1:], p["mappaUfficiale"], "Per i dettagli vale la cartina ufficiale")
    else:
        uff = ""
    return ('  <div><h3>Piantina</h3><ul>\n'
            + link("OpenStreetMap contributors (ODbL)", "https://www.openstreetmap.org/copyright",
                   "Piantina disegnata da questi dati. " + p["nota"])
            + uff + '  </ul></div>\n')


def pagina(c):
    base = "../"
    uff = c["ufficiale"]
    v = c["valanghe"]
    if c.get("skilife") or c.get("impiantiUfficiali"):
        hero = HERO_SKILIFE
        t = c.get("telecabina")
        tele = (f'    <div class="stat"><div class="mute">{e(t["nome"])}</div><b id="tele">…</b>'
                f'<p class="mute">{e(t["nota"])}</p></div>\n') if t else ""
        hero = hero.replace(TELE_ORIG, tele)
        if c.get("notaImpianti"):
            hero = hero.replace('<p id="impnota" class="ora">Caricamento…</p>',
                                f'<p id="impnota" class="ora">Caricamento…</p><p class="mute">Ambito impianti e piste: {e(c["notaImpianti"])}</p>')
        dettaglio = DETTAGLIO
    else:
        hero = (f'<section class="hero"><div class="noimp"><div class="mute">Impianti e piste</div>'
                f'<p>Per questo comprensorio non c\'è una fonte che si possa leggere in automatico: '
                f'qui trovi solo meteo e valanghe. Lo stato degli impianti è sul '
                f'<a href="{e(uff["url"])}" rel="noopener noreferrer">sito ufficiale</a>.</p></div></section>\n')
        dettaglio = ""
    tabs = ['<div class="tabs" role="tablist" aria-label="Fonte delle previsioni">']
    schede = [("om", "Open-Meteo"), ("ec", "ECMWF"), ("ch", "MeteoSwiss"), ("yr", "Yr")]
    if c.get("cfvda"):
        schede.append(("cf", "Regione VdA"))
    for i, (k, n) in enumerate(schede):
        tabs.append(f'  <button type="button" role="tab" data-src="{k}" aria-selected="{"true" if i == 0 else "false"}">{n}</button>')
    tabs.append(f'  <a href="{e(c["link3b"])}" rel="noopener noreferrer" target="_blank">3B Meteo ↗</a>')
    tabs.append("</div>")
    meteo = link("Open-Meteo", "https://open-meteo.com/", "Scelta automatica dei modelli, ECMWF IFS e MeteoSwiss ICON-CH2. CC BY 4.0", "srcOm")
    meteo += link("MET Norway / Yr", "https://www.yr.no/", "Dati api.met.no, CC BY 4.0", "srcYr")
    if c.get("cfvda"):
        meteo += link("Centro Funzionale VdA, bollettino meteo", "https://cf.regione.vda.it/it/bollettino-meteo", "", "srcCf")
    meteo += link("3B Meteo", c["link3b"], "Da consultare a mano (i termini di 3B Meteo non permettono di copiarne i dati)")
    imp = ""
    if c.get("skilife"):
        aree = c["skilife"] if isinstance(c["skilife"], list) else [{"slug": c["skilife"], "nome": None}]
        for k, a in enumerate(aree):
            nome = "Skilife, piste e impianti" + (f" ({a['nome']})" if a.get("nome") else "")
            imp += link(nome, f"https://www.skilife.ski/{a['slug']}/piste-e-impianti/", "", "srcImp" if k == 0 else "")
        imp += link(uff["nome"], uff["url"], "Da consultare a mano")
    elif c.get("impiantiUfficiali"):
        imp += link(uff["nome"], uff["url"], "Letta in automatico a ogni aggiornamento", "srcImp")
    else:
        imp += link(uff["nome"], uff["url"], "Da consultare a mano")
    val = link(f"Bollettino valanghe, {v['ente']}", v["link"], "", "srcVal")
    fonti = ('<div class="cols src">\n  <div><h3>Meteo</h3><ul>\n' + meteo + '  </ul></div>\n'
             '  <div><h3>Impianti</h3><ul>\n' + imp + '  </ul></div>\n'
             '  <div><h3>Neve e valanghe</h3><ul>\n' + val + '  </ul></div>\n'
             + (fonte_piantina(c) if c.get("piantina") and os.path.exists(c["cartella"] + "/piantina.svg") else "") + '</div>')
    nome = c["nome"]
    sotto = f'<p class="sub">{e(c["sottotitolo"])}</p>' if c.get("sottotitolo") else ""
    sost = {
        "{{TITOLO}}": e(f"Sci a {nome}: meteo e impianti"),
        "{{DESCR}}": e(f"Meteo, impianti e valanghe per sciare a {nome} ({c['zona']}), con le fonti e l'ora di ogni dato."),
        "{{BASE}}": base, "{{NOME}}": e(nome), "{{NOME_MAIUSC}}": e(nome.upper()),
        "{{SOTTOTITOLO}}": sotto, "{{HERO}}": hero, "{{TABS}}": "\n".join(tabs),
        "{{VAL_ENTE}}": e(v["ente"]), "{{VAL_LINK}}": e(v["link"]), "{{VAL_IPOTESI}}": " (zone scelte per vicinanza, da confermare)" if v.get("ipotesi") else "",
        "{{PIANTINA}}": piantina(c) if c.get("piantina") and os.path.exists(c["cartella"] + "/piantina.svg") else "", "{{DETTAGLIO}}": dettaglio,
        "{{FONTI}}": fonti, "{{UFF_NOME}}": e(uff["url"].split("/")[2].replace("www.", "")),
    }
    out = MODELLO
    for k, val_ in sost.items():
        out = out.replace(k, val_)
    assert "{{" not in out, c["id"]
    with open(c["cartella"] + "/index.html", "w", encoding="utf-8") as f:
        f.write(out)


TELE_ORIG = """    <div class="stat"><div class="mute">Telecabina Aosta-Pila</div><b id="tele">…</b><p class="mute">Orario stagione 8:15-17:30, impianti in quota fino a 16:30-16:45.</p></div>
"""

if __name__ == "__main__":
    for c in IMPIANTI:
        pagina(c)
    print("pagine generate:", ", ".join(c["id"] for c in IMPIANTI))
