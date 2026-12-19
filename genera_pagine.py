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

PIANTINA3D = """<h2>Piantina delle piste</h2>
<style>
.p3dbox{border:1px solid var(--vi);border-radius:12px;padding:14px;margin:10px 0 16px;background:linear-gradient(180deg,#120b20,#000)}
.p3dbox .p3dbtn{font:inherit;font-weight:700;font-size:17px;color:#000;background:var(--vi);border:0;border-radius:999px;padding:10px 18px;cursor:pointer}
.p3dbox .p3dbtn:disabled{opacity:.6}
dialog.p3d{padding:0;border:0;margin:0;max-width:100vw;max-height:100dvh;width:100vw;height:100dvh;background:#000;color:var(--ink)}
dialog.p3d::backdrop{background:#000}
.p3d-area{position:relative;width:100%;height:100%;overflow:hidden}
.p3d-canvas{display:block;width:100%;height:100%;touch-action:none}
.p3d-top{position:absolute;top:max(8px,env(safe-area-inset-top));right:8px;z-index:5}
.p3d-top button,.p3d-btn{font:inherit;font-size:14px;font-weight:600;color:var(--ink);background:rgba(20,10,40,.85);border:1px solid var(--vi);border-radius:999px;padding:6px 12px;cursor:pointer}
.p3d-hud{position:absolute;top:max(8px,env(safe-area-inset-top));left:8px;right:110px;font-size:12.5px;line-height:1.35;background:rgba(0,0,0,.6);border-radius:10px;padding:7px 9px;pointer-events:none}
.p3d-hud .p3d-ora{font-size:15px}.p3d-fonte{color:var(--mute);font-size:11px}
.p3d-bar{position:absolute;left:8px;bottom:calc(46px + env(safe-area-inset-bottom));display:flex;gap:6px}
.p3d-pannello{position:absolute;left:8px;right:8px;bottom:calc(86px + env(safe-area-inset-bottom));max-height:58%;overflow:auto;background:rgba(8,6,14,.94);border:1px solid var(--line);border-radius:12px;padding:6px 12px 10px;font-size:14px}
@media (min-width:700px){.p3d-pannello{right:auto;width:360px;top:120px;bottom:auto;max-height:calc(100% - 210px)}}
.p3d-pannello h4{margin:10px 0 4px;font-size:14px;color:var(--vi)}
.p3d-pannello ul{list-style:none;margin:0;padding:0}
.p3d-pannello button{font:inherit;color:var(--ink);background:none;border:0;padding:4px 0;text-align:left;cursor:pointer;width:100%}
.p3d-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px;background:#666}
.p3d-funziona,.p3d-aperta{background:var(--vi)}.p3d-incerto{background:#e0c050}.p3d-raccordo{background:#ccc}
.p3d-scheda{position:absolute;right:8px;bottom:calc(86px + env(safe-area-inset-bottom));width:min(330px,calc(100% - 16px));background:rgba(8,6,14,.95);border:1px solid var(--vi);border-radius:12px;padding:8px 12px;font-size:14px}
.p3d-scheda h3{margin:0 24px 4px 0;font-size:17px}.p3d-scheda p{margin:2px 0}
.p3d-x{position:absolute;top:4px;right:6px;font:inherit;font-size:20px;color:var(--ink);background:none;border:0;cursor:pointer}
.p3d-leg{position:absolute;left:0;right:0;bottom:0;padding:6px 10px calc(6px + env(safe-area-inset-bottom));font-size:10.5px;color:var(--mute);background:rgba(0,0,0,.7)}
.p3d-carico{position:absolute;inset:0;display:grid;place-items:center;color:var(--mute)}
dialog.p3d [hidden]{display:none!important}
</style>
<div class="p3dbox" id="p3d" data-dir="3d/">
<p><button type="button" class="p3dbtn" id="p3dApri">Apri la piantina 3D</button></p>
<p class="mute" id="p3dMsg">Piste e impianti in 3D con lo stato di oggi, gli orari di apertura e la previsione meteo dell'ora. Dentro c'è l'elenco di piste e impianti aperti e chiusi. Scarica circa 0,8 MB.</p>
<p class="mute" style="font-size:12px">Piste e impianti © <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer">OpenStreetMap contributors</a> (ODbL). Rilievo: AWS Terrain Tiles; Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers. Orari: pila.it. Stato: Skilife. Meteo: previsione Open-Meteo.</p>
</div>
<dialog id="p3dDlg" class="p3d" aria-label="Piantina 3D delle piste">
<div class="p3d-top"><button type="button" id="p3dX">Chiudi (Esc)</button></div>
<div class="p3d-area"><div class="p3d-carico">Caricamento della piantina 3D…</div></div>
</dialog>
<script type="module" src="../comune/piantina3d.js"></script>
"""


def link(nome, url, nota="", id_nota=""):
    attr = f' id="{id_nota}"' if id_nota else ""
    return f'    <li><a href="{e(url)}" rel="noopener noreferrer">{e(nome)}</a><span class="mute"{attr}>{e(nota)}</span></li>\n'


def piantina(c):
    p = c["piantina"]
    alt = f"Piantina delle piste e degli impianti di {c['nome']}"
    out = PIANTINA.replace("Piantina delle piste e degli impianti di Pila, con le piste numerate", e(alt))
    i = out.index("Numeri e colori")
    j = out.index("</p>", i)
    if p.get("mappaUfficiale"):
        fine = f' Per i dettagli vale la <a href="{e(p["mappaUfficiale"])}" rel="noopener noreferrer">{e(p["mappaUfficialeNome"])}</a>.'
    else:
        fine = f' Per i dettagli vale la cartina ufficiale del <a href="{e(c["ufficiale"]["url"])}" rel="noopener noreferrer">comprensorio</a>.'
    return out[:i] + e(p["nota"]) + fine + out[j:]


def piantina3d(c):
    """Pulsante e finestra della piantina 3D (solo se il comprensorio ha i dati in cartella/3d/)."""
    d = c.get("piantina3d")
    if not d or not os.path.exists(c["cartella"] + "/" + d + "scena.json"):
        return ""
    return PIANTINA3D.replace('data-dir="3d/"', f'data-dir="{e(d)}"')


def piantina2d(c):
    out = piantina(c)
    if piantina3d(c):
        out = out.replace("<h2>Piantina delle piste</h2>", '<h3 class="sez">Piantina 2D</h3>', 1)
    return out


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
        if c.get("piantina3d") and os.path.exists(c["cartella"] + "/" + c["piantina3d"] + "scena.json"):
            # elenco spostato dentro la piantina 3D; torna visibile solo se il 3D non funziona
            dettaglio = DETTAGLIO.replace('<details class="piega">', '<details class="piega" id="elencoPiega" hidden>')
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
             '  <div><h3>Neve e valanghe</h3><ul>\n' + val + '  </ul></div>\n</div>')
    nome = c["nome"]
    sotto = f'<p class="sub">{e(c["sottotitolo"])}</p>' if c.get("sottotitolo") else ""
    sost = {
        "{{TITOLO}}": e(f"Sci a {nome}: meteo e impianti"),
        "{{DESCR}}": e(f"Meteo, impianti e valanghe per sciare a {nome} ({c['zona']}), con le fonti e l'ora di ogni dato."),
        "{{BASE}}": base, "{{NOME}}": e(nome), "{{NOME_MAIUSC}}": e(nome.upper()),
        "{{SOTTOTITOLO}}": sotto, "{{HERO}}": hero, "{{TABS}}": "\n".join(tabs),
        "{{VAL_ENTE}}": e(v["ente"]), "{{VAL_LINK}}": e(v["link"]), "{{VAL_IPOTESI}}": " (zone scelte per vicinanza, da confermare)" if v.get("ipotesi") else "",
        "{{PIANTINA}}": piantina3d(c) + piantina2d(c) if c.get("piantina") and os.path.exists(c["cartella"] + "/piantina.svg") else "", "{{DETTAGLIO}}": dettaglio,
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
