# Sci: meteo, impianti e valanghe

Pagine con meteo, impianti e valanghe per alcuni comprensori (Pila, Cervinia, San Domenico, Alagna, Bormio), aggiornate in automatico da GitHub Actions senza IA.

- La home con tutti i comprensori è alla radice (`index.html`, `home.js`, `riepilogo.json`). Ogni comprensorio ha la sua cartella: `pila/`, `cervinia/`, `san-domenico/`, `alagna/`, `bormio/` (pagina, `data.json`, `piantina.svg`).
- `comprensori.json`: configurazione dei comprensori (coordinate e quota per le previsioni, pagina Skilife, zone valanghe, link).
- `aggiorna.py`: scarica i dati e scrive `data.json` di ogni comprensorio più `riepilogo.json` per la home. Solo libreria standard di Python.
- `genera_pagine.py`: crea le `index.html` dei comprensori da `modello.html`. Va lanciato a mano solo quando cambiano il modello o la configurazione.
- `comune/app.js`: script comune delle pagine dei comprensori. `home.js`: script della home.
- Piantine: disegnate da dati © OpenStreetMap contributors (ODbL).
- Piantina 3D (per ora solo Pila): `comune/piantina3d.js` + `comune/oggetti3d.js` (forme di cabine, seggiole, stazioni, piloni e alberi) + `comune/dettagli3d.js` (rifugi, edifici, laghi, parcheggi, cannoni, paletti; sciatori, gatti e auto sono decorativi) + `pila/3d/` (`scena.json` e `terreno.json` derivati da OpenStreetMap, ODbL, e da AWS Terrain Tiles: "Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers"; `satellite.jpg` (tutto il terreno) e `zona-sci.jpg` (zona sci, circa 2 m) = "Estratto dall'Ortofoto 2024 di proprietà della Regione autonoma Valle d'Aosta", CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/deed.it), ridotte e ritagliate con `strumenti/ortofoto.py`; il terreno a sud si ferma a z = 3690 m, dietro la cresta lato Cogne; nel 3D è aggiunta la neve; `alberi.json` = alberi dalla maschera del bosco dell'ortofoto unita al bosco OpenStreetMap (strumenti/alberi.py, strumenti/bosco_osm.py); `dettagli.json` = rifugi, laghi, edifici, parcheggi e cannoni da OpenStreetMap (ODbL), nomi e orari dei locali da pila.it, colori dei tetti dall'ortofoto (`strumenti/dettagli.py`); `orari.json` = orari ufficiali pila.it, tabella statica da ricontrollare a inizio stagione). Si attiva con `"piantina3d": "3d/"` in `comprensori.json`. three.js è in `vendor/` (vedi `vendor/LEGGIMI.md`). I dati 3D si rifanno a mano con `strumenti/piantina3d.py`, mai nel workflow.
- `.github/workflows/aggiorna.yml`: esegue `aggiorna.py --solo-impianti` ogni 15 minuti dalle 7:27 alle 9:57 (meteo e valanghe restano quelli dell'ultimo aggiornamento completo) e `aggiorna.py` completo ogni ora dalle 10:12 alle 18:12 e alle 20:27, 0:12 e 6:20. Orari italiani (`timezone: Europe/Rome`), da tenere uguali a `ORARI_IMPIANTI` e `ORARI_COMPLETI` in `aggiorna.py`. GitHub di solito parte 30-60 minuti dopo. Si può avviare anche a mano da Actions, "Run workflow".

Se il dato degli impianti non è di oggi, home e pagine scrivono "Dato di ieri, in attesa di aggiornamento" (per Bormio e San Domenico, che non danno l'ora del dato, "Letto ieri") e sbiadiscono i numeri.

Se una fonte non risponde la pagina mostra il dato precedente e lo segnala. Se tutte le fonti di tutti i comprensori falliscono il run risulta fallito e GitHub manda un'email.

Fonti: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0; scelta automatica, ECMWF IFS, MeteoSwiss ICON-CH2), [MET Norway](https://api.met.no/) (CC BY 4.0), bollettino del Centro Funzionale della Regione Valle d'Aosta, bollettini valanghe AINEVA (via avalanche.report), Skilife.
