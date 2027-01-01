// Piantina 3D delle piste: si carica solo quando si preme "Apri la piantina 3D".
// Vale per tutti i comprensori: nomi, vista iniziale, località e crediti sono in 3d/scena.json (sito).
// Dati: 3d/scena.json e 3d/terreno.json (OpenStreetMap + rilievo, precalcolati), 3d/orari.json (siti ufficiali),
// data.json (stato impianti e piste, meteo). Nessuna richiesta verso altri siti.
// Regola: un impianto si muove solo se è aperto per la fonte, se è dentro l'orario e se il dato è di oggi.
'use strict';
const $ = id => document.getElementById(id);
const box = $('p3d');
if (box) avvia();

function avvia() {
  const dir = box.dataset.dir || '3d/';
  const btn = $('p3dApri'), dlg = $('p3dDlg');
  const gl2 = (() => {
    try {
      const c = document.createElement('canvas'), g = c.getContext('webgl2');
      if (!g) return false;
      const l = g.getExtension('WEBGL_lose_context'); if (l) l.loseContext();
      return true;
    } catch (e) { return false; }
  })();
  if (!gl2 || !dlg || typeof dlg.showModal !== 'function') { ripiego('Il tuo browser non supporta la grafica 3D (WebGL 2): sotto trovi l\'elenco di piste e impianti.'); return; }
  let vista = null;
  btn.addEventListener('click', async () => {
    const scritta = btn.querySelector('.p3dbtn') || btn;
    btn.disabled = true; scritta.textContent = 'Caricamento…';
    dlg.showModal();
    try {
      vista = await creaVista(dlg, dir);
    } catch (e) {
      dlg.close();
      ripiego('La piantina 3D non si è caricata (' + (e && e.message ? e.message : 'errore') + '). Sotto trovi l\'elenco di piste e impianti.');
    }
    btn.disabled = false; scritta.textContent = 'Apri la piantina 3D';
  });
  dlg.addEventListener('close', () => { if (vista) { vista.chiudi(); vista = null; } if (/^#3d/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); });
  // link condivisibile (#3d, #3d-pista-13, #3d-impianto-Leiss%C3%A9): apre subito la piantina
  if (/^#3d/.test(location.hash) || box.dataset.auto === '1') btn.click();
  $('p3dX').addEventListener('click', () => dlg.close());
}

function ripiego(msg) {
  const p = $('p3dMsg'); if (p) p.textContent = msg;
  const b = $('p3dApri'); if (b) b.hidden = true;
  const el = $('elencoPiega'); if (el) el.hidden = false;
}

// ---------- ora italiana, orari ----------
const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
function oraRoma(d) {
  const p = Object.create(null);
  for (const x of FMT.formatToParts(d)) p[x.type] = x.value;
  const gg = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 }[p.weekday];
  return { data: `${p.year}-${p.month}-${p.day}`, min: (+p.hour) * 60 + (+p.minute), hh: +p.hour, gs: gg, testo: `${+p.hour}:${p.minute}` };
}
// Per provare: ?ora=10:30 (solo ore e minuti, solo per la vista)
function adesso() {
  const now = new Date(), r = oraRoma(now);
  const m = /[?&]ora=(\d{1,2}):(\d{2})(?:&|$)/.exec(location.search);
  if (m && +m[1] < 24 && +m[2] < 60) { r.min = (+m[1]) * 60 + (+m[2]); r.hh = +m[1]; r.testo = `${+m[1]}:${m[2]} (simulata)`; }
  return r;
}
const hm = s => { const m = /^(\d{2}):(\d{2})$/.exec(String(s)); return m ? (+m[1]) * 60 + (+m[2]) : NaN; };
const finestreOk = f => Array.isArray(f) && f.every(w => Array.isArray(w) && w.length === 2 && Number.isFinite(hm(w[0])) && Number.isFinite(hm(w[1])));
const dentro = (fin, min) => fin.some(w => min >= hm(w[0]) && min < hm(w[1]));
const testoFin = fin => fin.map(w => w[0].replace(/^0/, '').replace(':', '.') + '-' + w[1].replace(/^0/, '').replace(':', '.')).join(', ');

// ---------- validazione dati ----------
const str = v => typeof v === 'string' ? v.slice(0, 200) : null;
const strList = v => Array.isArray(v) ? v.filter(x => typeof x === 'string').map(x => x.slice(0, 120)) : null;
function leggiImpianti(d) {
  const i = d && d.impianti;
  if (!i || typeof i !== 'object') return null;
  const ap = strList(i.listaAperti), ch = strList(i.listaChiusi), pc = strList(i.pisteChiuse);
  if (!ap || !ch || !pc) return null;
  const stato = new Map();
  ap.forEach(n => stato.set(n, 'aperto')); ch.forEach(n => stato.set(n, 'chiuso'));
  const iso = str(i.aggiornatoFonteIso) || str(i.lettoIso);
  const t = iso ? new Date(iso) : null;
  // chiusura serale segnata dalla fonte: da quell'ora valgono le liste della sera, prima (e per "oggi") quelle della giornata
  const s = i.serale && typeof i.serale === 'object' ? i.serale : null, ts = s && str(s.oraIso) ? new Date(s.oraIso) : null;
  const serale = ts && !isNaN(ts) ? { ...oraRoma(ts), ora: oraRoma(ts).testo, aperti: new Set(strList(s.listaAperti) || []), pisteChiuse: new Set(strList(s.pisteChiuse) || []) } : null;
  // piste.aperte null: la fonte non dà lo stato delle piste, quindi nessuna va mostrata aperta o chiusa
  const pisteNote = !(i.piste && typeof i.piste === 'object' && i.piste.aperte === null);
  return { stato, serale, pisteNote, pisteChiuse: new Set(pc), pisteRiservate: new Set(strList(i.pisteRiservate) || []), pisteNd: new Set(strList(i.pisteNd) || []), fonte: str(i.fonte) || 'Skilife', quando: str(i.aggiornatoFonte) || str(i.letto) || 'ora non indicata',
           giorno: t && !isNaN(t) ? oraRoma(t).data : null, vecchio: i.vecchio === true };
}
// Codici meteo WMO ammessi -> effetto grafico. Qualunque altro valore = nessun effetto.
const WMO = new Map([[0, 'sereno'], [1, 'sereno'], [2, 'poco'], [3, 'coperto'], [45, 'nebbia'], [48, 'nebbia'],
  [51, 'pioggia'], [53, 'pioggia'], [55, 'pioggia'], [56, 'pioggia'], [57, 'pioggia'], [61, 'pioggia'], [63, 'pioggia'], [65, 'pioggia'],
  [66, 'pioggia'], [67, 'pioggia'], [80, 'pioggia'], [81, 'pioggia'], [82, 'pioggia'], [95, 'pioggia'], [96, 'pioggia'], [99, 'pioggia'],
  [71, 'neve'], [73, 'neve'], [75, 'neve'], [77, 'neve'], [85, 'neve'], [86, 'neve']]);
const NOMEMETEO = { sereno: 'sereno', poco: 'poco nuvoloso', coperto: 'nuvoloso', nebbia: 'nebbia', pioggia: 'pioggia', neve: 'neve' };
function meteoAdesso(d, t) {
  const lista = Array.isArray(d && d.meteo) ? d.meteo : [];
  let giorno = t.data, nome = t.hh < 6 ? 'Notte' : t.hh < 12 ? 'Mattina' : t.hh < 18 ? 'Pomeriggio' : 'Notte';
  if (t.hh < 6) { const y = new Date(Date.parse(t.data + 'T12:00:00Z') - 864e5); giorno = y.toISOString().slice(0, 10); }
  const g = lista.find(x => x && x.data === giorno);
  const f = g && Array.isArray(g.fasce) ? g.fasce.find(x => x && x.nome === nome) : null;
  // Per provare: ?meteo=71 (codice WMO, solo per la vista)
  const prova = /[?&]meteo=(\d{1,2})(?:&|$)/.exec(location.search);
  if (prova && WMO.has(+prova[1])) return { tipo: WMO.get(+prova[1]), codice: +prova[1], t: -3, fascia: 'simulata', neve: 5, pioggia: 5, testo: NOMEMETEO[WMO.get(+prova[1])] + ' (simulato)' };
  if (!f || !Number.isInteger(f.codice) || !WMO.has(f.codice)) return { tipo: null, testo: 'previsione non disponibile per quest\'ora' };
  const num = (v, a, b) => Number.isFinite(v) && v >= a && v <= b ? v : null;
  const neve = num(f.neveCm, 0, 300), pioggia = num(f.pioggiaMm, 0, 500);
  const tipo = WMO.get(f.codice);
  let testo = NOMEMETEO[tipo];
  if (tipo === 'neve' && neve != null) testo += `, ${String(Math.round(neve * 10) / 10).replace('.', ',')} cm`;
  if (tipo === 'pioggia' && pioggia != null) testo += `, ${String(Math.round(pioggia * 10) / 10).replace('.', ',')} mm`;
  const ore = typeof f.ore === 'string' ? f.ore.slice(0, 10) : '';
  return { tipo, neve, pioggia, codice: f.codice, t: num(f.tMedia, -50, 40), fascia: `${nome.toLowerCase()} ${ore}`, testo: `${testo} (previsione Open-Meteo, ${nome.toLowerCase()} ${ore})` };
}

// ---------- posizione del sole (approssimata, basta per luce e giorno/notte) ----------
function sole(date, lat, lon) {
  const rad = Math.PI / 180, n = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
  const dec = -23.44 * Math.cos(2 * Math.PI / 365 * (n + 10)) * rad;
  const h = date.getUTCHours() + date.getUTCMinutes() / 60 + lon / 15 - 12;
  const H = h * 15 * rad, phi = lat * rad;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI; // da nord, senso orario
  return { el, az };
}

// ---------- vista ----------
const testoBreve = (v, n) => typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null;
const COLORI = { blu: '#2f7bff', rossa: '#ff2d46', nera: '#17171c', raccordo: '#c9ccd8' };
const NOMECOL = { blu: 'Blu · facile', rossa: 'Rossa · media', nera: 'Nera · difficile', raccordo: 'Collegamento tra piste' };
// nome -> parte del link (solo lettere, cifre e trattini)
const slug = n => String(n).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const nomeSito = u => { const h = new URL(u).hostname.replace(/^www\./, ''); return /(^|\.)facebook\.com$/.test(h) ? 'Pagina Facebook' : /(^|\.)instagram\.com$/.test(h) ? 'Pagina Instagram' : 'Sito del locale: ' + h; };
const km = m => (m / 1000).toFixed(1).replace('.', ',') + ' km';
const mt = m => Math.round(m).toLocaleString('it') + ' m';
const hmTesto = m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');

// file binari salvati come base64 dentro un JSON (servibili ovunque)
function dabase64(j) {
  if (!j || typeof j.dati !== 'string' || j.dati.length > 4e6 || !/^[A-Za-z0-9+/=]*$/.test(j.dati)) throw new Error('dati non validi');
  const s = atob(j.dati), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

async function creaVista(dlg, dir) {
  const ok = r => { if (!r.ok) throw new Error('file mancante: ' + r.url.split('/').pop().split('?')[0]); return r; };
  const ui = costruisciUI(dlg);
  const hashIniziale = location.hash;
  const [T, ogg, mdet, scena, orari, dati, buf, { b: bufAlb, u: uAlb }, grezzo] = await Promise.all([
    import('../vendor/three-0.187.0.js'),
    import('./oggetti3d.js'),
    import('./dettagli3d.js'),
    fetch(dir + 'scena.json').then(ok).then(r => r.json()),
    fetch(dir + 'orari.json').then(ok).then(r => r.json()),
    fetch('data.json?' + Date.now(), { cache: 'no-store' }).then(ok).then(r => r.json()).catch(() => null),
    fetch(dir + 'terreno.json').then(ok).then(r => r.json()).then(dabase64),
    fetch(dir + 'alberi.json').then(ok).then(r => r.json()).then(j => ({ b: dabase64(j), u: j.unita > 0 && j.unita <= 2 ? j.unita : 0.25 })).catch(() => ({ b: new ArrayBuffer(0), u: 0.25 })),
    fetch(dir + 'dettagli.json').then(ok).then(r => r.json()).catch(() => null)
  ]);
  const ter = scena && scena.terreno;
  if (!ter || !Number.isInteger(ter.nx) || !Number.isInteger(ter.nz) || buf.byteLength !== ter.nx * ter.nz * 2) throw new Error('rilievo non valido');
  if (!Array.isArray(scena.piste) || !Array.isArray(scena.impianti)) throw new Error('scena non valida');
  const sito = scena.sito || {}, NOME = testoBreve(sito.nome, 60) || 'Piste', LAT = Number.isFinite(sito.lat) ? sito.lat : 45.8, LON = Number.isFinite(sito.lon) ? sito.lon : 7.6;
  const terna = (v, d) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v : d;
  const VISTA = terna(sito.vista, [450, 2300, -5600]), QV = Number.isFinite(sito.quotaVista) ? sito.quotaVista : 1950;
  const GRANDE = Math.max(1, Math.hypot(...VISTA) / 6070); // comprensori più larghi di Pila: da lontano piste e cavi restano leggibili
  ui.nomi(testoBreve(sito.titolo, 40) || NOME, testoBreve(sito.crediti, 300) || '© OpenStreetMap contributors (ODbL)', testoBreve(sito.foto, 500));
  ui.stato('Preparo il rilievo…');

  const { nx, nz, cella, x0, z0 } = ter;
  const dv = new DataView(buf), H = new Float32Array(nx * nz);
  for (let i = 0; i < H.length; i++) H[i] = dv.getUint16(i * 2, true) * ter.scala;
  const quota = (x, z) => {
    let gx = (x - x0) / cella, gz = (z - z0) / cella;
    gx = Math.max(0, Math.min(nx - 1.001, gx)); gz = Math.max(0, Math.min(nz - 1.001, gz));
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * nx + i;
    if (fx + fz <= 1) return H[k] + (H[k + 1] - H[k]) * fx + (H[k + nx] - H[k]) * fz;
    return H[k + nx + 1] + (H[k + nx] - H[k + nx + 1]) * (1 - fx) + (H[k + 1] - H[k + nx + 1]) * (1 - fz);
  };
  const C = h => new T.Color(h);

  const canvas = ui.canvas;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(50, 1, 15, 90000);
  const controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.085;
  controls.maxPolarAngle = 1.45; controls.minDistance = 150; controls.maxDistance = 20000 * GRANDE;
  controls.screenSpacePanning = false;
  controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_PAN };

  // --- cielo: sfera con sfumatura ---
  const uCielo = { uBasso: { value: C('#c9d8ee') }, uAlto: { value: C('#2a5aa8') } };
  const cielo = new T.Mesh(new T.SphereGeometry(60000, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: uCielo,
    vertexShader: 'varying float vH; void main(){ vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uBasso; uniform vec3 uAlto; varying float vH; void main(){ gl_FragColor = vec4(mix(uBasso, uAlto, pow(clamp(vH,0.0,1.0),0.5)),1.0);\n#include <colorspace_fragment>\n}'
  }));
  scene.add(cielo);

  // --- terreno: Ortofoto VdA 2024 (più dettagliata sulla zona sci) con neve in quota, luce calcolata qui ---
  const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    pos[k * 3] = x0 + i * cella; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z0 + j * cella;
    uv[k * 2] = i / (nx - 1); uv[k * 2 + 1] = 1 - j / (nz - 1);
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let q = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  // senza foto dall'alto: colori ricavati da quota e pendenza (bosco sotto 2100 m, prati, roccia)
  function coloriDaRilievo() {
    const c = document.createElement('canvas'); c.width = nx; c.height = nz; const x = c.getContext('2d'), im = x.createImageData(nx, nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, p = Math.hypot(H[j * nx + Math.min(nx - 1, i + 1)] - H[j * nx + Math.max(0, i - 1)], H[Math.min(nz - 1, j + 1) * nx + i] - H[Math.max(0, j - 1) * nx + i]) / (2 * cella);
      const r = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1, bosco = H[k] < 2050 + r * 150 && p > 0.22 && r > 0.15;
      const t = p > 1 ? [112, 104, 96] : bosco ? [30, 58, 32] : H[k] < 2300 ? [104, 118, 70] : [128, 122, 108], v = 0.88 + r * 0.24;
      im.data.set([t[0] * v, t[1] * v, t[2] * v, 255], k * 4);
    }
    x.putImageData(im, 0, 0); return c;
  }
  const gTer = new T.BufferGeometry();
  gTer.setAttribute('position', new T.BufferAttribute(pos, 3));
  gTer.setAttribute('uv', new T.BufferAttribute(uv, 2));
  gTer.setIndex(new T.BufferAttribute(idx, 1));
  gTer.computeVertexNormals();
  const texSat = await new Promise(res => new T.TextureLoader().load(dir + 'satellite.jpg', res, undefined, () => res(new T.CanvasTexture(coloriDaRilievo()))));
  texSat.colorSpace = T.SRGBColorSpace; texSat.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // foto più dettagliata (circa 2 m) solo sulla zona sci; se manca resta la foto di tutto il terreno
  const zr = scena.terreno && Array.isArray(scena.terreno.zonaSci) && scena.terreno.zonaSci.length === 4 && scena.terreno.zonaSci.every(Number.isFinite) ? scena.terreno.zonaSci : null;
  const texZona = zr ? await new Promise(res => new T.TextureLoader().load(dir + 'zona-sci.jpg', res, undefined, () => res(null))) : null;
  if (texZona) { texZona.colorSpace = T.SRGBColorSpace; texZona.anisotropy = texSat.anisotropy; }
  // neve sulle piste: le foto dall'alto sono estive, quindi il fondo innevato attorno ai tracciati è disegnato qui.
  // Tela con la distanza dalla pista più vicina: 1 fino a 40 m, 0 oltre 420 m (tratti via via più stretti e chiari).
  const texPiste = (() => {
    const LX = (nx - 1) * cella, LZ = (nz - 1) * cella, f = Math.min(2048, renderer.capabilities.maxTextureSize) / Math.max(LX, LZ), c = document.createElement('canvas');
    c.width = Math.round(LX * f); c.height = Math.round(LZ * f);
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.lineCap = x.lineJoin = 'round';
    const vie = scena.piste.filter(p => p && Array.isArray(p.p) && p.p.length > 1 && p.p.every(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])));
    for (let i = 1; i <= 24; i++) {
      const v = Math.round(255 * i / 24); x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = 2 * (420 - 380 * (i - 1) / 23) * f; x.beginPath();
      for (const p of vie) p.p.forEach((q, k) => x[k ? 'lineTo' : 'moveTo']((q[0] - x0) * f, (q[1] - z0) * f));
      x.stroke();
    }
    return new T.CanvasTexture(c);
  })();
  const uTer = { uPiste: { value: texPiste }, uMap: { value: texSat }, uSole: { value: new T.Vector3(0.3, 0.8, -0.5).normalize() }, uColSole: { value: C('#ffffff') }, uAmb: { value: C('#8090a8') },
                 uNeve: { value: 1 }, uSpento: { value: 0 }, uNotte: { value: 0 },
                 uZona: { value: texZona || texSat }, uZR: { value: (texZona ? zr : [0, 0, 1, 1]).slice() }, uConZona: { value: texZona ? 1 : 0 } };
  const mTer = new T.ShaderMaterial({ uniforms: uTer,
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying float vH; varying vec2 vXZ; void main(){ vUv = uv; vN = normal; vH = position.y; vXZ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D uPiste; uniform sampler2D uMap; uniform sampler2D uZona; uniform vec4 uZR; uniform float uConZona; uniform vec3 uSole; uniform vec3 uColSole; uniform vec3 uAmb; uniform float uNeve; uniform float uSpento; uniform float uNotte;
      varying vec2 vUv; varying vec3 vN; varying float vH; varying vec2 vXZ;
      float caso(vec2 p){ p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float macchie(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(caso(i), caso(i + vec2(1.0,0.0)), f.x), mix(caso(i + vec2(0.0,1.0)), caso(i + vec2(1.0,1.0)), f.x), f.y); }
      void main(){
        vec3 c = texture2D(uMap, vUv).rgb; vec3 n = normalize(vN);
        vec2 zuv = (vXZ - uZR.xy) / (uZR.zw - uZR.xy);
        float dentro = uConZona * smoothstep(0.0, 0.03, min(min(zuv.x, 1.0 - zuv.x), min(zuv.y, 1.0 - zuv.y)));
        if (dentro > 0.0) c = mix(c, texture2D(uZona, vec2(zuv.x, 1.0 - zuv.y)).rgb, dentro);
        float lum = dot(c, vec3(0.299,0.587,0.114));
        c = clamp(mix(vec3(lum), c, 1.45), 0.0, 1.0);            // colori della foto più vivi
        float verde = smoothstep(0.0, 0.025, c.g - max(c.r, c.b * 0.9));
        float bosco = verde * (1.0 - smoothstep(0.06, 0.14, lum)) * (1.0 - smoothstep(2100.0, 2350.0, vH)); // bosco: verde e scuro, non oltre il limite degli alberi
        float ripido = smoothstep(0.66, 0.42, n.y);                // roccia ripida: niente neve
        // neve: sui prati e sulle piste sopra 1500 m, piena da 1900 m; nel bosco solo una spolverata
        float neve = uNeve * smoothstep(1450.0, 1900.0, vH) * (1.0 - bosco * 0.8) * (1.0 - ripido * 0.75);
        // attorno alle piste neve a ogni quota: piena sotto il tracciato, poi sfuma a macchie nei prati e nel bosco
        float vicino = texture2D(uPiste, vUv).r, bordo = (macchie(vXZ / 90.0) * 0.6 + macchie(vXZ / 28.0) * 0.4 - 0.5) * 0.5 * smoothstep(0.0, 0.15, vicino);
        float attorno = smoothstep(0.1, 0.65, vicino + bordo), sotto = smoothstep(0.82, 0.95, vicino + bordo * 0.3);
        neve = max(neve, uNeve * attorno * (1.0 - bosco * 0.6) * (1.0 - ripido * 0.6));
        neve = max(neve, uNeve * sotto);
        neve *= 0.8 + 0.2 * smoothstep(0.02, 0.2, lum);            // conserva un po' di disegno della foto
        vec3 bianco = mix(vec3(0.74,0.81,0.95), vec3(0.98,0.98,1.0), smoothstep(0.5, 0.95, n.y));
        vec3 prato = c * vec3(1.15, 1.25, 1.05) * 1.35;              // verdi e marroni caldi
        vec3 roccia = mix(c * 1.3, vec3(0.42,0.38,0.34), 0.35);
        vec3 base = mix(prato, roccia, ripido * (1.0 - bosco));
        base = mix(base, c * vec3(0.8, 1.25, 0.85) * 1.5, bosco);     // bosco verde scuro
        base = mix(base, bianco, neve);
        vec3 luce = uAmb + uColSole * max(dot(n, uSole), 0.0);
        luce = min(luce, 0.85) + max(luce - 0.85, 0.0) * 0.3;      // versanti in pieno sole: la neve non si brucia, il rilievo resta leggibile
        vec3 col = base * luce;
        col = mix(col, col * vec3(0.55,0.62,0.85), uNotte);
        float g = dot(col, vec3(0.33)); col = mix(col, vec3(g) * 0.55, uSpento * 0.8);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }` });
  const terreno = new T.Mesh(gTer, mTer);
  scene.add(terreno);
  // bordi del "plastico": pareti scure fino a 300 m
  {
    const v = [], bordo = [];
    for (let i = 0; i < nx; i++) bordo.push([i, 0]);
    for (let j = 1; j < nz; j++) bordo.push([nx - 1, j]);
    for (let i = nx - 2; i >= 0; i--) bordo.push([i, nz - 1]);
    for (let j = nz - 2; j >= 0; j--) bordo.push([0, j]);
    for (let k = 0; k < bordo.length - 1; k++) {
      const [ia, ja] = bordo[k], [ib, jb] = bordo[k + 1];
      const xa = x0 + ia * cella, za = z0 + ja * cella, xb = x0 + ib * cella, zb = z0 + jb * cella, ha = H[ja * nx + ia], hb = H[jb * nx + ib];
      v.push(xa, ha, za, xa, 300, za, xb, 300, zb, xa, ha, za, xb, 300, zb, xb, hb, zb);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(v), 3));
    scene.add(new T.Mesh(g, new T.MeshBasicMaterial({ color: C('#1b1426'), side: T.DoubleSide })));
  }

  // --- alberi (punti precalcolati dove l'ortofoto mostra bosco), a riquadri: fuori vista non si disegnano, da lontano hanno forma semplice ---
  const FORME = ogg.creaOggetti(T, C);
  const RIQ = 600, riquadri = [], albM = [];
  const mAlb = FORME.materialeAlberi(), albVicino = FORME.abete(3, 8), albMedio = FORME.abete(2, 5), albLontano = FORME.abete(1, 4);
  {
    const a = bufAlb.byteLength % 6 === 0 ? new Uint16Array(bufAlb) : new Uint16Array(0);
    const nAlb = Math.min(80000, a.length / 3), celle = new Map(), occ = mdet.occupato(grezzo);
    // niente alberi sul tracciato delle piste (meno di 20 m dall'asse)
    const G = 40, vicine = new Map(), cella2 = (x, z) => Math.floor(x / G) + ',' + Math.floor(z / G);
    for (const p of scena.piste) if (p && Array.isArray(p.p)) for (const v of p.p) if (Array.isArray(v)) { const c = cella2(v[0], v[1]); if (!vicine.has(c)) vicine.set(c, []); vicine.get(c).push(v); }
    const suPista = (x, z) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = vicine.get(cella2(x + i * G, z + j * G)); if (l && l.some(v => (v[0] - x) ** 2 + (v[1] - z) ** 2 < 400)) return true; } return false; };
    for (let k = 0; k < nAlb; k++) {
      if (occ(x0 + a[k * 3] * uAlb, z0 + a[k * 3 + 1] * uAlb) || suPista(x0 + a[k * 3] * uAlb, z0 + a[k * 3 + 1] * uAlb)) continue;
      const c = Math.floor(a[k * 3] * uAlb / RIQ) + ',' + Math.floor(a[k * 3 + 1] * uAlb / RIQ); // posizioni in unità di uAlb metri
      if (!celle.has(c)) celle.set(c, []); celle.get(c).push(k);
    }
    const ABETI = ['#1d4a2c', '#24563a', '#2b5a2c', '#1a3f2e', '#34602f', '#28502f'].map(h => C(h)), LARICI = ['#6e5a34', '#64532f', '#7a6236'].map(h => C(h)); // d'inverno i larici sono spogli e bruni
    const d = new T.Object3D();
    for (const l of celle.values()) {
      const m = new T.InstancedMesh(albLontano, mAlb, l.length); let mx = 0, my = 0, mz = 0;
      l.forEach((k, i) => {
        const x = x0 + a[k * 3] * uAlb, z = z0 + a[k * 3 + 1] * uAlb, s = a[k * 3 + 2] / 100, y = quota(x, z), caso = ((k * 7919) % 1000) / 1000, caso2 = ((k * 104729) % 997) / 997;
        const larice = caso < Math.min(0.25, Math.max(0.03, (y - 1500) / 2400)); // più larici verso il limite del bosco (stima, non un rilievo)
        const largo = s * (larice ? 0.68 : 0.82 + caso2 * 0.35);
        d.position.set(x, y - 0.8, z); d.rotation.set((caso - 0.5) * 0.08, k, (caso2 - 0.5) * 0.08); d.scale.set(largo, s * (0.78 + caso2 * 0.5), largo); d.updateMatrix();
        m.setMatrixAt(i, d.matrix); m.setColorAt(i, larice ? LARICI[k % 3] : ABETI[k % 6]); albM.push([x, z, d.matrix.clone(), m, i]);
        mx += x; my += y; mz += z;
      });
      m.userData.c = new T.Vector3(mx / l.length, my / l.length, mz / l.length); m.computeBoundingSphere();
      scene.add(m); riquadri.push(m);
    }
  }
  function dettaglioAlberi() {
    for (const m of riquadri) { const d = camera.position.distanceTo(m.userData.c), g = d < 800 ? albVicino : d < 2400 ? albMedio : albLontano; if (m.geometry !== g) m.geometry = g; }
  }
  const ZERO = new T.Matrix4().makeScale(0, 0, 0);
  let albNascosti = [];
  function liberaAlberi(punti, r) {
    const toccati = new Set();
    albNascosti.forEach(k => { const [, , mat, m, i] = albM[k]; m.setMatrixAt(i, mat); toccati.add(m); }); albNascosti = [];
    if (punti) {
      const cs = 100, griglia = new Map();
      for (const p of punti) { const key = Math.floor(p[0] / cs) + ',' + Math.floor(p[1] / cs); if (!griglia.has(key)) griglia.set(key, []); griglia.get(key).push(p); }
      for (let k = 0; k < albM.length; k++) {
        const [x, z, , m, i] = albM[k], gx = Math.floor(x / cs), gz = Math.floor(z / cs); let vicino = false;
        for (let a = -1; a <= 1 && !vicino; a++) for (let b = -1; b <= 1 && !vicino; b++) { const L = griglia.get((gx + a) + ',' + (gz + b)); if (L) for (const p of L) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < r * r) { vicino = true; break; } }
        if (vicino) { m.setMatrixAt(i, ZERO); albNascosti.push(k); toccati.add(m); }
      }
    }
    toccati.forEach(m => { m.instanceMatrix.needsUpdate = true; });
  }

  // --- piste: nastri sul terreno orientati in discesa (uv.x = metri dall'inizio) ---
  // larghezza che segue lo zoom: uK > 1 da lontano (pista più larga), < 1 da vicino
  const uZoom = { value: 1 };
  const vsNastro = 'attribute vec2 lato; uniform float uK; uniform float uW; varying vec2 vUv; void main(){ vUv = uv; vec3 p = position + vec3(lato.x * (uK - 1.0), max(uK - 1.0, 0.0) * uW * 0.35, lato.y * (uK - 1.0)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }';
  const fsNastro = `uniform vec3 uCol; uniform float uOp; uniform float uMorbido; uniform float uBordo; uniform float uFlusso; uniform float uT; uniform float uLum; uniform float uW;
    varying vec2 vUv;
    void main(){
      float e = abs(vUv.y - 0.5) * 2.0;
      float a = uOp * (1.0 - smoothstep(1.0 - uMorbido, 1.0, e));
      vec3 c = mix(uCol, vec3(1.0), smoothstep(0.66, 0.8, e) * uBordo);
      float ch = fract((vUv.x - uT * 55.0) / 55.0);
      float freccia = step(abs(vUv.y - 0.5) * 1.15 + ch, 0.55) * step(0.2, ch);
      c = mix(c, vec3(1.0, 0.93, 0.45), freccia * uFlusso);
      gl_FragColor = vec4(c * uLum, a);
      #include <colorspace_fragment>
    }`;
  const fsAlone = 'uniform vec3 uCol; varying vec2 vUv; void main(){ float e = 1.0 - abs(vUv.y - 0.5) * 2.0; gl_FragColor = vec4(uCol, e * e * 0.6);\n#include <colorspace_fragment>\n}';
  function nastro(pts, w, mat, alza) {
    const p = [];
    for (let k = 0; k < pts.length - 1; k++) { const a = pts[k], b = pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); for (let t = 0; t < n; t++) p.push([a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]); }
    p.push(pts[pts.length - 1]);
    const v = [], u = [], la = [], ix = []; let dist = 0;
    for (let k = 0; k < p.length; k++) {
      const a = p[Math.max(0, k - 1)], b = p[Math.min(p.length - 1, k + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      if (k) dist += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]);
      const hc = quota(p[k][0], p[k][1]);
      for (const s of [-1, 1]) { const x = p[k][0] - tz * w / 2 * s, z = p[k][1] + tx * w / 2 * s; v.push(x, Math.max(quota(x, z), hc) + alza, z); u.push(dist, s < 0 ? 0 : 1); la.push(-tz * w / 2 * s, tx * w / 2 * s); }
      if (k) { const o = (k - 1) * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.setAttribute('lato', new T.Float32BufferAttribute(la, 2)); g.setIndex(ix);
    const m = new T.Mesh(g, mat); m.renderOrder = 2; return m;
  }
  // tratti raggruppati per numero (una pista OSM è fatta di più tratti)
  const gruppi = new Map();
  let nRacc = 0;
  for (const p of scena.piste) {
    if (!p || !Array.isArray(p.p) || p.p.length < 2) continue;
    let pts = p.p.filter(v => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]));
    if (pts.length < 2) continue;
    if (quota(pts[0][0], pts[0][1]) < quota(pts[pts.length - 1][0], pts[pts.length - 1][1])) pts = pts.slice().reverse();
    const racc = p.colore === 'raccordo' || typeof p.n !== 'string';
    const key = racc ? 'r' + (nRacc++) : 'n' + p.n;
    if (!gruppi.has(key)) gruppi.set(key, { n: racc ? null : p.n, nome: String(p.nome || 'Collegamento').slice(0, 80), sigla: typeof p.sigla === 'string' ? p.sigla.slice(0, 8) : racc ? '' : p.n, chiave: p.chiave === undefined ? p.nome : p.chiave, ignota: !racc && p.chiave === null, colore: racc ? 'raccordo' : p.colore, racc, tratti: [] });
    gruppi.get(key).tratti.push(pts); if (p.stima === true) gruppi.get(key).stima = true; if (p.incerta === true) gruppi.get(key).incerta = true;
    if (typeof p.nota === 'string') gruppi.get(key).nota = p.nota.slice(0, 300);
    if (p.misure && p.misure.l > 0 && p.misure.d > 0) gruppi.get(key).misure = { l: +p.misure.l, d: +p.misure.d, fonte: String(p.misure.fonte || 'gestore').slice(0, 60) };
  }
  const piste = [];
  for (const g of gruppi.values()) {
    const w = g.racc ? 14 : 28;
    const m = new T.ShaderMaterial({ vertexShader: vsNastro, fragmentShader: fsNastro, transparent: true, depthWrite: false, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      uniforms: { uCol: { value: C(COLORI[g.colore] || COLORI.raccordo) }, uOp: { value: 1 }, uMorbido: { value: 0.12 }, uBordo: { value: 1 }, uFlusso: { value: 0 }, uT: { value: 0 }, uLum: { value: 1 }, uW: { value: w }, uK: uZoom } });
    const gr = new T.Group(); g.tratti.forEach(t => gr.add(nastro(t, w, m, 3.5)));
    scene.add(gr);
    g.m = m; g.gr = gr; g.w = w;
    g.pts = g.tratti.flat();
    g.prof = profilo(g.tratti);
    piste.push(g);
  }
  function profilo(tratti) {
    const tr = tratti.map(t => t.map(v => [v[0], v[1], quota(v[0], v[1])]));
    tr.sort((a, b) => b[0][2] - a[0][2]);
    const usati = new Set([0]); let cat = tr[0].slice();
    for (;;) {
      const fine = cat[cat.length - 1]; let best = -1, bd = 80;
      tr.forEach((t, k) => { if (!usati.has(k)) { const d = Math.hypot(t[0][0] - fine[0], t[0][1] - fine[1]); if (d < bd) { bd = d; best = k; } } });
      if (best < 0) break; usati.add(best); cat = cat.concat(tr[best]);
    }
    const dist = [0]; for (let k = 1; k < cat.length; k++) dist.push(dist[k - 1] + Math.hypot(cat[k][0] - cat[k - 1][0], cat[k][1] - cat[k - 1][1]));
    let pmax = 0;
    for (let k = 0, m = 0; k < cat.length; k++) { while (m < cat.length - 1 && dist[m] - dist[k] < 60) m++; const dd = dist[m] - dist[k]; if (dd >= 50) pmax = Math.max(pmax, (cat[k][2] - cat[m][2]) / dd); }
    const tutte = tr.flat();
    let alto = tutte[0], basso = tutte[0]; for (const v of tutte) { if (v[2] > alto[2]) alto = v; if (v[2] < basso[2]) basso = v; }
    const lun = tr.reduce((s, t) => s + t.reduce((a, v, k) => k ? a + Math.hypot(v[0] - t[k - 1][0], v[1] - t[k - 1][1]) : 0, 0), 0);
    return { cat, dist, lun, alto, basso, pmax };
  }

  // --- etichette (canvas, font di sistema) ---
  function etichetta(testo, sfondo, grande) {
    const k = 2, c = document.createElement('canvas'), x = c.getContext('2d'), f = (grande ? 26 : 20) * k;
    const font = `700 ${f}px system-ui,-apple-system,"Segoe UI",sans-serif`; x.font = font;
    const w = Math.ceil(Math.max(f + 14 * k, x.measureText(testo).width + 22 * k)), h = Math.ceil(f + 14 * k);
    c.width = w; c.height = h; x.font = font;
    const r = h / 2 - 2 * k;
    x.fillStyle = sfondo; x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 3 * k;
    x.beginPath(); x.moveTo(r + 2 * k, 2 * k); x.arcTo(w - 2 * k, 2 * k, w - 2 * k, h - 2 * k, r); x.arcTo(w - 2 * k, h - 2 * k, 2 * k, h - 2 * k, r); x.arcTo(2 * k, h - 2 * k, 2 * k, 2 * k, r); x.arcTo(2 * k, 2 * k, w - 2 * k, 2 * k, r); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(testo, w / 2, h / 2 + k);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true }));
    const sc = 0.00058 / k; s.scale.set(w * sc, h * sc, 1); s.renderOrder = 10; scene.add(s); return s;
  }
  for (const g of piste) if (g.n) {
    let best = g.tratti[0]; for (const t of g.tratti) if (t.length > best.length) best = t;
    const v = best[Math.floor(best.length * 0.45)];
    g.bollo = etichetta(g.sigla || g.nome.slice(0, 24), COLORI[g.colore] || '#666', false); g.bollo.position.set(v[0], quota(v[0], v[1]) + 25, v[1]);
  }

  // --- impianti ---
  const S = 6.5; // seggiole e cabine ingrandite 6,5 volte (+30% su richiesta)
  const ALT = { seggiovia: 2.9 * S, telecabina: 3.6 * S, funivia: 7 * S, sciovia: 13, funicolare: 1.6, 'tapis roulant': 0.8 }; // altezza del cavo ai piloni
  const ALTS = { seggiovia: 13, telecabina: 17, funivia: 24, sciovia: 13, funicolare: 1.6, 'tapis roulant': 0.8 };              // altezza del cavo nelle stazioni
  const PASSO = { seggiovia: 55, telecabina: 110, sciovia: 45, 'tapis roulant': 10 };
  const COPPIA = t => t === 'funivia' || t === 'funicolare'; // due vetture che vanno e vengono
  const VEL = { seggiovia: 5, telecabina: 6, funivia: 10, funicolare: 8, sciovia: 3, 'tapis roulant': 0.8 };
  const ACCEL = 3;
  // le seggiole seguono lo zoom: zVei = fattore rispetto a S (più grandi da lontano, più piccole da vicino)
  let zVei = 1;
  const SF = 0.5 * S; // la cabina della funivia è già grande di suo
  const CALO = { seggiovia: 3.9 * S, telecabina: 4.4 * S, funivia: 9.3 * SF, funicolare: 0, sciovia: 10, 'tapis roulant': 0 }; // quanto scende la vettura sotto il cavo
  // forme in oggetti3d.js: colori per vertice, un solo materiale per impianto, così lo stato aperto/chiuso cambia solo l'opacità
  const vettura = im => im.tipo === 'seggiovia' ? FORME.seggiola(im.posti, im.bolla === true).scale(S, S, S) : im.tipo === 'telecabina' ? FORME.cabina(im.posti).scale(S, S, S)
    : im.tipo === 'funivia' ? FORME.funivia().scale(SF, SF, SF) : im.tipo === 'funicolare' ? FORME.funicolare().scale(2.4, 2.4, 2.4) : im.tipo === 'sciovia' ? FORME.piattello().scale(S, S, S) : FORME.tappeto();
  const VIOLA = C('#b98cff'), GRIGIO = C('#8b8b98'), GIALLO = C('#ffd84a');
  const orariMap = new Map();
  const stag = orari && orari.stagione;
  for (const o of (Array.isArray(orari && orari.impianti) ? orari.impianti : [])) if (o && typeof o.nome === 'string' && finestreOk(o.orari)) orariMap.set(o.nome, o);
  const impianti = [], stazioni = [];
  const dummy = new T.Object3D();
  const geoCavo = new T.CylinderGeometry(1, 1, 1, 5, 1, true); geoCavo.translate(0, 0.5, 0); geoCavo.rotateX(Math.PI / 2);
  for (const im of scena.impianti) {
    if (!im || !Array.isArray(im.p) || im.p.length < 2 || !ALT[im.tipo]) continue;
    const tipo = im.tipo, hp = ALT[tipo];
    // base di una stazione: quota media tra il centro e il punto più alto dell'edificio, così non finisce nel pendio
    const base = (v, w) => { const l = Math.hypot(w[0] - v[0], w[1] - v[1]) || 1, dx = (w[0] - v[0]) / l, dz = (w[1] - v[1]) / l, c = quota(v[0], v[1]); let m = c; for (const t of [-25, -12, 12, 20]) m = Math.max(m, quota(v[0] + dx * t, v[1] + dz * t)); return (c + m) / 2; };
    const ult = im.p.length - 1, basso = tipo === 'tapis roulant' || tipo === 'funicolare';
    const pts = im.p.map((v, k) => new T.Vector3(v[0], k === 0 || k === ult ? (basso || tipo === 'sciovia' ? quota(v[0], v[1]) : base(v, im.p[k ? ult - 1 : 1])) + ALTS[tipo] : quota(v[0], v[1]) + hp, v[1]));
    const off = tipo === 'tapis roulant' ? 0.9 : tipo === 'funivia' ? 9 : tipo === 'funicolare' ? 5 : tipo === 'sciovia' ? 4 : 6;
    const piega = (a, b) => { // cavo tra due sostegni: leggera curva verso il basso, mai a meno di 5 m da terra
      const L = Math.hypot(b.x - a.x, b.z - a.z), n = basso || L < 62 ? 1 : Math.min(8, Math.ceil(L / 45)), l = [];
      for (let q = 0; q < n; q++) { const f = q / n, p = a.clone().lerp(b, f); if (q) p.y = Math.max(p.y - Math.min(12, L * 0.07) * f * (1 - f), Math.min(p.y, quota(p.x, p.z) + 5)); l.push(p); }
      return l;
    };
    const linea = seg => {
      const l = pts.map((p, k) => {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
        const t = new T.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
        return new T.Vector3(p.x - t.z * off * seg, p.y, p.z + t.x * off * seg);
      });
      return l.slice(0, -1).flatMap((p, k) => piega(p, l[k + 1])).concat([l[l.length - 1]]);
    };
    const su = linea(1), giu = linea(-1).reverse();
    const giro = su.concat(giu);
    const cum = [0]; for (let k = 1; k < giro.length; k++) cum.push(cum[k - 1] + giro[k].distanceTo(giro[k - 1]));
    const lun = cum[cum.length - 1];
    const gr = new T.Group(); scene.add(gr);
    // cavi: cilindri sottili (visibili anche da lontano), uno per tratto
    const mCavo = new T.MeshBasicMaterial({ color: VIOLA, transparent: true });
    const segs = []; for (let k = 1; k < giro.length; k++) if (k !== su.length) segs.push([giro[k - 1], giro[k]]);
    const cavi = new T.InstancedMesh(geoCavo, mCavo, segs.length);
    const rc = tipo === 'tapis roulant' ? 0.6 : tipo === 'sciovia' ? 1 : tipo === 'funivia' ? 2.2 : 1.6; // il fattore 1.3 è in zoomScala
    const cavoZoom = z => { segs.forEach(([a, b], k) => { dummy.position.copy(a); dummy.lookAt(b); dummy.scale.set(rc * z, rc * z, a.distanceTo(b)); dummy.updateMatrix(); cavi.setMatrixAt(k, dummy.matrix); }); cavi.instanceMatrix.needsUpdate = true; };
    cavoZoom(1);
    gr.add(cavi);
    const mVei = new T.MeshLambertMaterial({ vertexColors: true, transparent: true });
    const n = COPPIA(tipo) ? 2 : Math.max(2, Math.floor(lun / PASSO[tipo]));
    const vei = new T.InstancedMesh(vettura(im), mVei, n); gr.add(vei);
    const mStr = new T.MeshLambertMaterial({ vertexColors: true, transparent: true });
    const sciovia = tipo === 'sciovia', piloni = sciovia ? pts : pts.slice(1, -1), da = sciovia ? 0 : 1; // la sciovia ha un sostegno anche alle estremità, senza stazioni
    if (piloni.length && !basso) {
      const pil = new T.InstancedMesh(FORME.fusto(tipo !== 'seggiovia' && !sciovia), mStr, piloni.length), testa = new T.InstancedMesh(FORME.testa(off, sciovia ? 'seggiovia' : tipo), mStr, piloni.length);
      piloni.forEach((p, k) => {
        const g = quota(p.x, p.z), a = pts[Math.max(0, k + da - 1)], b = pts[Math.min(ult, k + da + 1)], r = Math.atan2(b.x - a.x, b.z - a.z);
        dummy.position.set(p.x, g - 3, p.z); dummy.rotation.set(0, r, 0); dummy.scale.set(1, p.y - g + 1.5, 1); dummy.updateMatrix(); pil.setMatrixAt(k, dummy.matrix);
        dummy.position.set(p.x, p.y, p.z); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); testa.setMatrixAt(k, dummy.matrix);
      });
      gr.add(pil, testa);
    }
    if (!basso && !sciovia) {
      const mStaz = new T.MeshLambertMaterial({ vertexColors: true, transparent: true });
      [0, ult].forEach(k => {
        const p = pts[k], q2 = pts[k ? ult - 1 : 1];
        // due linee nello stesso punto (Les Fleurs, Plan Praz, Gorraz, Couis): un solo capannone in mezzo
        let modo = 'fine';
        if (tipo === 'telecabina') { const doppia = stazioni.some(s => Math.hypot(s[0] - p.x, s[1] - p.z) < 40), altre = scena.impianti.some(o => o !== im && o.tipo === 'telecabina' && [o.p[0], o.p[o.p.length - 1]].some(v => Math.hypot(v[0] - p.x, v[1] - p.z) < 40)); modo = doppia ? 'capsula' : altre ? 'mezzo' : 'fine'; stazioni.push([p.x, p.z]); }
        const m = new T.Mesh(FORME.stazione(tipo, ALTS[tipo], off, modo), mStaz);
        m.position.set(p.x, p.y - ALTS[tipo], p.z); m.rotation.y = Math.atan2(q2.x - p.x, q2.z - p.z); gr.add(m);
      });
      gr.userData.mStaz = mStaz;
    }
    const a = pts[0], b = pts[pts.length - 1];
    let lu = 0; for (let k = 1; k < pts.length; k++) lu += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z, quota(pts[k].x, pts[k].z) - quota(pts[k - 1].x, pts[k - 1].z));
    const rec = { cavoZoom, nome: String(im.nome).slice(0, 80), chiave: im.chiave === undefined ? im.nome : im.chiave, tipo, posti: Number.isInteger(im.posti) ? im.posti : null, giro, cum, lun, nSu: su.length, n, vei, mVei, mCavo, mStr, gr, pts,
      orario: orariMap.get(im.nome) || null, fase: (impianti.length * 97) % lun, centro: pts[Math.floor(pts.length / 2)].clone(),
      basso: [a.x, a.z, quota(a.x, a.z)], alto: [b.x, b.z, quota(b.x, b.z)], lungh: lu };
    rec.targa = etichetta(rec.nome, '#6d3fe0', false); rec.targa.position.set(b.x, b.y + 45, b.z); rec.targa.center.set(0.5, 0); rec.targa.visible = false;
    impianti.push(rec);
  }
  // impianti con lo stesso nome (Aosta - Pila ha tre tronchi): trattati come uno solo
  const nomiImp = [...new Set(impianti.map(im => im.nome))];
  const tronchi = nome => impianti.filter(im => im.nome === nome);
  const puntoA = (im, s) => {
    s = ((s % im.lun) + im.lun) % im.lun;
    let k = 1, fine = im.cum.length - 1; while (k < fine) { const m = (k + fine) >> 1; if (im.cum[m] < s) k = m + 1; else fine = m; }
    const a = im.giro[k - 1], b = im.giro[k], f = (s - im.cum[k - 1]) / ((im.cum[k] - im.cum[k - 1]) || 1);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, r: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  const posiziona = (im, t) => {
    im.tUlt = t;
    const giu = CALO[im.tipo] * zVei + 1.5, alza = p => im.tipo === 'tapis roulant' || im.tipo === 'funicolare' ? p.y : Math.max(p.y, quota(p.x, p.z) + giu); // la vettura ingrandita non deve finire sotto terra
    if (COPPIA(im.tipo)) {
      const mezzo = im.cum[im.nSu - 1], T_ = mezzo / VEL[im.tipo] / ACCEL;
      const ph = (t / T_) % 2, f = 0.5 - 0.5 * Math.cos(Math.PI * (ph < 1 ? ph : 2 - ph));
      [f * mezzo, mezzo + (im.lun - mezzo) * f].forEach((s, k) => { const p = puntoA(im, s); dummy.position.set(p.x, alza(p), p.z); dummy.rotation.set(0, p.r, 0); dummy.scale.set(zVei, zVei, zVei); dummy.updateMatrix(); im.vei.setMatrixAt(k, dummy.matrix); });
    } else {
      const v = VEL[im.tipo] * ACCEL;
      for (let k = 0; k < im.n; k++) { const p = puntoA(im, im.fase + k * im.lun / im.n + v * t); dummy.position.set(p.x, alza(p), p.z); dummy.rotation.set(0, p.r, 0); dummy.scale.set(zVei, zVei, zVei); dummy.updateMatrix(); im.vei.setMatrixAt(k, dummy.matrix); }
    }
    im.vei.instanceMatrix.needsUpdate = true;
  };
  impianti.forEach(im => posiziona(im, 0));
  // impianto per salire: quello con la stazione di monte più vicina all'inizio della pista
  // prima gli abbinamenti dichiarati nella scena, poi quelli per vicinanza
  const salite = scena.salita && typeof scena.salita === 'object' ? scena.salita : {};
  for (const g of piste) if (g.n && Object.hasOwn(salite, g.n) && tronchi(salite[g.n]).length) g.salita = salite[g.n];
  const daImpianto = (raggio, sotto) => {
    for (const g of piste) {
      if (g.salita) continue;
      let best = null, bd = raggio;
      for (const im of impianti) { if (im.alto[2] < g.prof.alto[2] - sotto) continue; const d = Math.hypot(im.alto[0] - g.prof.alto[0], im.alto[1] - g.prof.alto[1]); if (d < bd) { bd = d; best = im; } }
      g.salita = best ? best.nome : null;
    }
  };
  daImpianto(450, 15);
  // piste che partono a metà di un'altra: stesso impianto della pista da cui si staccano (propagato di pista in pista)
  for (let giro = 0; giro < 6; giro++) {
    const nuove = [];
    for (const g of piste) {
      if (g.salita) continue;
      let best = null, bd = 60; const [ax, az] = g.prof.alto;
      for (const a of piste) if (a.salita && a !== g) for (const v of a.pts) { const d = Math.hypot(v[0] - ax, v[1] - az); if (d < bd) { bd = d; best = a; } }
      if (best) nuove.push([g, best.salita]);
    }
    if (!nuove.length) break;
    nuove.forEach(([g, n]) => { g.salita = n; });
  }
  daImpianto(700, 60); // ultime rimaste: stazione un po' più lontana o poco più bassa
  // località: dalle stazioni degli impianti
  const luoghi = [];
  for (const l of (Array.isArray(sito.luoghi) ? sito.luoghi : [])) {
    const nome = testoBreve(l && l.nome, 40); if (!nome) continue;
    let p = Number.isFinite(l.x) && Number.isFinite(l.z) ? [l.x, l.z, quota(l.x, l.z)] : null;
    if (!p && l.im) { const r = tronchi(l.im).sort((a, b) => l.dove === 'basso' ? a.basso[2] - b.basso[2] : b.alto[2] - a.alto[2])[0]; if (r) p = l.dove === 'basso' ? r.basso : r.alto; }
    if (!p) continue;
    const s = etichetta(nome, 'rgba(20,12,38,0.92)', true); s.position.set(p[0], p[2] + 120, p[1]); s.center.set(0.5, 0); luoghi.push(s);
  }

  // --- rifugi, edifici, laghi, cannoni, paletti, sciatori e gatti (dettagli3d.js) ---
  const det = mdet.creaDettagli({ T, C, scene, quota, piste, FORME, etichetta, colori: COLORI, grezzo });
  try { if (localStorage.getItem('p3d-sciatori') === 'no') det.accendi(false); } catch (e) { /* niente */ }

  // --- luci (per alberi, impianti) e meteo ---
  const hemi = new T.HemisphereLight(0xeef3ff, 0x506070, 1.4); scene.add(hemi);
  const luce = new T.DirectionalLight(0xffffff, 1.6); scene.add(luce); scene.add(luce.target);
  const meteoGr = new T.Group(); scene.add(meteoGr);
  const tex = (fn, w = 128) => { const c = document.createElement('canvas'); c.width = c.height = w; fn(c.getContext('2d'), w); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  const texNuvola = tex((x, w) => { for (let k = 0; k < 8; k++) { const cx = w * (0.22 + 0.56 * ((k * 37) % 10) / 10), cy = w * (0.42 + 0.16 * ((k * 53) % 10) / 10), r = w * (0.16 + 0.12 * ((k * 71) % 10) / 10); const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); } });
  const texSole = tex((x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,245,210,1)'); g.addColorStop(0.16, 'rgba(255,225,150,1)'); g.addColorStop(0.3, 'rgba(255,205,100,0.35)'); g.addColorStop(1, 'rgba(255,190,80,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  let particelle = null, nuvole = [], effetto = true;
  const AREA = 6000, ALTO = 2200;
  function pulisciMeteo() { for (const o of [...meteoGr.children]) { meteoGr.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); } particelle = null; nuvole = []; }
  function preparaMeteo(met, giorno, sunDir) {
    pulisciMeteo();
    const tipo = met.tipo, coperto = tipo === 'coperto' || tipo === 'nebbia' || tipo === 'pioggia' || tipo === 'neve';
    if (tipo === 'poco' || coperto) {
      const nN = tipo === 'poco' ? 8 : 24;
      for (let k = 0; k < nN; k++) {
        const m = new T.SpriteMaterial({ map: texNuvola, transparent: true, depthWrite: false, opacity: coperto ? 0.6 : 0.45, color: giorno ? (coperto ? 0xc4c8d2 : 0xffffff) : 0x3a3d48 });
        const s = new T.Sprite(m); const sz = 1800 + ((k * 389) % 2200); s.scale.set(sz, sz * 0.55, 1);
        s.position.set(((k * 1777) % AREA) - AREA / 2, (tipo === 'nebbia' ? QV + 150 : QV + 1250) + ((k * 131) % 500), ((k * 2311) % (AREA * 1.6)) - AREA * 0.8);
        s.userData.v = 8 + (k % 7) * 2; meteoGr.add(s); nuvole.push(s);
      }
    }
    if (giorno && (tipo === 'sereno' || tipo === 'poco')) {
      const s = new T.Sprite(new T.SpriteMaterial({ map: texSole, transparent: true, depthWrite: false })); s.scale.set(7000, 7000, 1); s.position.copy(sunDir).multiplyScalar(50000); meteoGr.add(s);
    }
    if (!giorno && (tipo === 'sereno' || tipo === 'poco' || tipo === null)) {
      const n = 900, p = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { const a = (k * 2.399) % (Math.PI * 2), e = Math.asin(0.08 + 0.9 * ((k * 0.6180339) % 1)); p.set([Math.cos(a) * Math.cos(e) * 55000, Math.sin(e) * 55000, Math.sin(a) * Math.cos(e) * 55000], k * 3); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
      meteoGr.add(new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85 })));
    }
    if ((tipo === 'neve' || tipo === 'pioggia') && effetto) {
      const quant = tipo === 'neve' ? (met.neve ?? 2) : (met.pioggia ?? 2);
      const n = Math.round(Math.max(600, Math.min(2200, 600 + quant * 180)));
      const neve = tipo === 'neve', p = new Float32Array(n * (neve ? 3 : 6));
      for (let k = 0; k < n; k++) { const x = Math.random() * AREA - AREA / 2, y = Math.random() * ALTO, z = Math.random() * AREA - AREA / 2; if (neve) p.set([x, y, z], k * 3); else p.set([x, y, z, x + 5, y - 55, z], k * 6); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
      particelle = neve ? new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false }))
                        : new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xa8ccff, transparent: true, opacity: 0.55, depthWrite: false }));
      particelle.frustumCulled = false; particelle.userData.neve = neve; meteoGr.add(particelle);
    }
  }
  function animaMeteo(dt) {
    for (const s of nuvole) { s.position.x += s.userData.v * dt * 4; if (s.position.x > AREA / 2) s.position.x -= AREA; }
    if (particelle) {
      particelle.position.set(controls.target.x, controls.target.y - 500, controls.target.z);
      const a = particelle.geometry.attributes.position, p = a.array, neve = particelle.userData.neve, step = neve ? 3 : 6, vy = (neve ? 45 : 380) * dt;
      for (let k = 0; k < p.length; k += step) {
        p[k + 1] -= vy; if (neve) p[k] += Math.sin(p[k + 1] * 0.01 + k) * dt * 15; else p[k + 4] -= vy;
        if (p[k + 1] < 0) { p[k + 1] += ALTO; if (!neve) p[k + 4] += ALTO; }
      }
      a.needsUpdate = true;
    }
  }

  // --- stato: fonte, orari, giorno/notte ---
  const imp = leggiImpianti(dati);
  let movimento = false, statoT = null, met = { tipo: null, testo: '' }, ultimoGiorno = true;
  const finImpianto = (nome, t) => {
    const o = orariMap.get(nome); if (!o) return null;
    // orari diversi per periodo o giorno: vale la prima voce che comprende la data (giorni: 0 = domenica)
    for (const v of (Array.isArray(o.calendario) ? o.calendario : [])) if (v && finestreOk(v.orari) && t.data >= v.dal && t.data <= v.al && (!Array.isArray(v.giorni) || v.giorni.includes(t.gs))) return v.orari;
    return finestreOk(o.orariMarVen) && t.gs >= 2 && t.gs <= 5 ? o.orariMarVen : o.orari;
  };
  let chiCe = null, datoOggi = false, ieri = '';
  function aggiornaStato() {
    const t = adesso(); statoT = t;
    const inStagione = !stag || (t.data >= stag.dal && (!stag.al || t.data <= stag.al));
    datoOggi = !!(imp && imp.giorno === t.data && !imp.vecchio);
    ieri = new Date(Date.parse(t.data + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    const sera = datoOggi && imp.serale && imp.serale.data === t.data && t.min >= imp.serale.min ? imp.serale : null;
    let sd = sole(new Date(), LAT, LON);
    if (/[?&]ora=/.test(location.search)) { const d = new Date(); sd = sole(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Math.floor(t.min / 60) - 1, t.min % 60)), LAT, LON); }
    const el = sd.el, az = sd.az, giorno = el > -0.035; ultimoGiorno = giorno;
    const sunDir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.max(Math.sin(el), 0.05), -Math.cos(az) * Math.cos(el)).normalize();
    // luce sul rilievo: direzione del sole ma mai radente, altrimenti i versanti nord restano in ombra
    const luceDir = giorno ? new T.Vector3(sunDir.x, 0, sunDir.z).normalize().multiplyScalar(Math.cos(0.8)).setY(Math.sin(0.8)) : new T.Vector3(0.3, 0.85, -0.4).normalize();
    met = dati ? meteoAdesso(dati, t) : { tipo: null, testo: 'previsione non disponibile' };
    const coperto = met.tipo && met.tipo !== 'sereno' && met.tipo !== 'poco';
    const crepuscolo = Math.max(0, Math.min(1, (el + 0.035) / 0.2));
    uTer.uSole.value.copy(luceDir);
    uTer.uColSole.value.set(giorno ? (coperto ? '#7d828c' : '#fff1dc') : '#3a4670').multiplyScalar(giorno ? 0.55 + 0.45 * crepuscolo : 1);
    uTer.uAmb.value.set(giorno ? (coperto ? '#b6bcc8' : '#8e9ab0') : '#2a3150');
    uTer.uNotte.value = giorno ? 0 : 0.6;
    luce.position.copy(controls.target).addScaledVector(luceDir, 10000); luce.target.position.copy(controls.target);
    luce.intensity = giorno ? (coperto ? 0.8 : 1.8) : 0.25; hemi.intensity = giorno ? (coperto ? 1.6 : 1.3) : 0.3;
    uCielo.uBasso.value.set(giorno ? (coperto ? '#9aa1ad' : '#cfdff2') : '#1b2140');
    uCielo.uAlto.value.set(giorno ? (coperto ? '#4d5361' : '#2d63b8') : '#03040c');
    preparaMeteo(met, giorno, sunDir);
    const lum = giorno ? 1 : 0.6;

    movimento = false;
    for (const im of impianti) {
      const src = imp ? (imp.stato.get(im.chiave) || null) : null, fin = finImpianto(im.nome, t);
      const inOrario = !!fin && inStagione && dentro(fin, t.min) && !(sera && src === 'aperto' && !sera.aperti.has(im.chiave));
      let stato;
      if (!fin) stato = 'nd'; else if (!inOrario) stato = 'fermo'; else if (!src) stato = 'nd'; else if (!datoOggi) stato = 'incerto'; else if (src === 'chiuso') stato = 'chiuso'; else stato = 'funziona';
      Object.assign(im, { stato, src, fin, inOrario });
      if (stato === 'funziona') movimento = true;
    }
    const rp = orari && orari.regolaPiste && Number.isInteger(orari.regolaPiste.minuti) ? orari.regolaPiste : { minuti: 0, testo: 'ipotesi' };
    const pOr = orari && orari.piste && finestreOk(orari.piste.orari) ? orari.piste : null;
    for (const g of piste) {
      // le piste aprono con l'impianto che le serve; a Pila chiudono 15 minuti dopo (regolaPiste in orari.json)
      let fin = null, fonteOr = '';
      const fs = g.salita ? finImpianto(g.salita, t) : null;
      if (fs) { fin = fs.map(w => [w[0], hmTesto(Math.min(hm(w[1]) + rp.minuti, 1439)).padStart(5, '0')]); fonteOr = 'orario di ' + g.salita + (rp.minuti ? ` + ${rp.minuti} minuti` : '') + ` (${String(rp.testo).slice(0, 80)})`; }
      else if (pOr) { fin = pOr.orari; fonteOr = 'orario generale delle piste'; }
      const src = g.racc || g.ignota || !imp || !imp.pisteNote || imp.pisteNd.has(g.chiave) ? null : imp.pisteChiuse.has(g.chiave) ? 'chiusa' : 'aperta';
      const inOrario = !!fin && inStagione && dentro(fin, t.min) && !(sera && src === 'aperta' && sera.pisteChiuse.has(g.chiave));
      g.riservata = !!imp && imp.pisteRiservate.has(g.chiave);
      let stato;
      if (g.racc) stato = inOrario ? 'raccordo' : 'fermo'; else if (!fin) stato = 'nd'; else if (!inOrario) stato = 'fermo'; else if (!src) stato = 'nd'; else if (!datoOggi) stato = 'incerto'; else if (src === 'chiusa') stato = 'chiusa'; else stato = 'aperta';
      Object.assign(g, { stato, src, fin, fonteOr, lum });
    }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) movimento = false;
    chiCe = { minuti: t.min, stagione: inStagione, notte: !giorno };
    det.aggiorna({ ...chiCe, sel });
    applicaAspetto();
    // intestazione
    const noti = nomiImp.filter(n => tronchi(n)[0].chiave), nImp = noti.filter(n => tronchi(n)[0].stato === 'funziona').length, nPis = piste.filter(g => g.stato === 'aperta').length, nNum = piste.filter(g => g.n && !g.ignota).length;
    let primo = Infinity; for (const n of nomiImp) { const f = tronchi(n)[0].fin; if (f) for (const w of f) { const a = hm(w[0]); if (a > t.min && a < primo) primo = a; } }
    ui.ora.textContent = 'Ore ' + t.testo;
    ui.riga.textContent = !inStagione ? 'Fuori stagione' : nImp ? `In funzione ${nImp}/${noti.length} impianti` + (imp && !imp.pisteNote ? '' : ` · aperte ${nPis}/${nNum} piste`)
      : impianti.some(im => im.stato === 'incerto') ? 'In orario, ma lo stato di oggi non è ancora arrivato' : primo < Infinity ? `Tutto fermo: primo impianto alle ${hmTesto(primo)}` : 'Tutto fermo: riapre domattina';
    ui.meteoBtn(met, giorno);
    riempiElenco(); riempiMeteo();
    if (sel) mostraScheda(sel);
    richiedi();
  }
  let vicino = false; // i nomi delle piste senza sigla si leggono solo da vicino, da lontano si coprirebbero
  function applicaAspetto() {
    const pSel = sel && sel.k === 'p' ? sel.o : null, iSel = sel && sel.k === 'i' ? sel.o : null;
    const altro = pSel || iSel;
    uTer.uSpento.value = altro ? 1 : 0;
    luoghi.forEach(s => { s.material.opacity = altro ? 0.35 : 1; });
    for (const g of piste) {
      const u = g.m.uniforms, mia = pSel === g;
      const aperta = g.stato === 'aperta' || g.stato === 'raccordo';
      const dubbia = g.stato === 'incerto' || g.stato === 'nd'; // stato non disponibile: né aperta né chiusa
      let op = aperta ? (g.racc ? 0.8 : 1) : dubbia ? 0.7 : 0.3;
      g.gr.visible = !pSel || mia;
      if (iSel) op *= 0.15;
      if (mia) op = 1;
      u.uOp.value = op; u.uMorbido.value = aperta || mia || dubbia ? 0.12 : 0.9;
      u.uBordo.value = (aperta && !g.racc) || mia ? 1 : 0; u.uLum.value = g.lum;
      u.uFlusso.value = mia ? 1 : 0;
      const base = C(COLORI[g.colore] || COLORI.raccordo);
      if (!aperta && !dubbia && !mia) { const gr = (base.r + base.g + base.b) / 3; base.lerp(new T.Color(gr, gr, gr), 0.6); }
      u.uCol.value.copy(base);
      g.m.depthTest = !mia; g.gr.children.forEach(m => { m.renderOrder = mia ? 6 : 2; });
      if (g.bollo) { g.bollo.visible = (!pSel || mia) && (mia || !!g.sigla || vicino); g.bollo.material.opacity = mia ? 1 : iSel ? 0.2 : aperta ? 1 : dubbia ? 0.75 : 0.4; }
    }
    for (const im of impianti) {
      const vivo = im.stato === 'funziona', mio = iSel && iSel === im.nome;
      const dubbio = im.stato === 'incerto' || im.stato === 'nd';
      let op = vivo ? 1 : dubbio ? 0.65 : 0.25;
      if (pSel) op *= 0.25; if (iSel && !mio) op *= 0.15; if (mio) op = Math.max(op, 0.9);
      im.mVei.opacity = op; im.mVei.depthWrite = op > 0.5;
      im.mCavo.opacity = mio ? 1 : op; im.mCavo.color.copy(mio ? GIALLO : vivo || dubbio ? VIOLA : GRIGIO);
      im.mStr.opacity = Math.min(1, op + 0.15); im.mStr.depthWrite = op > 0.5;
      if (im.gr.userData.mStaz) im.gr.userData.mStaz.opacity = Math.min(1, op + 0.3);
      im.targa.visible = !!mio && im === tronchi(im.nome).sort((a, b) => b.alto[2] - a.alto[2])[0];
    }
    mAlb.color.set(altro ? 0x8a8a8a : 0xffffff);
  }

  // --- elenco (cassetto in basso) ---
  let scheda = 'p', soloAperte = false;
  // con un dato non di oggi non si scrive mai "oggi": si dice di quale giorno è
  const giornoDato = () => imp && imp.giorno === ieri ? 'ieri' : imp && imp.giorno ? 'il ' + imp.giorno.slice(8) + '/' + imp.giorno.slice(5, 7) : 'data non nota';
  const quando = () => datoOggi ? 'oggi' : giornoDato();
  function pillola(stato, src, femminile, riservata) {
    const s = document.createElement('span'); s.className = 'p3d-pill';
    const ap = femminile ? 'Aperta' : 'Aperto', ch = femminile ? 'Chiusa' : 'Chiuso', aperto = src === 'aperto' || src === 'aperta', ris = riservata ? ' · riservata' : '';
    if (!src) s.textContent = 'Stato n.d.';
    else if (!datoOggi) s.textContent = `${aperto ? ap : ch} ${giornoDato()}${aperto ? ris : ''}`;
    else if (!aperto) { s.classList.add('off'); s.textContent = ch + ' oggi'; }
    else if (stato === 'funziona' || stato === 'aperta') { s.classList.add('on'); s.textContent = femminile ? 'Aperta ora' + ris : 'In funzione'; }
    else { s.classList.add('oggi'); s.textContent = ap + ' oggi' + (ris || (stato === 'fermo' ? (femminile ? ' · fuori orario' : ' · fermo ora') : '')); }
    return s;
  }
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  function voce(bollo, coloreBollo, nome, sotto, pill, fn, spenta) {
    const b = el('button', 'p3d-it' + (spenta ? ' spenta' : '')); b.type = 'button';
    const bd = el('span', 'p3d-bd', bollo); bd.style.background = coloreBollo;
    const tx = el('span', 'p3d-tx'); tx.append(el('span', 'p3d-nm', nome), el('span', 'p3d-mt', sotto));
    b.append(bd, tx); if (pill) b.append(pill);
    if (fn) b.addEventListener('click', fn);
    return b;
  }
  function riempiElenco() {
    const L = ui.lista; L.textContent = '';
    ui.tabP.setAttribute('aria-selected', String(scheda === 'p')); ui.tabI.setAttribute('aria-selected', String(scheda === 'i')); ui.tabR.setAttribute('aria-selected', String(scheda === 'r')); ui.tabR.hidden = !det.rifugi.length; ui.solo.hidden = scheda === 'r';
    ui.sciatori.setAttribute('aria-pressed', String(det.accesi()));
    ui.solo.textContent = scheda === 'p' ? 'Solo aperte' : 'Solo aperti'; ui.solo.setAttribute('aria-pressed', String(soloAperte));
    const ap = g => g.src === 'aperta';
    if (scheda === 'p') {
      const numerate = piste.filter(g => g.n).sort((a, b) => a.n.localeCompare(b.n, 'it', { numeric: true })), note = numerate.filter(g => !g.ignota);
      const rigaPista = g => voce(g.sigla || '●', COLORI[g.colore], g.nome, `${km(g.prof.lun)} · ${mt(g.prof.alto[2] - g.prof.basso[2])} di dislivello`, pillola(g.stato, g.src, true, g.riservata), () => seleziona({ k: 'p', o: g }, true), g.src === 'chiusa');
      for (const [col, tit] of [['blu', 'Piste blu · facili'], ['rossa', 'Piste rosse · medie'], ['nera', 'Piste nere · difficili']]) {
        const righe = note.filter(g => g.colore === col && (!soloAperte || ap(g)));
        if (!righe.length) continue;
        const tutte = note.filter(g => g.colore === col);
        L.append(el('div', 'p3d-grp', imp && !imp.pisteNote ? `${tit} · ${tutte.length}` : `${tit} · ${tutte.filter(ap).length}/${tutte.length} aperte ${quando()}`));
        righe.forEach(g => L.append(rigaPista(g)));
      }
      const senzaStato = soloAperte ? [] : numerate.filter(g => g.ignota);
      if (senzaStato.length) { L.append(el('div', 'p3d-grp', 'Altre piste · stato non disponibile')); senzaStato.forEach(g => L.append(rigaPista(g))); }
      // piste ufficiali non disegnate (mancano su OpenStreetMap)
      const disegnate = new Set(numerate.map(g => g.n));
      const srcM = u => { const k = String(u.chiave || u.nome); return !imp || !imp.pisteNote || imp.pisteNd.has(k) ? null : imp.pisteChiuse.has(k) ? 'chiusa' : 'aperta'; };
      const mancanti = (Array.isArray(scena.ufficiali) ? scena.ufficiali : []).filter(u => u && typeof u.n === 'string' && !disegnate.has(u.n));
      const righeM = mancanti.filter(u => !soloAperte || srcM(u) === 'aperta');
      if (righeM.length) {
        L.append(el('div', 'p3d-grp', 'Non disegnate sul 3D (tracciato non trovato)'));
        righeM.forEach(u => { const pl = pillola('', srcM(u), true, !!imp && imp.pisteRiservate.has(String(u.chiave || u.nome))); L.append(voce(typeof u.sigla === 'string' ? u.sigla || '●' : u.n, u.colore === 'raccordo' ? '#666' : COLORI[u.colore] || '#666', String(u.nome).slice(0, 80), 'posizione non disponibile' + (typeof u.dove === 'string' ? ' · impianto: ' + u.dove.slice(0, 80) : ''), pl, null, srcM(u) === 'chiusa')); });
      }
      if (!L.children.length) L.append(el('p', 'p3d-vuoto', imp && !imp.pisteNote ? `${imp.fonte} non dice quali piste sono aperte.` : `Nessuna pista aperta ${quando()}.`));
    } else if (scheda === 'r') {
      L.append(el('div', 'p3d-grp', 'Rifugi, bar e ristoranti'));
      det.rifugi.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'it')).forEach(r => L.append(voce(r.tipo[0], '#b4530f', r.nome, `${r.tipo} · ${mt(r.y)}`, null, () => seleziona({ k: 'r', o: r }, true))));
      L.append(el('p', 'p3d-fonte', 'Posizioni da OpenStreetMap. Non sappiamo se oggi sono aperti: tocca un nome per i dettagli.'));
    } else {
      for (const [tipi, tit] of [[['telecabina', 'funivia', 'funicolare'], 'Telecabine, funivie e funicolari'], [['seggiovia'], 'Seggiovie'], [['sciovia'], 'Sciovie'], [['tapis roulant'], 'Tapis roulant']]) {
        const nomi = nomiImp.filter(n => tipi.includes(tronchi(n)[0].tipo) && (!soloAperte || tronchi(n)[0].src === 'aperto'));
        if (!nomi.length) continue;
        L.append(el('div', 'p3d-grp', tit));
        nomi.forEach(n => {
          const tr = tronchi(n), im = tr[0], b = tr.reduce((a, x) => x.basso[2] < a[2] ? x.basso : a, tr[0].basso), a = tr.reduce((s, x) => x.alto[2] > s[2] ? x.alto : s, tr[0].alto);
          L.append(voce({ seggiovia: 'S', funivia: 'F', telecabina: 'T', sciovia: 'Sc', funicolare: 'Fu' }[im.tipo] || 'R', '#6d3fe0', n, `${mt(b[2])} → ${mt(a[2])}${im.fin ? ' · ' + testoFin(im.fin) : ''}`, pillola(im.stato, im.src, false), () => seleziona({ k: 'i', o: n }, true), im.src === 'chiuso'));
        });
      }
      const nonDis = imp ? [...imp.stato.keys()].filter(n => !impianti.some(im => im.chiave === n)) : [];
      if (nonDis.length && !soloAperte) { L.append(el('div', 'p3d-grp', 'Non disegnati sul 3D')); nonDis.forEach(n => L.append(voce('·', '#555', n, 'manca su OpenStreetMap', pillola('', imp.stato.get(n), false), null, imp.stato.get(n) !== 'aperto'))); }
    }
    if (imp && imp.serale) L.append(el('p', 'p3d-fonte', `Alle ${imp.serale.ora} ${imp.fonte} segna la chiusura serale: qui resta lo stato della giornata.`));
    const nota = el('p', 'p3d-fonte', 'Stato: ' + (imp ? `${imp.fonte}, dato ${imp.quando}` : 'non disponibile') + ' · Orari: ' + (orari && orari.fonte ? `${orari.fonte}, verificati il ${orari.verificato}` : 'n.d.') + '.');
    L.append(nota);
    const sommaImp = `impianti ${nomiImp.filter(n => tronchi(n)[0].src === 'aperto').length}/${nomiImp.filter(n => tronchi(n)[0].chiave).length}`;
    ui.somma.textContent = !imp ? 'Stato di oggi non disponibile'
      : !imp.pisteNote ? `Aperti ${quando()}: ${sommaImp} · stato delle piste non indicato da ${imp.fonte}`
      : `Piste aperte ${quando()} ${piste.filter(g => g.n && g.src === 'aperta').length}/${piste.filter(g => g.n && !g.ignota).length} tra le disegnate · ${sommaImp}`;
  }
  ui.tabP.addEventListener('click', () => { scheda = 'p'; riempiElenco(); });
  ui.tabI.addEventListener('click', () => { scheda = 'i'; riempiElenco(); });
  ui.tabR.addEventListener('click', () => { scheda = 'r'; riempiElenco(); });
  ui.sciatori.addEventListener('click', () => { det.accendi(!det.accesi()); try { localStorage.setItem('p3d-sciatori', det.accesi() ? 'si' : 'no'); } catch (e) { /* niente */ } aggiornaStato(); });
  ui.solo.addEventListener('click', () => { soloAperte = !soloAperte; riempiElenco(); });

  // --- pannello meteo ---
  function riempiMeteo() {
    const P = ui.meteo; P.textContent = '';
    P.append(el('h3', null, 'Meteo sulla piantina'));
    P.append(el('p', null, met.tipo ? 'Adesso: ' + met.testo : 'Adesso: ' + (met.testo || 'previsione non disponibile')));
    const ns = dati && dati.impianti && Number.isFinite(dati.impianti.neveSuoloCm) && dati.impianti.neveSuoloCm >= 0 && dati.impianti.neveSuoloCm < 1000 ? dati.impianti.neveSuoloCm : null;
    if (ns != null) P.append(el('p', null, 'Neve al suolo: ' + ns + ' cm (' + (imp ? imp.fonte + ', ' + imp.quando : 'fonte impianti') + ')'));
    const lista = Array.isArray(dati && dati.meteo) ? dati.meteo.slice(0, 2) : [];
    for (const g of lista) {
      if (!g || typeof g.giorno !== 'string') continue;
      const r = el('div', 'p3d-mg'); r.append(el('b', null, g.giorno.slice(0, 20)));
      const f = Array.isArray(g.fasce) ? g.fasce : [];
      for (const x of f) {
        if (!x || typeof x.nome !== 'string') continue;
        const neve = Number.isFinite(x.neveCm) ? String(Math.round(x.neveCm * 10) / 10).replace('.', ',') + ' cm' : '';
        const tm = Number.isFinite(x.tMedia) ? Math.round(x.tMedia) + '°' : '';
        const c = Number.isInteger(x.codice) && WMO.has(x.codice) ? NOMEMETEO[WMO.get(x.codice)] : (x.stato === 'passata' ? 'passata' : 'n.d.');
        r.append(el('span', null, `${x.nome}: ${c}${tm ? ' · ' + tm : ''}${neve ? ' · neve ' + neve : ''}`));
      }
      P.append(r);
    }
    const lab = el('label', 'p3d-chk'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = effetto;
    cb.addEventListener('change', () => { effetto = cb.checked; preparaMeteo(met, ultimoGiorno, new T.Vector3(0, 1, 0)); aggiornaStato(); });
    lab.append(cb, document.createTextNode(' Neve o pioggia che cade'));
    P.append(lab, el('p', 'p3d-fonte', 'Previsione Open-Meteo dal data.json della pagina' + (dati && typeof dati.meteoOra === 'string' ? ', letta ' + dati.meteoOra.slice(0, 40) : '') + '. È una previsione, non il tempo osservato.'));
  }
  ui.meteoApri.addEventListener('click', () => { const ap = ui.meteo.hidden; ui.meteo.hidden = !ap; ui.meteoApri.setAttribute('aria-expanded', String(ap)); });

  // --- selezione ---
  let sel = null;
  function seleziona(s, vaiLi) {
    sel = s;
    ui.cassetto(false);
    ui.conSel(!!s);
    try { history.replaceState(null, '', location.pathname + location.search + (s ? (s.k === 'p' ? (s.o.n ? '#3d-pista-' + slug(s.o.n) : '#3d') : s.k === 'r' ? '#3d-rifugio-' + slug(s.o.nome) : '#3d-impianto-' + slug(s.o)) : '#3d')); } catch (e) { /* niente */ }
    if (chiCe) det.aggiorna({ ...chiCe, sel });
    if (!s) { ui.scheda.hidden = true; liberaAlberi(null); applicaAspetto(); sposta(); return; }
    if (s.k === 'r') {
      const r = s.o; liberaAlberi([[r.x, r.z]], 22); applicaAspetto(); mostraScheda(s); sposta();
      if (vaiLi) { const dx = camera.position.x - r.x, dz = camera.position.z - r.z, l = Math.hypot(dx, dz) || 1; vola({ cam: new T.Vector3(r.x + dx / l * 230, r.y + 120, r.z + dz / l * 230), tgt: new T.Vector3(r.x, r.y + 5, r.z) }); }
      richiedi(); return;
    }
    let pts, alto, basso;
    if (s.k === 'p') { pts = s.o.pts; alto = s.o.prof.alto; basso = s.o.prof.basso; liberaAlberi(pts, 25); }
    else { const tr = tronchi(s.o); pts = tr.flatMap(im => im.pts.map(p => [p.x, p.z])); alto = tr.reduce((a, x) => x.alto[2] > a[2] ? x.alto : a, tr[0].alto); basso = tr.reduce((a, x) => x.basso[2] < a[2] ? x.basso : a, tr[0].basso); liberaAlberi(null); }
    applicaAspetto(); mostraScheda(s); sposta();
    if (vaiLi) inquadra(pts, alto, basso);
    richiedi();
  }
  // inquadra dal basso e di lato: si vede come curva e quanto è ripida
  function inquadra(pts, alto, basso) {
    let mnx = Infinity, mxx = -Infinity, mnz = Infinity, mxz = -Infinity;
    for (const v of pts) { mnx = Math.min(mnx, v[0]); mxx = Math.max(mxx, v[0]); mnz = Math.min(mnz, v[1]); mxz = Math.max(mxz, v[1]); }
    const cx = (mnx + mxx) / 2, cz = (mnz + mxz) / 2, dim = Math.max(mxx - mnx, mxz - mnz, 300);
    let dx = alto[0] - basso[0], dz = alto[1] - basso[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let px = -dz, pz = dx; if (px * VISTA[0] + pz * VISTA[2] < 0) { px = -px; pz = -pz; }
    const ritratto = ui.canvas.clientHeight > ui.canvas.clientWidth;
    const d = dim * (ritratto ? 1.35 : 1.05) + 300, hm_ = (alto[2] + basso[2]) / 2;
    const dirx = -dx * 0.75 + px * 0.55, dirz = -dz * 0.75 + pz * 0.55, dl = Math.hypot(dirx, dirz) || 1;
    vola({ cam: new T.Vector3(cx + dirx / dl * d, hm_ + d * 0.42, cz + dirz / dl * d), tgt: new T.Vector3(cx, hm_, cz) });
  }
  function mostraScheda(s) {
    const S_ = ui.scheda; S_.textContent = ''; S_.hidden = false;
    const x = el('button', 'p3d-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Chiudi scheda'); x.addEventListener('click', () => seleziona(null));
    const hd = el('div', 'p3d-hd'); const dl = el('dl');
    const stat = (k, v) => { const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); dl.append(d); };
    let righe = [];
    if (s.k === 'p') {
      const g = s.o, pr = g.prof;
      const bd = el('span', 'p3d-bd', g.sigla || (g.n ? '●' : '↔')); bd.style.background = COLORI[g.colore] || '#888';
      const tt = el('div'); tt.append(el('h3', null, g.nome), el('div', 'p3d-mt', NOMECOL[g.colore] || ''));
      hd.append(bd, tt);
      S_.append(x, hd);
      const st = el('div', 'p3d-st'); if (!g.racc) st.append(pillola(g.stato, g.src, true, g.riservata)); if (g.fin) st.append(el('span', 'p3d-mt', 'orario ' + testoFin(g.fin)));
      S_.append(st);
      // lunghezza e dislivello del gestore, se il dislivello torna col tracciato disegnato (entro il 20%)
      const ms = g.misure, calc = pr.alto[2] - pr.basso[2], usaMs = ms && Math.abs(calc / ms.d - 1) <= 0.2;
      stat('Lunghezza', km(usaMs ? ms.l : pr.lun)); stat('Dislivello', mt(usaMs ? ms.d : calc)); stat('Pendenza max', '~' + Math.round(pr.pmax * 100) + '%');
      stat('Partenza', mt(pr.alto[2])); stat('Arrivo', mt(pr.basso[2])); stat('Per salire', g.salita || '—');
      S_.append(dl);
      if (pr.cat.length > 2) S_.append(disegnaProfilo(pr, COLORI[g.colore] || '#ccc'));
      if (g.fonteOr) righe.push('Orario: ' + g.fonteOr + '.');
      if (g.riservata) righe.push('La fonte la segna "Aperta riservata": può essere occupata da gare o allenamenti (nostra lettura, la fonte non spiega).');
      righe.push('Le frecce gialle indicano il verso di discesa. Quote e pendenze ricavate dal rilievo: approssimate.');
      if (ms) righe.push(usaMs ? `Lunghezza e dislivello: ${ms.fonte}.` : `Lunghezza e dislivello misurati sul tracciato disegnato; ${ms.fonte} indica ${ms.l} m e ${ms.d} m.`);
      if (g.nota) righe.push(g.nota);
      if (g.ignota) righe.push('Tracciato e colore da OpenStreetMap: la fonte dello stato non ha questa pista, quindi non sappiamo se è aperta.');
    } else if (s.k === 'r') {
      const r = s.o, bd = el('span', 'p3d-bd', r.tipo[0]); bd.style.background = '#b4530f';
      const tt = el('div'); tt.append(el('h3', null, r.nome), el('div', 'p3d-mt', r.tipo)); hd.append(bd, tt); S_.append(x, hd);
      stat('Quota', mt(r.y)); S_.append(dl);
      if (r.orari) { const o = el('p', 'p3d-orari'); o.append(el('b', null, 'Orari: '), document.createTextNode(r.orari)); S_.append(o); righe.push((r.fonteOrari ? 'Fonte orari: ' + r.fonteOrari : 'Orari') + ', letti il ' + det.data + ': possono cambiare.'); }
    } else {
      const tr = tronchi(s.o), im = tr[0];
      const a = tr.reduce((s2, x2) => x2.alto[2] > s2[2] ? x2.alto : s2, tr[0].alto), b = tr.reduce((s2, x2) => x2.basso[2] < s2[2] ? x2.basso : s2, tr[0].basso);
      const bd = el('span', 'p3d-bd', im.tipo === 'sciovia' ? 'Sc' : im.tipo === 'funicolare' ? 'Fu' : im.tipo[0].toUpperCase()); bd.style.background = '#6d3fe0';
      const tt = el('div'); tt.append(el('h3', null, im.nome), el('div', 'p3d-mt', im.tipo.charAt(0).toUpperCase() + im.tipo.slice(1) + (im.posti ? ' · ' + im.posti + ' posti' : '') + (tr.length > 1 ? ' · ' + tr.length + ' tronchi' : '')));
      hd.append(bd, tt); S_.append(x, hd);
      const st = el('div', 'p3d-st'); st.append(pillola(im.stato, im.src, false)); if (im.fin) st.append(el('span', 'p3d-mt', 'orario ' + testoFin(im.fin)));
      S_.append(st);
      stat('Lunghezza', km(tr.reduce((s2, x2) => s2 + x2.lungh, 0))); stat('Dislivello', mt(a[2] - b[2])); stat('Partenza', mt(b[2])); stat('Arrivo', mt(a[2]));
      S_.append(dl);
      if (im.orario && typeof im.orario.nota === 'string') righe.push(im.orario.nota.slice(0, 200));
      if (im.orario && im.orario.ipotesi) righe.push('Orario: ipotesi, non pubblicato dal sito ufficiale.');
    }
    const cond = el('button', 'p3d-btn p3d-cond', 'Condividi'); cond.type = 'button';
    cond.addEventListener('click', async () => {
      const url = location.href, titolo = NOME + ' 3D · ' + (s.k === 'i' ? s.o : s.o.nome);
      if (navigator.share) { try { await navigator.share({ title: titolo, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(url); cond.textContent = 'Link copiato'; } catch (e) { cond.textContent = 'Copia il link dalla barra'; }
    });
    S_.append(cond);
    righe.forEach(r => S_.append(el('p', 'p3d-fonte', r)));
    if (s.k === 'r' && s.o.pagina) { const f = el('p', 'p3d-orari'), l = el('a', null, nomeSito(s.o.pagina)); l.href = s.o.pagina; l.target = '_blank'; l.rel = 'noopener noreferrer'; f.append(l); S_.append(f); }
    if (s.k === 'p' && s.o.stima) S_.append(el('p', 'p3d-fonte', 'Tracciato ricostruito, tutto o in parte: approssimativo.'));
    if (s.k === 'p' && s.o.incerta) S_.append(el('p', 'p3d-fonte', 'Abbinamento tra tracciato e pista della fonte non confermato' + (imp && !imp.pisteNote ? '.' : ': lo stato può riferirsi a un\'altra pista.')));
    if (s.k !== 'r') S_.append(el('p', 'p3d-fonte', 'Stato: ' + (imp ? `${imp.fonte}, dato ${imp.quando}` : 'non disponibile') + '.'));
  }

  // --- camera: volo morbido ---
  let volo = null;
  function vola(v) { const rid = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; volo = { c0: camera.position.clone(), t0: controls.target.clone(), c1: v.cam, t1: v.tgt, k: rid ? 1 : 0 }; richiedi(); }

  // --- tocchi: tocco = pista o impianto più vicino; doppio tocco = centra lì ---
  const v3 = new T.Vector3(), ray = new T.Raycaster(), mv = new T.Vector2();
  function cerca(cx, cy) {
    const r = canvas.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
    const scr = (X, Y, Z) => { v3.set(X, Y, Z).project(camera); if (v3.z > 1) return Infinity; return Math.hypot((v3.x + 1) / 2 * r.width - x, (1 - v3.y) / 2 * r.height - y); };
    let best = null, bd = 24;
    const nx = x / r.width * 2 - 1, ny = 1 - y / r.height * 2, colto = det.rifugi.find(q => q.riq && nx > q.riq[0] && nx < q.riq[1] && ny > q.riq[2] && ny < q.riq[3]); // tocco sul nome
    if (colto) return { k: 'r', o: colto };
    for (const r of det.rifugi) { if (!r.targa.visible) continue; const d = scr(r.x, r.y + 6, r.z) - 8; if (d < bd) { bd = d; best = { k: 'r', o: r }; } }
    if (best) return best;
    for (const im of impianti) { if (!im.gr.visible) continue; for (let k = 0; k < im.pts.length - 1; k++) for (let f = 0; f <= 1; f += 0.1) { const a = im.pts[k], b = im.pts[k + 1]; const d = scr(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f) - 4; if (d < bd) { bd = d; best = { k: 'i', o: im.nome }; } } }
    for (const g of piste) { if (!g.gr.visible) continue; for (const v of g.pts) { const d = scr(v[0], quota(v[0], v[1]) + 3, v[1]) + (g.racc ? 8 : 0); if (d < bd) { bd = d; best = { k: 'p', o: g }; } } }
    return best;
  }
  let giu = null, ultimoTocco = 0, timerTocco = 0;
  canvas.addEventListener('pointerdown', e => { giu = { x: e.clientX, y: e.clientY, t: performance.now() }; ui.meteo.hidden = true; ui.cassetto(false); });
  canvas.addEventListener('pointerup', e => {
    if (!giu || Math.hypot(e.clientX - giu.x, e.clientY - giu.y) > 8 || performance.now() - giu.t > 600) { giu = null; return; }
    giu = null; const now = performance.now(), cx = e.clientX, cy = e.clientY;
    if (now - ultimoTocco < 320) {
      clearTimeout(timerTocco); ultimoTocco = 0;
      const r = canvas.getBoundingClientRect(); mv.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1); ray.setFromCamera(mv, camera);
      const h = ray.intersectObject(terreno, false);
      if (h.length) { const p = h[0].point, off = camera.position.clone().sub(controls.target).multiplyScalar(0.65); vola({ cam: p.clone().add(off), tgt: p.clone() }); }
      return;
    }
    ultimoTocco = now;
    timerTocco = setTimeout(() => { const b = cerca(cx, cy); if (b) { scheda = b.k; seleziona(b, true); } else if (sel) seleziona(null); }, 330);
  });

  // --- vista iniziale: da valle, bassa, per vedere tutta la ramificazione delle piste ---
  let mnx = Infinity, mxx = -Infinity, mnz = Infinity, mxz = -Infinity;
  for (const g of piste) if (!g.racc) for (const v of g.pts) { mnx = Math.min(mnx, v[0]); mxx = Math.max(mxx, v[0]); mnz = Math.min(mnz, v[1]); mxz = Math.max(mxz, v[1]); }
  const cx = (mnx + mxx) / 2, cz = (mnz + mxz) / 2 - Math.sign(VISTA[2]) * 500;
  // telefono in verticale: ci si allontana finché le piste stanno nello schermo (entro un limite, altrimenti diventano minuscole);
  // se si vede il bordo del rilievo si guarda più dall'alto, se un nome di località è tagliato ci si sposta di lato
  const vista0 = () => {
    const a = ui.canvas.clientWidth / Math.max(1, ui.canvas.clientHeight), r = Math.hypot(...VISTA), piano = Math.hypot(VISTA[0], VISTA[2]), inc0 = Math.atan2(VISTA[1], piano);
    const crea = (d, inc, lato) => {
      const dx = -VISTA[2] / piano * lato, dz = VISTA[0] / piano * lato, o = Math.cos(inc) * r * d / piano;
      const tgt = new T.Vector3(cx + dx, QV, cz + dz);
      return { tgt, cam: new T.Vector3(tgt.x + VISTA[0] * o, QV + Math.sin(inc) * r * d, tgt.z + VISTA[2] * o) };
    };
    if (a >= 1) return crea(1, inc0, 0);
    const prova = new T.PerspectiveCamera(58, a, 15, 90000) /* stesso campo di misura() in verticale */, v = new T.Vector3(), nomeX = 0.25, H2 = ui.canvas.clientHeight;
    const punta = q => { prova.position.copy(q.cam); prova.lookAt(q.tgt); prova.updateMatrixWorld(); };
    const px = (x, y, z) => v.set(x, y, z).project(prova);
    const dentroX = () => piste.every(g => g.racc || g.pts.every((q, k) => k % 8 || Math.abs(px(q[0], quota(q[0], q[1]), q[1]).x) < 0.94));
    const tagliato = () => luoghi.some(l => { const p = px(l.position.x, l.position.y, l.position.z), x = Math.abs(p.x); return p.z < 1 && x > 1 - nomeX && x < 1 + nomeX; });
    // bordo del rilievo verso chi guarda, sopra il cassetto in basso (circa 130 px)
    const zf = z0 + (nz - 1) * cella, xf = x0 + (nx - 1) * cella, vx = VISTA[0] / piano, vz = VISTA[2] / piano, vicini = [];
    for (let k = 0; k <= 40; k++) {
      if (Math.abs(vx) > 0.4) vicini.push([vx > 0 ? xf : x0, z0 + (zf - z0) * k / 40]);
      if (Math.abs(vz) > 0.4) vicini.push([x0 + (xf - x0) * k / 40, vz > 0 ? zf : z0]);
    }
    const bordo = () => vicini.some(q => { const p = px(q[0], quota(q[0], q[1]), q[1]); return p.z < 1 && Math.abs(p.x) < 1 && p.y > -1 + 260 / H2; });
    let scelta = null;
    for (let inc = inc0; inc <= Math.max(inc0, 1.0) + 0.01; inc += 0.06) {
      let trovata = null;
      for (let d = 1.25; d < 2.6 && !trovata; d += 0.05) for (const l of [0, 0.06, -0.06, 0.12, -0.12, 0.18, -0.18]) { const q = crea(d, inc, l * r * d); punta(q); if (dentroX() && !tagliato()) { trovata = q; break; } }
      if (!trovata) { trovata = crea(2.6, inc, 0); punta(trovata); }
      scelta = trovata; if (!bordo()) break;
    }
    // rilievo molto largo (Monterosa): se il bordo resta in vista si abbassa l'inquadratura finché finisce dietro il cassetto
    punta(scelta);
    const su = new T.Vector3(0, 1, 0).applyQuaternion(prova.quaternion).multiplyScalar(scelta.cam.distanceTo(scelta.tgt) * 0.03);
    for (let k = 0; k < 20 && bordo(); k++) { scelta.cam.add(su); scelta.tgt.add(su); punta(scelta); }
    return scelta;
  };
  { const v = vista0(); controls.target.copy(v.tgt); camera.position.copy(v.cam); controls.update(); }
  ui.vista.addEventListener('click', () => { seleziona(null); vola(vista0()); });

  // --- ciclo di disegno: gira solo se qualcosa si muove ---
  let raf = 0, inFrame = false, ultimo = performance.now(), tempo = 0, chiuso = false, nascosto = false, lenti = 0;
  const ridotto = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const meteoVivo = () => !!(particelle || nuvole.length) && !ridotto();
  function frame(now) {
    raf = 0; if (chiuso) return; inFrame = true;
    const dt = Math.min(0.1, (now - ultimo) / 1000); ultimo = now; tempo += dt;
    if (volo) {
      volo.k = Math.min(1, volo.k + dt / 1.2); const k = volo.k, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.lerpVectors(volo.c0, volo.c1, e); controls.target.lerpVectors(volo.t0, volo.t1, e);
      if (volo.k >= 1) volo = null;
    }
    const mosso = controls.update();
    const t = controls.target, lx = Math.max(x0, Math.min(-x0, t.x)), lz = Math.max(z0, Math.min(z0 + (nz - 1) * cella, t.z));
    if (lx !== t.x || lz !== t.z) { camera.position.x += lx - t.x; camera.position.z += lz - t.z; t.x = lx; t.z = lz; }
    cielo.position.copy(camera.position);
    zoomScala(); dettaglioAlberi(); det.distanza(camera.position.distanceTo(controls.target), uZoom.value); det.targhe(camera, sel);
    const flusso = sel && sel.k === 'p' && !ridotto();
    if (flusso) sel.o.m.uniforms.uT.value = tempo;
    if (movimento) for (const im of impianti) if (im.stato === 'funziona') posiziona(im, tempo);
    if (meteoVivo()) animaMeteo(dt);
    if (!ridotto()) det.muovi(tempo);
    // se il telefono fatica (sotto 22 immagini al secondo per circa 4 secondi) gli sciatori si dimezzano da soli
    if (det.vivo() && dt > 0.045) { if (++lenti > 80) { lenti = 0; if (det.dimezza() && chiCe) det.aggiorna({ ...chiCe, sel }); } } else if (lenti) lenti--;
    renderer.render(scene, camera);
    inFrame = false;
    if (!nascosto && (movimento || meteoVivo() || volo || mosso || flusso || (det.vivo() && !ridotto()))) raf = requestAnimationFrame(frame);
  }
  // spessore di piste, cavi e seggiole in base alla distanza della camera
  let zUlt = 0;
  function zoomScala(forza) {
    const d = camera.position.distanceTo(controls.target);
    if (!forza && zUlt && Math.abs(d / zUlt - 1) < 0.06) return;
    zUlt = d;
    if (vicino !== d < 3000) { vicino = d < 3000; applicaAspetto(); }
    uZoom.value = Math.min(1.8 * GRANDE, Math.max(0.35, d / 2800));
    zVei = Math.min(2.6, Math.max(0.5, d / 1700));
    for (const im of impianti) { im.cavoZoom(1.3 * Math.min(3 * GRANDE, Math.max(0.14, d / 2000))); posiziona(im, im.tUlt || 0); }
  }
  function richiedi() { if (!raf && !inFrame && !chiuso && !nascosto) { ultimo = performance.now(); raf = requestAnimationFrame(frame); } }
  controls.addEventListener('change', richiedi);
  function sposta() {
    const r = canvas.parentElement.getBoundingClientRect();
    if (sel && r.height > r.width) camera.setViewOffset(r.width, r.height, 0, r.height * 0.2, r.width, r.height); else camera.clearViewOffset();
    camera.updateProjectionMatrix(); richiedi();
  }
  function misura() { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.fov = r.width < r.height ? 58 : 45; sposta(); }
  const ro = new ResizeObserver(misura); ro.observe(canvas.parentElement);
  const vis = () => { nascosto = document.hidden; if (!nascosto) richiedi(); };
  document.addEventListener('visibilitychange', vis);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); chiuso = true; dlg.close(); ripiego('La grafica 3D si è interrotta (memoria del telefono): sotto trovi l\'elenco.'); });
  const timer = setInterval(aggiornaStato, 30000);
  misura(); aggiornaStato();
  ui.pronto();
  {
    const m = /^#3d-(pista|impianto|rifugio)-([a-z0-9-]{1,80})$/.exec(hashIniziale), v = m ? m[2] : null;
    if (v && m[1] === 'pista') { const g = piste.find(x => x.n && slug(x.n) === v); if (g) seleziona({ k: 'p', o: g }, true); }
    if (v && m[1] === 'rifugio') { const r = det.rifugi.find(x => slug(x.nome) === v); if (r) { scheda = 'r'; seleziona({ k: 'r', o: r }, true); } }
    if (v && m[1] === 'impianto') { const n = nomiImp.find(x => slug(x) === v); if (n) { scheda = 'i'; seleziona({ k: 'i', o: n }, true); } }
  }

  return {
    chiudi() {
      chiuso = true; if (raf) cancelAnimationFrame(raf); clearInterval(timer); clearTimeout(timerTocco); ro.disconnect();
      document.removeEventListener('visibilitychange', vis);
      controls.dispose();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      [texNuvola, texSole, texSat, texZona].forEach(t => { if (t) t.dispose(); });
      renderer.dispose();
      ui.svuota();
    }
  };
}

// Profilo altimetrico della pista (canvas: nessuna immagine esterna), in scala reale se ci sta
function disegnaProfilo(pr, colore) {
  const c = document.createElement('canvas'), W = 300, H = 80, dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = W * dpr; c.height = H * dpr; c.className = 'p3d-prof'; c.setAttribute('role', 'img');
  c.setAttribute('aria-label', 'Profilo della pista: quota lungo il percorso');
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  const P = 6, L = pr.dist[pr.dist.length - 1] || 1, zs = pr.cat.map(v => v[2]), zmin = Math.min(...zs), zmax = Math.max(...zs);
  const sx = (W - 2 * P) / L, sz = Math.min(sx, (H - 20) / Math.max(zmax - zmin, 1));
  const px = d => P + d * sx, py = z => H - P - (z - zmin) * sz;
  x.fillStyle = 'rgba(169,112,255,0.2)'; x.beginPath(); x.moveTo(px(0), H - P);
  pr.cat.forEach((v, k) => x.lineTo(px(pr.dist[k]), py(v[2]))); x.lineTo(px(L), H - P); x.fill();
  x.strokeStyle = colore === '#17171c' ? '#ffffff' : colore; x.lineWidth = 2.5; x.beginPath();
  pr.cat.forEach((v, k) => k ? x.lineTo(px(pr.dist[k]), py(v[2])) : x.moveTo(px(0), py(v[2]))); x.stroke();
  x.fillStyle = '#a6a6b0'; x.font = '11px system-ui,-apple-system,sans-serif';
  x.fillText('Profilo' + (sz < sx * 0.99 ? ' (altezze ridotte per stare nel riquadro)' : ' in scala reale'), P, 12);
  return c;
}

function costruisciUI(dlg) {
  const area = dlg.querySelector('.p3d-area');
  area.textContent = '';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const canvas = el('canvas', 'p3d-canvas'); canvas.setAttribute('aria-label', 'Piantina 3D di piste e impianti. Un dito ruota e inclina, due dita spostano e ingrandiscono, doppio tocco centra. Tocca una pista o un impianto per i dettagli.');
  const testa = el('div', 'p3d-testa');
  const tit = el('div'); const h = el('b', 'p3d-titolo', 'PISTE 3D'); const ora = el('div', 'p3d-ora'); const riga = el('div', 'p3d-riga');
  tit.append(h, ora, riga);
  const meteoApri = el('button', 'p3d-btn p3d-wx', '…'); meteoApri.type = 'button'; meteoApri.setAttribute('aria-expanded', 'false');
  testa.append(tit, meteoApri);
  const meteo = el('section', 'p3d-pop'); meteo.hidden = true; meteo.setAttribute('aria-label', 'Meteo');
  const scheda = el('section', 'p3d-scheda'); scheda.hidden = true; scheda.setAttribute('aria-live', 'polite');
  const aiuto = el('div', 'p3d-aiuto', 'Un dito: ruota e inclina · Due dita: sposta e zoom · Doppio tocco: centra');
  const cass = el('nav', 'p3d-cass'); cass.setAttribute('aria-label', 'Piste e impianti');
  const maniglia = el('button', 'p3d-man'); maniglia.type = 'button'; maniglia.setAttribute('aria-label', 'Apri o chiudi l\'elenco');
  const barra = el('div', 'p3d-barra');
  const tabs = el('div', 'p3d-seg'); tabs.setAttribute('role', 'tablist');
  const tabP = el('button', null, 'Piste'), tabI = el('button', null, 'Impianti'), tabR = el('button', null, 'Rifugi'); tabR.hidden = true; [tabP, tabI, tabR].forEach(b => { b.type = 'button'; b.setAttribute('role', 'tab'); });
  tabs.append(tabP, tabI, tabR);
  const solo = el('button', 'p3d-btn', 'Solo aperte'); solo.type = 'button';
  const apri = el('button', 'p3d-btn', 'Elenco ▴'); apri.type = 'button'; apri.setAttribute('aria-expanded', 'false');
  barra.append(tabs, apri);
  const lista = el('div', 'p3d-lista');
  const piede = el('div', 'p3d-barra p3d-piede'); const somma = el('span', 'p3d-somma'); const vista = el('button', 'p3d-btn', 'Vista da valle'); vista.type = 'button';
  const sciatori = el('button', 'p3d-btn', 'Sciatori'); sciatori.type = 'button'; sciatori.title = 'Mostra o nascondi sciatori e gatti delle nevi (decorativi)';
  piede.append(solo, sciatori, vista);
  const crediti = el('div', 'p3d-crediti');
  cass.append(maniglia, barra, lista, somma, piede, crediti);
  const carico = el('div', 'p3d-carico', 'Caricamento della piantina 3D…');
  const mini = el('div', 'p3d-mini');
  area.append(canvas, testa, meteo, scheda, aiuto, mini, cass, carico);
  const cassetto = aperto => { cass.classList.toggle('aperto', aperto); apri.textContent = aperto ? 'Chiudi ▾' : 'Elenco ▴'; apri.setAttribute('aria-expanded', String(aperto)); };
  apri.addEventListener('click', () => cassetto(!cass.classList.contains('aperto')));
  maniglia.addEventListener('click', () => cassetto(!cass.classList.contains('aperto')));
  const ICONA = { sereno: '☀', poco: '⛅', coperto: '☁', nebbia: '🌫', pioggia: '🌧', neve: '❄' };
  return {
    canvas, ora, riga, meteo, meteoApri, scheda, lista, tabP, tabI, tabR, solo, sciatori, somma, vista,
    cassetto,
    conSel: on => { area.classList.toggle('consel', on); },
    nomi: (titolo, dati, foto) => {
      h.textContent = titolo;
      crediti.textContent = dati + (foto ? ' · Foto: ' + foto : '') + ' · Meteo Open-Meteo · Tracciati approssimativi, seggiole ingrandite. Sciatori, gatti delle nevi e auto sono decorativi.';
      mini.textContent = '© OpenStreetMap' + (foto ? ' · foto: vedi Elenco' : '');
    },
    stato: t => { carico.textContent = t; },
    pronto: () => { carico.hidden = true; setTimeout(() => { aiuto.classList.add('via'); }, 5000); },
    meteoBtn: (met, giorno) => { meteoApri.textContent = (met.tipo ? (ICONA[met.tipo] || '') : '–') + (met.t != null ? ' ' + Math.round(met.t) + '°' : '') + (giorno ? '' : ' · notte'); meteoApri.setAttribute('aria-label', 'Meteo: ' + (met.testo || 'non disponibile')); },
    svuota() { area.textContent = ''; const c = document.createElement('div'); c.className = 'p3d-carico'; c.textContent = 'Caricamento della piantina 3D…'; area.append(c); }
  };
}
