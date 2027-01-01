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
.p3dbox .p3dprev{display:block;position:relative;width:100%;max-width:420px;margin:0 auto 10px;padding:0;border:0;border-radius:10px;overflow:hidden;background:#000;cursor:pointer;font:inherit}
.p3dbox .p3dprev img{display:block;width:100%;height:auto;aspect-ratio:16/9}
.p3dbox .p3dprev .p3dbtn{font-size:14px;padding:7px 14px;position:absolute;left:50%;bottom:10px;transform:translateX(-50%);white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,.6)}
.p3dbox .p3dprev:disabled{opacity:.7}
dialog.p3d{padding:0;border:0;margin:0;max-width:100vw;max-height:100dvh;width:100vw;height:100dvh;background:#000;color:var(--ink)}
dialog.p3d::backdrop{background:#000}
dialog.p3d [hidden]{display:none!important}
.p3d-area{position:relative;width:100%;height:100%;overflow:hidden;font-size:14px}
.p3d-canvas{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none}
.p3d-top{position:absolute;top:max(10px,env(safe-area-inset-top));right:10px;z-index:9}
.p3d-top button{font:inherit;font-weight:700;font-size:15px;color:var(--ink);background:rgba(10,6,20,.82);border:1px solid rgba(255,255,255,.25);border-radius:22px;min-height:40px;min-width:40px;padding:0 12px;cursor:pointer}
.p3d-btn{flex:none;font:inherit;font-weight:600;font-size:14px;color:var(--ink);background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.22);border-radius:22px;min-height:40px;padding:0 14px;cursor:pointer}
.p3d-btn[aria-pressed="true"]{background:var(--ink);color:#000;border-color:var(--ink)}
.p3d-testa{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;padding:max(10px,env(safe-area-inset-top)) 126px 28px 12px;background:linear-gradient(rgba(0,0,0,.78),rgba(0,0,0,0));pointer-events:none}
.p3d-testa>*{pointer-events:auto}.p3d-testa>div{pointer-events:none}
.p3d-titolo{display:block;font-family:"Avenir Next Condensed","Roboto Condensed","Arial Narrow",system-ui,sans-serif;font-stretch:condensed;font-size:26px;line-height:1;letter-spacing:.02em}
.p3d-ora{font-size:12px;color:var(--mute);margin-top:3px}.p3d-riga{font-size:13px;font-weight:600}
.p3d-wx{position:absolute;right:74px;top:max(10px,env(safe-area-inset-top));background:rgba(10,6,20,.82)}
.p3d-pop,.p3d-scheda{position:absolute;right:10px;top:calc(62px + env(safe-area-inset-top));width:min(360px,calc(100% - 20px));max-height:calc(100% - 200px);overflow:auto;background:rgba(10,6,20,.94);border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:12px 14px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.p3d-scheda{border-color:var(--vi)}
@media (max-width:759px){.p3d-area.consel .p3d-cass,.p3d-area.consel .p3d-mini,.p3d-area.consel .p3d-aiuto{display:none}.p3d-scheda{top:auto;bottom:calc(10px + env(safe-area-inset-bottom));max-height:46%;z-index:3}.p3d-scheda .p3d-prof{max-height:60px}}
.p3d-pop h3{margin:0 0 6px;font-size:16px}.p3d-pop p{margin:4px 0}
.p3d-mg{display:flex;flex-direction:column;border-top:1px solid var(--line);padding:6px 0;font-size:13px}.p3d-mg span{color:var(--mute)}
.p3d-chk{display:block;margin:8px 0}
.p3d-hd{display:flex;gap:10px;align-items:center;margin-right:30px}.p3d-hd h3{margin:0;font-size:18px;line-height:1.15}
.p3d-st{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}
.p3d-scheda dl{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:6px 0}
.p3d-scheda dl div{background:rgba(255,255,255,.06);border-radius:10px;padding:6px 8px}
.p3d-scheda dt{font-size:11px;color:var(--mute)}.p3d-scheda dd{margin:0;font-weight:700;font-size:15px}
.p3d-cond{min-height:34px;font-size:13px;margin-top:8px}
.p3d-prof{display:block;width:100%;height:auto;margin-top:6px}
.p3d-x{position:absolute;top:6px;right:8px;font:inherit;font-size:22px;color:var(--ink);background:none;border:0;cursor:pointer;min-width:36px;min-height:36px}
.p3d-bd{flex:none;display:inline-grid;place-items:center;min-width:30px;height:30px;padding:0 6px;border-radius:15px;border:2px solid #fff;color:#fff;font-weight:800;font-size:13px}
.p3d-pill{flex:none;font-size:11.5px;font-weight:700;border-radius:999px;padding:3px 9px;background:#333;color:#ccc;white-space:nowrap}
.p3d-pill.on{background:#1f6b3a;color:#d9ffe6}.p3d-pill.oggi{background:#4a3a12;color:#ffe9a8}.p3d-pill.off{background:#5a1c24;color:#ffd6db}
.p3d-mt{display:block;font-size:12px;color:var(--mute)}
.p3d-fonte{font-size:11px;color:var(--mute);margin:6px 0 0}
.p3d-orari{font-size:14px;margin:8px 0 0}.p3d-orari a{color:var(--vi)}
.p3d-aiuto{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(150px + env(safe-area-inset-bottom));background:rgba(10,6,20,.8);border-radius:20px;padding:6px 14px;font-size:12px;width:max-content;max-width:calc(100% - 24px);text-align:center;transition:opacity .8s;pointer-events:none}
.p3d-aiuto.via{opacity:0}
.p3d-cass{position:absolute;left:0;right:0;bottom:0;background:rgba(10,6,20,.92);border-top:1px solid rgba(255,255,255,.14);border-radius:18px 18px 0 0;padding:4px 10px calc(4px + env(safe-area-inset-bottom))}
@media (min-width:760px){.p3d-cass{left:10px;right:auto;width:400px;bottom:10px;border-radius:18px;border:1px solid rgba(255,255,255,.14)}}
.p3d-man{display:block;margin:2px auto 4px;width:44px;height:14px;border:0;background:none;cursor:pointer;position:relative}
.p3d-man::after{content:"";position:absolute;left:4px;right:4px;top:5px;height:4px;border-radius:2px;background:rgba(255,255,255,.35)}
.p3d-barra{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.p3d-seg{display:flex;background:rgba(255,255,255,.08);border-radius:22px;padding:2px}
.p3d-seg button{font:inherit;font-weight:700;color:var(--ink);background:none;border:0;border-radius:20px;min-height:36px;padding:0 14px;cursor:pointer}
.p3d-seg button[aria-selected="true"]{background:var(--vi);color:#000}
.p3d-lista{max-height:0;overflow:auto;transition:max-height .25s}
.p3d-cass.aperto .p3d-lista{max-height:48dvh;margin-top:6px}
.p3d-grp{font-size:12px;font-weight:700;color:var(--vi);margin:10px 0 2px;text-transform:uppercase;letter-spacing:.04em}
.p3d-it{display:flex;gap:10px;align-items:center;width:100%;text-align:left;font:inherit;color:var(--ink);background:none;border:0;border-bottom:1px solid rgba(255,255,255,.07);padding:7px 2px;cursor:pointer}
.p3d-it.spenta{opacity:.55}.p3d-tx{flex:1}.p3d-nm{display:block;font-weight:600}
.p3d-vuoto{color:var(--mute);padding:10px 0}
.p3d-piede{margin-top:4px}.p3d-piede .p3d-btn{padding:0 12px}.p3d-somma{display:block;margin-top:4px;font-size:12px;color:var(--mute)}
.p3d-crediti{display:none;font-size:9.5px;line-height:1.3;color:#8a8a96;margin-top:4px}
.p3d-cass.aperto .p3d-crediti{display:block}
.p3d-mini{position:absolute;right:8px;bottom:calc(112px + env(safe-area-inset-bottom));font-size:9px;color:rgba(255,255,255,.6);pointer-events:none;text-shadow:0 0 3px #000}
.p3d-carico{position:absolute;inset:0;display:grid;place-items:center;color:var(--mute);background:#000}
</style>
<div class="p3dbox" id="p3d" data-dir="3d/">
<button type="button" class="p3dprev" id="p3dApri" aria-label="Apri la piantina 3D"><img src="3d/anteprima.jpg" alt="Anteprima della piantina 3D vista da valle" width="640" height="360" loading="lazy"><span class="p3dbtn">Apri la piantina 3D</span></button>
<p class="mute" id="p3dMsg">Piste e impianti in 3D: si ruota, si inclina e si ingrandisce con le dita; tocca una pista o un impianto per vederla da sola, con nome, quote e pendenza. Stato di oggi, gli orari di apertura e la previsione meteo dell'ora. Dentro c'è l'elenco di piste e impianti aperti e chiusi. Scarica circa {{MB}} MB.</p>
<p class="mute" style="font-size:12px">Piste e impianti © <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer">OpenStreetMap contributors</a> (ODbL). Rilievo: AWS Terrain Tiles; Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers. {{CREDITI3D}}</p>
</div>
<dialog id="p3dDlg" class="p3d" aria-label="Piantina 3D delle piste">
<div class="p3d-top"><button type="button" id="p3dX" aria-label="Chiudi la piantina 3D">✕</button></div>
<div class="p3d-area"><div class="p3d-carico">Caricamento della piantina 3D…</div></div>
</dialog>
<script type="module" src="../comune/piantina3d.js"></script>
"""


def link(nome, url, nota="", id_nota=""):
    attr = f' id="{id_nota}"' if id_nota else ""
    testo = e(nota).replace("CC BY 4.0", '<a href="https://creativecommons.org/licenses/by/4.0/deed.it" rel="noopener noreferrer">CC BY 4.0</a>')
    return f'    <li><a href="{e(url)}" rel="noopener noreferrer">{e(nome)}</a><span class="mute"{attr}>{testo}</span></li>\n'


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


def peso3d(c):
    """MB scaricati aprendo la 3D (file della cartella 3d/ piu' gli script comuni), senza compressione."""
    d = c["cartella"] + "/" + c["piantina3d"]
    f = [d + n for n in ("scena.json", "terreno.json", "alberi.json", "dettagli.json", "orari.json", "satellite.jpg", "zona-sci.jpg")]
    f += ["vendor/three-0.187.0.js", "comune/piantina3d.js", "comune/oggetti3d.js", "comune/dettagli3d.js"]
    return f"{sum(os.path.getsize(n) for n in f if os.path.exists(n)) / 1e6:.1f}".replace(".", ",")


def crediti3d(c):
    """Fonti di foto, orari e stato: prese dalla scena, diverse per ogni comprensorio."""
    with open(c["cartella"] + "/" + c["piantina3d"] + "scena.json", encoding="utf-8") as f:
        sito = json.load(f)["sito"]
    foto = e(sito["foto"]).replace("CC BY 4.0", '<a href="https://creativecommons.org/licenses/by/4.0/deed.it" rel="noopener noreferrer">CC BY 4.0</a>')
    stato = sito["crediti"].split(" · ")[-1]
    nota = "" if "neve aggiunta" in foto else " (ridotte, ritagliate, con neve aggiunta)"
    return f"Foto: {foto}{nota}. {e(stato)}. Meteo: previsione Open-Meteo."


def piantina3d(c):
    """Pulsante e finestra della piantina 3D (solo se il comprensorio ha i dati in cartella/3d/)."""
    d = c.get("piantina3d")
    if not d or not os.path.exists(c["cartella"] + "/" + d + "scena.json"):
        return ""
    testo = PIANTINA3D
    if c["id"] == "livigno":  # la fonte non dà lo stato delle singole piste
        testo = testo.replace("Dentro c'è l'elenco di piste e impianti aperti e chiusi.", "Dentro c'è l'elenco delle piste (senza stato: la fonte non dice quali sono aperte) e degli impianti aperti e chiusi.")
    if c.get("nota3d"):
        testo = testo.replace('Scarica circa {{MB}} MB.</p>', f'Scarica circa {{{{MB}}}} MB.</p>\n<p class="mute">{e(c["nota3d"])}</p>')
    return testo.replace("{{MB}}", peso3d(c)).replace("{{CREDITI3D}}", crediti3d(c)).replace('data-dir="3d/"', f'data-dir="{e(d)}"').replace('src="3d/anteprima.jpg"', f'src="{e(d)}anteprima.jpg"')


def piantina2d(c):
    # con la 3D la piantina 2D non c'è più (dal 19/12): resta solo dove la 3D manca
    if piantina3d(c):
        return ""
    return piantina(c)


def pagina(c):
    base = "../"
    uff = c["ufficiale"]
    v = c["valanghe"]
    if c.get("skilife") or c.get("impiantiUfficiali"):
        hero = HERO_SKILIFE
        if c.get("neveConQuota"):  # la fonte distingue valle e quota
            hero = hero.replace("(dichiarata dal comprensorio, quota non indicata)", "(dichiarata dal comprensorio)")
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
