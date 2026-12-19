// Piantina 3D delle piste: si carica solo quando si preme "Apri la piantina 3D".
// Dati: 3d/scena.json e 3d/terreno.bin (OpenStreetMap + rilievo EU-DEM, precalcolati), 3d/orari.json (pila.it),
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
  if (!gl2 || !dlg || typeof dlg.showModal !== 'function') { ripiego('Il tuo browser non supporta la grafica 3D (WebGL 2): sotto trovi la piantina 2D e l\'elenco di piste e impianti.'); return; }
  let vista = null;
  btn.addEventListener('click', async () => {
    btn.disabled = true; btn.textContent = 'Caricamento…';
    dlg.showModal();
    try {
      vista = await creaVista(dlg, dir);
    } catch (e) {
      dlg.close();
      ripiego('La piantina 3D non si è caricata (' + (e && e.message ? e.message : 'errore') + '). Sotto trovi la piantina 2D e l\'elenco.');
    }
    btn.disabled = false; btn.textContent = 'Apri la piantina 3D';
  });
  dlg.addEventListener('close', () => { if (vista) { vista.chiudi(); vista = null; } });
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
  return { stato, pisteChiuse: new Set(pc), fonte: str(i.fonte) || 'Skilife', quando: str(i.aggiornatoFonte) || str(i.letto) || 'ora non indicata',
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
  if (prova && WMO.has(+prova[1])) return { tipo: WMO.get(+prova[1]), neve: 5, pioggia: 5, testo: NOMEMETEO[WMO.get(+prova[1])] + ' (simulato)' };
  if (!f || !Number.isInteger(f.codice) || !WMO.has(f.codice)) return { tipo: null, testo: 'previsione non disponibile per quest\'ora' };
  const num = (v, a, b) => Number.isFinite(v) && v >= a && v <= b ? v : null;
  const neve = num(f.neveCm, 0, 300), pioggia = num(f.pioggiaMm, 0, 500);
  const tipo = WMO.get(f.codice);
  let testo = NOMEMETEO[tipo];
  if (tipo === 'neve' && neve != null) testo += `, ${String(Math.round(neve * 10) / 10).replace('.', ',')} cm`;
  if (tipo === 'pioggia' && pioggia != null) testo += `, ${String(Math.round(pioggia * 10) / 10).replace('.', ',')} mm`;
  const ore = typeof f.ore === 'string' ? f.ore.slice(0, 10) : '';
  return { tipo, neve, pioggia, testo: `${testo} (previsione Open-Meteo, ${nome.toLowerCase()} ${ore})` };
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
async function creaVista(dlg, dir) {
  const ok = r => { if (!r.ok) throw new Error('file mancante: ' + r.url.split('/').pop().split('?')[0]); return r; };
  const [T, scena, orari, dati, buf] = await Promise.all([
    import('../vendor/three-0.187.0.js'),
    fetch(dir + 'scena.json').then(ok).then(r => r.json()),
    fetch(dir + 'orari.json').then(ok).then(r => r.json()),
    fetch('data.json?' + Date.now(), { cache: 'no-store' }).then(ok).then(r => r.json()).catch(() => null),
    fetch(dir + 'terreno.bin').then(ok).then(r => r.arrayBuffer())
  ]);
  const ter = scena && scena.terreno;
  if (!ter || !Number.isInteger(ter.nx) || !Number.isInteger(ter.nz) || buf.byteLength !== ter.nx * ter.nz * 2) throw new Error('rilievo non valido');
  if (!Array.isArray(scena.piste) || !Array.isArray(scena.impianti)) throw new Error('scena non valida');

  const { nx, nz, cella, x0, z0 } = ter;
  const dv = new DataView(buf), H = new Float32Array(nx * nz);
  for (let i = 0; i < H.length; i++) H[i] = dv.getUint16(i * 2, true) * ter.scala;
  const quota = (x, z) => {
    let gx = (x - x0) / cella, gz = (z - z0) / cella;
    gx = Math.max(0, Math.min(nx - 1.001, gx)); gz = Math.max(0, Math.min(nz - 1.001, gz));
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * nx + i;
    // stessa interpolazione dei triangoli del terreno (diagonale da (i+1,j) a (i,j+1))
    if (fx + fz <= 1) return H[k] + (H[k + 1] - H[k]) * fx + (H[k + nx] - H[k]) * fz;
    return H[k + nx + 1] + (H[k + nx] - H[k + nx + 1]) * (1 - fx) + (H[k + 1] - H[k + nx + 1]) * (1 - fz);
  };

  const ui = costruisciUI(dlg);
  const canvas = ui.canvas;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(45, 1, 20, 80000);
  const controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 220; controls.maxDistance = 16000;
  controls.screenSpacePanning = false;

  // --- terreno ---
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; pos[k * 3] = x0 + i * cella; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z0 + j * cella;
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let q = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const gTer = new T.BufferGeometry();
  gTer.setAttribute('position', new T.BufferAttribute(pos, 3));
  gTer.setIndex(new T.BufferAttribute(idx, 1));
  gTer.computeVertexNormals();
  const nrm = gTer.attributes.normal.array;
  const C = (h) => new T.Color(h);
  const cNeve = C('#f4f7fc'), cBosco = C('#3f5a48'), cRoccia = C('#8c8790'), cValle = C('#7a786c');
  const tmp = new T.Color();
  for (let k = 0; k < nx * nz; k++) {
    const h = H[k], ny = nrm[k * 3 + 1];
    tmp.copy(cNeve);
    const bosco = Math.max(0, Math.min(1, (2150 - h) / 250)) * Math.max(0, Math.min(1, (ny - 0.72) / 0.12));
    tmp.lerp(cBosco, bosco * 0.45);
    tmp.lerp(cValle, Math.max(0, Math.min(1, (1100 - h) / 400)));
    tmp.lerp(cRoccia, Math.max(0, Math.min(1, (0.78 - ny) / 0.15)) * 0.8);
    col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
  }
  gTer.setAttribute('color', new T.BufferAttribute(col, 3));
  const mTer = new T.MeshLambertMaterial({ vertexColors: true });
  scene.add(new T.Mesh(gTer, mTer));

  // --- piste: nastri sul terreno; chiuse = trasparenti, desaturate, bordi sfumati ---
  const COLORI = { blu: '#2f7bff', rossa: '#ff2d46', nera: '#141418', raccordo: '#c9c9d4' };
  const vs = `attribute float lato; varying float vL; void main(){ vL = lato; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
  const fs = `uniform vec3 uCol; uniform float uOp; uniform float uSoft; uniform float uBordo; uniform float uLum; uniform float uSel; varying float vL;
    void main(){ float d = abs(vL); float a = 1.0 - smoothstep(1.0 - uSoft, 1.0, d);
      vec3 c = mix(uCol, vec3(1.0), step(0.62, d) * uBordo);
      c = mix(c, vec3(1.0, 0.95, 0.4), uSel * 0.55);
      gl_FragColor = vec4(c * uLum, a * uOp); }`;
  const piste = [];
  for (const p of scena.piste) {
    if (!p || !Array.isArray(p.p) || p.p.length < 2) continue;
    const pts = p.p.filter(v => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]));
    if (pts.length < 2) continue;
    const racc = p.colore === 'raccordo' || p.n == null;
    const W = racc ? 18 : 34;
    const P = new Float32Array(pts.length * 6), L = new Float32Array(pts.length * 2), I = [];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const ox = -tz * W / 2, oz = tx * W / 2;
      const xa = pts[k][0] + ox, za = pts[k][1] + oz, xb = pts[k][0] - ox, zb = pts[k][1] - oz;
      P.set([xa, quota(xa, za) + 3, za, xb, quota(xb, zb) + 3, zb], k * 6);
      L[k * 2] = -1; L[k * 2 + 1] = 1;
      if (k) { const s = (k - 1) * 2; I.push(s, s + 1, s + 2, s + 1, s + 3, s + 2); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('lato', new T.BufferAttribute(L, 1)); g.setIndex(I);
    const m = new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
      uniforms: { uCol: { value: C(COLORI[p.colore] || COLORI.raccordo) }, uOp: { value: 1 }, uSoft: { value: 0.15 }, uBordo: { value: 1 }, uLum: { value: 1 }, uSel: { value: 0 } } });
    const mesh = new T.Mesh(g, m); mesh.renderOrder = racc ? 1 : 2;
    scene.add(mesh);
    piste.push({ n: typeof p.n === 'string' ? p.n : null, nome: String(p.nome || '').slice(0, 80), colore: p.colore, racc, mesh, m, pts,
                 len: pts.reduce((s, v, k) => k ? s + Math.hypot(v[0] - pts[k - 1][0], v[1] - pts[k - 1][1]) : 0, 0) });
  }
  // numeri delle piste: sul tratto più lungo di ogni numero
  const etichette = new Map();
  for (const p of piste) if (p.n && (!etichette.has(p.n) || etichette.get(p.n).len < p.len)) etichette.set(p.n, p);
  const sprites = [];
  for (const [n, p] of etichette) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = COLORI[p.colore] || '#888'; x.strokeStyle = '#fff'; x.lineWidth = 6;
    x.beginPath(); x.arc(32, 32, 27, 0, 7); x.fill(); x.stroke();
    x.fillStyle = '#fff'; x.font = `700 ${n.length > 2 ? 22 : 28}px system-ui,-apple-system,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(n, 32, 34);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const sm = new T.SpriteMaterial({ map: tex, sizeAttenuation: false, depthWrite: false, depthTest: false, transparent: true });
    const s = new T.Sprite(sm); s.scale.set(0.034, 0.034, 1); s.renderOrder = 5;
    const mid = p.pts[Math.floor(p.pts.length / 2)];
    s.position.set(mid[0], quota(mid[0], mid[1]) + 30, mid[1]);
    scene.add(s); sprites.push({ n, s, sm });
  }

  // --- impianti ---

  const PASSO = { seggiovia: 60, telecabina: 110, 'tapis roulant': 10 };
  const VEL = { seggiovia: 5, telecabina: 6, funivia: 10, 'tapis roulant': 0.8 };
  const ACCEL = 4; // animazione 4 volte più veloce del reale, altrimenti a distanza non si vede
  const S = 6;     // seggiole e cabine ingrandite 6 volte, altrimenti invisibili
  // altezza del cavo sul terreno: alzata in proporzione alle seggiole ingrandite
  const ALT = { seggiovia: 4.2 * S, telecabina: 5.5 * S, funivia: 7 * S + 15, 'tapis roulant': 0.8 };
  const box_ = (w, h, d, x, y, z) => { const g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
  const asta = box_(0.12, 3, 0.12, 0, -1.5, 0);
  const GEO = {
    seggiovia: T.mergeGeometries([asta, box_(2.4, 0.25, 0.9, 0, -3.1, 0), box_(2.4, 1.0, 0.15, 0, -2.6, -0.45)]).scale(S, S, S),
    telecabina: T.mergeGeometries([asta, box_(2.0, 2.2, 2.0, 0, -4.1, 0)]).scale(S, S, S),
    funivia: T.mergeGeometries([box_(0.2, 4, 0.2, 0, -2, 0), box_(3.5, 3, 6.5, 0, -5.5, 0)]).scale(S, S, S),
    'tapis roulant': box_(1.2, 0.5, 1.2, 0, 0.25, 0)
  };
  const geoPilone = new T.BoxGeometry(1.2 * S, 1, 1.2 * S); geoPilone.translate(0, 0.5, 0);
  const geoStaz = new T.BoxGeometry(12 * S / 2, 7 * S / 2, 20 * S / 2); geoStaz.translate(0, 7 * S / 4, 0);
  const VIOLA = C('#b98cff');
  const orariMap = new Map();
  const stag = orari && orari.stagione;
  for (const o of (Array.isArray(orari && orari.impianti) ? orari.impianti : [])) if (o && typeof o.nome === 'string' && finestreOk(o.orari)) orariMap.set(o.nome, o);
  const impianti = [];
  const dummy = new T.Object3D();
  for (const im of scena.impianti) {
    if (!im || !Array.isArray(im.p) || im.p.length < 2 || !ALT[im.tipo]) continue;
    const tipo = im.tipo, hp = ALT[tipo];
    const pts = im.p.map(v => new T.Vector3(v[0], quota(v[0], v[1]) + hp, v[1]));
    const off = tipo === 'tapis roulant' ? 0.9 : tipo === 'funivia' ? 9 : 6;
    const linea = (seg) => pts.map((p, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      const t = new T.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
      return new T.Vector3(p.x - t.z * off * seg, p.y, p.z + t.x * off * seg);
    });
    const su = linea(1), giu = linea(-1).reverse();
    const giro = su.concat(giu);
    const cum = [0]; for (let k = 1; k < giro.length; k++) cum.push(cum[k - 1] + giro[k].distanceTo(giro[k - 1]));
    const lun = cum[cum.length - 1];
    const mLinea = new T.LineBasicMaterial({ color: VIOLA, transparent: true });
    const cavo = new T.LineSegments(new T.BufferGeometry().setFromPoints(giro.flatMap((p, k) => k && k !== su.length ? [giro[k - 1], p] : [])), mLinea);
    scene.add(cavo);
    const mVei = new T.MeshLambertMaterial({ color: VIOLA, transparent: true });
    let n = tipo === 'funivia' ? 2 : Math.max(2, Math.floor(lun / PASSO[tipo]));
    const vei = new T.InstancedMesh(GEO[tipo], mVei, n);
    scene.add(vei);
    const mStr = new T.MeshLambertMaterial({ color: C('#d9d9e3'), transparent: true });
    const piloni = pts.slice(1, -1);
    let pil = null;
    if (piloni.length && tipo !== 'tapis roulant') {
      pil = new T.InstancedMesh(geoPilone, mStr, piloni.length);
      piloni.forEach((p, k) => { const g = quota(p.x, p.z); dummy.position.set(p.x, g, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, p.y - g, 1); dummy.updateMatrix(); pil.setMatrixAt(k, dummy.matrix); });
      scene.add(pil);
    }
    let staz = null;
    if (tipo !== 'tapis roulant') {
      staz = new T.InstancedMesh(geoStaz, mStr, 2);
      [pts[0], pts[pts.length - 1]].forEach((p, k) => {
        const q2 = pts[k ? pts.length - 2 : 1];
        dummy.position.set(p.x, quota(p.x, p.z), p.z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, Math.atan2(q2.x - p.x, q2.z - p.z), 0); dummy.updateMatrix(); staz.setMatrixAt(k, dummy.matrix);
      });
      scene.add(staz);
    }
    const o = orariMap.get(im.nome) || null;
    impianti.push({ nome: String(im.nome).slice(0, 80), tipo, posti: Number.isInteger(im.posti) ? im.posti : null, giro, cum, lun, nSu: su.length, n, vei, mVei, mLinea, mStr, pts, orario: o,
      fase: Math.random() * lun, centro: pts[Math.floor(pts.length / 2)] });
  }
  const puntoA = (im, s) => {
    s = ((s % im.lun) + im.lun) % im.lun;
    let k = 1; while (k < im.cum.length - 1 && im.cum[k] < s) k++;
    const a = im.giro[k - 1], b = im.giro[k], f = (s - im.cum[k - 1]) / ((im.cum[k] - im.cum[k - 1]) || 1);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, r: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  const posiziona = (im, t) => {
    if (im.tipo === 'funivia') {
      const mezzo = im.cum[im.nSu - 1], T_ = mezzo / VEL.funivia / ACCEL;
      const f = 0.5 - 0.5 * Math.cos(Math.PI * (((t / T_) % 2) < 1 ? (t / T_) % 1 : 1 - (t / T_) % 1));
      [f * mezzo, mezzo + (im.lun - mezzo) * f].forEach((s, k) => { const p = puntoA(im, s); dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.r, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.vei.setMatrixAt(k, dummy.matrix); });
    } else {
      const v = VEL[im.tipo] * ACCEL;
      for (let k = 0; k < im.n; k++) { const p = puntoA(im, im.fase + k * im.lun / im.n + v * t); dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.r, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.vei.setMatrixAt(k, dummy.matrix); }
    }
    im.vei.instanceMatrix.needsUpdate = true;
  };
  impianti.forEach(im => posiziona(im, 0));

  // --- luci, cielo, meteo ---
  const hemi = new T.HemisphereLight(0xf2f6ff, 0x5a5a66, 1.0); scene.add(hemi);
  const luce = new T.DirectionalLight(0xffffff, 2.0); scene.add(luce); scene.add(luce.target);
  const meteoGr = new T.Group(); scene.add(meteoGr);
  const tex = (fn, w = 128) => { const c = document.createElement('canvas'); c.width = c.height = w; fn(c.getContext('2d'), w); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  const texNuvola = tex((x, w) => { for (let k = 0; k < 7; k++) { const cx = w * (0.25 + 0.5 * Math.random()), cy = w * (0.4 + 0.2 * Math.random()), r = w * (0.18 + 0.12 * Math.random()); const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); } });
  const texSole = tex((x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.18, 'rgba(255,220,140,1)'); g.addColorStop(0.3, 'rgba(255,200,90,0.35)'); g.addColorStop(1, 'rgba(255,190,80,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  let particelle = null, nuvole = [], solSprite = null, stelle = null;
  const AREA = 7000, ALTO = 2600;
  function pulisciMeteo() {
    for (const o of [...meteoGr.children]) { meteoGr.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }
    particelle = null; nuvole = []; solSprite = null; stelle = null;
  }
  function preparaMeteo(met, giorno, sunDir) {
    pulisciMeteo();
    const tipo = met.tipo;
    const coperto = tipo === 'coperto' || tipo === 'nebbia' || tipo === 'pioggia' || tipo === 'neve';
    if (tipo === 'poco' || coperto) {
      const nN = tipo === 'poco' ? 7 : 22;
      for (let k = 0; k < nN; k++) {
        const m = new T.SpriteMaterial({ map: texNuvola, transparent: true, depthWrite: false, opacity: coperto ? 0.55 : 0.4, color: giorno ? (coperto ? 0xb8bcc6 : 0xffffff) : 0x3a3d48 });
        const s = new T.Sprite(m); const sz = 1800 + Math.random() * 2200; s.scale.set(sz, sz * 0.55, 1);
        s.position.set((Math.random() - 0.5) * AREA, (tipo === 'nebbia' ? 2000 : 3100) + Math.random() * 500, (Math.random() - 0.5) * AREA);
        s.userData.v = 8 + Math.random() * 10; meteoGr.add(s); nuvole.push(s);
      }
    }
    if (giorno && (tipo === 'sereno' || tipo === 'poco')) {
      solSprite = new T.Sprite(new T.SpriteMaterial({ map: texSole, transparent: true, depthWrite: false, fog: false }));
      solSprite.scale.set(9000, 9000, 1); solSprite.position.copy(sunDir).multiplyScalar(45000); meteoGr.add(solSprite);
    }
    if (!giorno && (tipo === 'sereno' || tipo === 'poco' || tipo === null)) {
      const n = 900, p = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, e = Math.asin(Math.random() * 0.95 + 0.05); p.set([Math.cos(a) * Math.cos(e) * 50000, Math.sin(e) * 50000, Math.sin(a) * Math.cos(e) * 50000], k * 3); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
      stelle = new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.8 }));
      meteoGr.add(stelle);
    }
    if (tipo === 'neve' || tipo === 'pioggia') {
      const quant = tipo === 'neve' ? (met.neve ?? 2) : (met.pioggia ?? 2);
      const n = Math.round(Math.max(400, Math.min(1800, 400 + quant * 160)));
      if (tipo === 'neve') {
        const p = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) p.set([(Math.random() - 0.5) * AREA, Math.random() * ALTO, (Math.random() - 0.5) * AREA], k * 3);
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
        particelle = new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false }));
      } else {
        const p = new Float32Array(n * 6);
        for (let k = 0; k < n; k++) { const x = (Math.random() - 0.5) * AREA, y = Math.random() * ALTO, z = (Math.random() - 0.5) * AREA; p.set([x, y, z, x + 6, y - 60, z], k * 6); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
        particelle = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0x9ec5ff, transparent: true, opacity: 0.6, depthWrite: false }));
      }
      particelle.userData.tipo = tipo; meteoGr.add(particelle);
    }
  }
  function animaMeteo(dt) {
    const c = controls.target;
    for (const s of nuvole) { s.position.x += s.userData.v * dt * ACCEL; if (s.position.x - c.x > AREA / 2) s.position.x -= AREA; }
    if (particelle) {
      const a = particelle.geometry.attributes.position, p = a.array, neve = particelle.userData.tipo === 'neve';
      const vy = (neve ? 1.2 : 9) * 40 * dt, base = c.y - 600, step = neve ? 3 : 6;
      for (let k = 0; k < p.length; k += step) {
        p[k + 1] -= vy; if (neve) p[k] += Math.sin((p[k + 1] + k) * 0.01) * dt * 20;
        if (!neve) p[k + 4] -= vy;
        if (p[k + 1] < base) { const nx_ = c.x + (Math.random() - 0.5) * AREA, nz_ = c.z + (Math.random() - 0.5) * AREA, ny_ = base + ALTO;
          p[k] = nx_; p[k + 1] = ny_; p[k + 2] = nz_; if (!neve) { p[k + 3] = nx_ + 6; p[k + 4] = ny_ - 60; p[k + 5] = nz_; } }
      }
      a.needsUpdate = true;
    }
  }

  // --- stato: orari, fonte, giorno/notte ---
  const imp = leggiImpianti(dati);
  let movimento = false, statoT = null;
  function aggiornaStato() {
    const t = adesso(); statoT = t;
    const inStagione = !stag || (t.data >= stag.dal && t.data <= stag.al);
    const datoOggi = !!(imp && imp.giorno === t.data && !imp.vecchio);
    const sd = sole(new Date(), 45.67, 7.31);
    // con ?ora=... il sole segue l'ora simulata
    let el = sd.el, az = sd.az;
    if (/[?&]ora=/.test(location.search)) { const d = new Date(); const fake = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Math.floor(t.min / 60) - 1, t.min % 60)); const s2 = sole(fake, 45.67, 7.31); el = s2.el; az = s2.az; }
    const giorno = el > -0.035;
    const sunDir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.max(Math.sin(el), 0.05), -Math.cos(az) * Math.cos(el)).normalize();
    // luce sul rilievo: direzione del sole ma mai troppo radente, altrimenti i versanti nord di Pila sono tutti in ombra
    const luceDir = new T.Vector3(sunDir.x, 0, sunDir.z).normalize().multiplyScalar(Math.cos(0.75)).setY(Math.sin(0.75));
    const met = dati ? meteoAdesso(dati, t) : { tipo: null, testo: 'previsione non disponibile' };
    const coperto = met.tipo && met.tipo !== 'sereno' && met.tipo !== 'poco';
    const lumGiorno = Math.max(0, Math.min(1, (el + 0.035) / 0.2));
    luce.position.copy(controls.target).addScaledVector(giorno ? luceDir : new T.Vector3(0.3, 0.8, -0.5).normalize(), 10000); luce.target.position.copy(controls.target);
    luce.intensity = giorno ? (coperto ? 0.6 : 1.8) * (0.35 + 0.65 * lumGiorno) : 0.25;
    luce.color.set(giorno ? 0xfff4e6 : 0x8aa0ff);
    hemi.intensity = giorno ? (coperto ? 1.9 : 1.7) * (0.4 + 0.6 * lumGiorno) : 0.18;
    scene.background = C(giorno ? (coperto ? '#2b2d35' : '#17315c') : '#000000');
    preparaMeteo(met, giorno, sunDir);
    const lum = giorno ? 1 : 0.55;

    movimento = false;
    const funz = new Set(); let primo = Infinity;
    for (const im of impianti) {
      const src = imp ? (imp.stato.get(im.nome) || null) : null;
      let fin = im.orario ? im.orario.orari : null;
      if (im.orario && finestreOk(im.orario.orariMarVen) && t.gs >= 2 && t.gs <= 5) fin = im.orario.orariMarVen;
      const inOrario = !!fin && inStagione && dentro(fin, t.min);
      if (fin) for (const w of fin) { const a = hm(w[0]); if (a > t.min && a < primo) primo = a; }
      let stato;
      if (!fin) stato = 'nd';
      else if (!inOrario) stato = 'fermo';
      else if (!src) stato = 'nd';
      else if (src === 'chiuso') stato = 'chiuso';
      else if (!datoOggi) stato = 'incerto';
      else stato = 'funziona';
      im.stato = stato; im.src = src; im.fin = fin; im.inOrario = inOrario;
      const vivo = stato === 'funziona';
      if (vivo) { funz.add(im.nome); movimento = true; }
      const op = vivo ? 1 : stato === 'incerto' ? 0.6 : 0.22;
      const colV = vivo || stato === 'incerto' ? VIOLA : C('#8b8b98');
      im.mVei.opacity = op; im.mVei.color.copy(colV); im.mVei.depthWrite = op > 0.5;
      im.mLinea.opacity = vivo ? 0.95 : stato === 'incerto' ? 0.6 : 0.25; im.mLinea.color.copy(colV);
      im.mStr.opacity = vivo || stato === 'incerto' ? 1 : 0.35; im.mStr.depthWrite = im.mStr.opacity > 0.5;
    }
    const pOr = orari && orari.piste && finestreOk(orari.piste.orari) ? orari.piste : null;
    let nAperte = 0;
    for (const p of piste) {
      let fin = pOr ? pOr.orari : null;
      if (pOr && p.n && pOr.eccezioni && Object.prototype.hasOwnProperty.call(pOr.eccezioni, p.n) && finestreOk(pOr.eccezioni[p.n])) fin = pOr.eccezioni[p.n];
      const inOrario = !!fin && inStagione && dentro(fin, t.min);
      let stato;
      if (p.racc) stato = inOrario ? 'raccordo' : 'fermo';
      else if (!fin) stato = 'nd';
      else if (!inOrario) stato = 'fermo';
      else if (!imp) stato = 'nd';
      else if (imp.pisteChiuse.has(p.nome)) stato = 'chiusa';
      else if (!datoOggi) stato = 'incerto';
      else stato = 'aperta';
      p.stato = stato; p.fin = fin; p.src = p.racc || !imp ? null : imp.pisteChiuse.has(p.nome) ? 'chiusa' : 'aperta';
      const aperta = stato === 'aperta' || stato === 'raccordo';
      const u = p.m.uniforms;
      u.uOp.value = aperta ? (p.racc ? 0.75 : 1) : stato === 'incerto' ? 0.7 : 0.28;
      u.uSoft.value = aperta || stato === 'incerto' ? 0.15 : 0.95;
      u.uBordo.value = aperta && !p.racc ? 1 : 0;
      u.uLum.value = lum;
      const base = C(COLORI[p.colore] || COLORI.raccordo);
      if (!aperta && stato !== 'incerto') { const gr = (base.r + base.g + base.b) / 3; base.lerp(new T.Color(gr, gr, gr), 0.6); }
      u.uCol.value.copy(base);
    }
    for (const { n, sm } of sprites) {
      const pp = piste.filter(p => p.n === n);
      const aperta = pp.some(p => p.stato === 'aperta');
      sm.opacity = aperta ? 1 : pp.some(p => p.stato === 'incerto') ? 0.7 : 0.35;
      if (aperta) nAperte++;
    }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) movimento = false;
    // testo in alto
    const fonte = imp ? `${imp.fonte}, dato ${imp.quando}${datoOggi ? '' : ' (non di oggi)'}` : 'stato impianti non disponibile';
    let riga;
    if (!inStagione) riga = 'Fuori stagione: impianti fermi.';
    else if (funz.size) riga = `In funzione adesso: ${funz.size} impianti su ${new Set(impianti.map(im => im.nome)).size} disegnati · piste aperte: ${nAperte} su ${sprites.length} numerate.`;
    else if (impianti.some(im => im.stato === 'incerto')) riga = 'Impianti in orario ma stato di oggi non ancora disponibile: fermi in attesa del dato.';
    else riga = primo < Infinity ? `Impianti fermi: fuori orario. Primo impianto alle ${Math.floor(primo / 60)}.${String(primo % 60).padStart(2, '0')}.` : 'Impianti fermi: fuori orario (riaprono domattina).';
    ui.ora.textContent = 'Ore ' + t.testo;
    ui.riga.textContent = riga;
    ui.fonte.textContent = 'Stato: ' + fonte + ' · Orari: ' + (orari && orari.fonte ? orari.fonte + ', verificati il ' + orari.verificato : 'n.d.');
    ui.meteo.textContent = 'Meteo: ' + met.testo + (giorno ? '' : ' · notte');
    riempiElenco();
    if (sel) mostraScheda(sel);
    richiedi();
  }

  // --- elenco aperti/chiusi dentro la piantina ---
  const etStato = { funziona: 'in funzione', fermo: 'fermo, fuori orario', chiuso: 'chiuso', nd: 'stato non disponibile', incerto: 'aperto per la fonte, dato non di oggi',
                    aperta: 'aperta', chiusa: 'chiusa', raccordo: 'collegamento' };
  function riga(lista, testo, stato, fn) {
    const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
    const pal = document.createElement('i'); pal.className = 'p3d-dot p3d-' + stato; b.append(pal, document.createTextNode(testo));
    b.addEventListener('click', fn); li.append(b); lista.append(li);
  }
  function riempiElenco() {
    const L = ui.elenco; L.textContent = '';
    const sez = (titolo, voci, vuoto) => { const h = document.createElement('h4'); h.textContent = titolo; L.append(h); const ul = document.createElement('ul'); L.append(ul); if (!voci.length) { const li = document.createElement('li'); li.className = 'mute'; li.textContent = vuoto; ul.append(li); } voci.forEach(v => riga(ul, v.t, v.s, v.f)); };
    const ordImp = [...impianti].filter((im, k, a) => a.findIndex(x => x.nome === im.nome) === k);
    const tutte = new Map(); for (const p of piste) if (p.n && !tutte.has(p.n)) tutte.set(p.n, p);
    const pisteOrd = [...tutte.values()].sort((a, b) => parseInt(a.n) - parseInt(b.n) || a.n.localeCompare(b.n));
    const vImp = im => ({ t: im.nome + ' · ' + etStato[im.stato], s: im.stato, f: () => seleziona({ k: 'i', o: im }, true) });
    const vPis = p => ({ t: p.n + ' ' + p.nome + ' · ' + etStato[p.stato], s: p.stato, f: () => seleziona({ k: 'p', o: p }, true) });
    const impAp = im => im.src === 'aperto', pisAp = p => p.src === 'aperta';
    sez('Impianti aperti oggi (secondo la fonte)', ordImp.filter(impAp).map(vImp), 'Nessuno');
    sez('Piste aperte oggi (secondo la fonte)', pisteOrd.filter(pisAp).map(vPis), 'Nessuna');
    sez('Impianti chiusi o senza dato', ordImp.filter(im => !impAp(im)).map(vImp), 'Nessuno');
    sez('Piste chiuse o senza dato', pisteOrd.filter(p => !pisAp(p)).map(vPis), 'Nessuna');
    const nota = document.createElement('p'); nota.className = 'mute';
    nota.textContent = 'Fun Park Chacard e Fun Slope non sono disegnati (mancano su OpenStreetMap). "Fermo, fuori orario" = aperto oggi per la fonte, ma adesso fuori dal suo orario.';
    L.append(nota);
  }

  // --- selezione ---
  let sel = null;
  function seleziona(s, vola) {
    if (sel && sel.k === 'p') piste.filter(p => p.n && p.n === sel.o.n || p === sel.o).forEach(p => p.m.uniforms.uSel.value = 0);
    if (sel && sel.k === 'i') sel.o.mLinea.color.copy(sel.o.stato === 'funziona' || sel.o.stato === 'incerto' ? VIOLA : C('#8b8b98'));
    sel = s;
    if (!s) { ui.scheda.hidden = true; richiedi(); return; }
    let centro;
    if (s.k === 'p') { const pp = piste.filter(p => (p.n && p.n === s.o.n) || p === s.o); pp.forEach(p => p.m.uniforms.uSel.value = 1); const m = s.o.pts[Math.floor(s.o.pts.length / 2)]; centro = new T.Vector3(m[0], quota(m[0], m[1]), m[1]); }
    else { s.o.mLinea.color.set(0xffffff); centro = s.o.centro.clone(); }
    mostraScheda(s);
    if (vola) { volo = { da: controls.target.clone(), a: centro, t: 0 }; ui.pannello.hidden = true; ui.btnElenco.setAttribute('aria-expanded', 'false'); }
    richiedi();
  }
  function mostraScheda(s) {
    const S_ = ui.scheda; S_.textContent = ''; S_.hidden = false;
    const h = document.createElement('h3'); const righe = [];
    if (s.k === 'p') {
      const p = s.o; h.textContent = (p.n ? p.n + ' · ' : '') + p.nome;
      righe.push(p.racc ? 'Collegamento tra piste (stato non indicato dalla fonte)' : 'Pista ' + p.colore);
      righe.push('Adesso: ' + etStato[p.stato]);
      if (!p.racc && imp) righe.push('Per la fonte (' + imp.fonte + ', ' + imp.quando + '): ' + (imp.pisteChiuse.has(p.nome) ? 'chiusa' : 'aperta'));
      if (p.fin) righe.push('Orario (ricavato da pila.it): ' + testoFin(p.fin));
    } else {
      const im = s.o; h.textContent = im.nome;
      righe.push(im.tipo.charAt(0).toUpperCase() + im.tipo.slice(1) + (im.posti ? ' · ' + im.posti + ' posti' : ''));
      righe.push('Adesso: ' + etStato[im.stato]);
      righe.push('Per la fonte (' + (imp ? imp.fonte + ', ' + imp.quando : 'n.d.') + '): ' + (im.src || 'non indicato'));
      righe.push(im.fin ? 'Orario pila.it: ' + testoFin(im.fin) + (im.orario.ipotesi ? ' (ipotesi)' : '') : 'Orario non disponibile');
      if (im.orario && typeof im.orario.nota === 'string') righe.push(im.orario.nota.slice(0, 200));
    }
    const x = document.createElement('button'); x.type = 'button'; x.className = 'p3d-x'; x.textContent = '×'; x.setAttribute('aria-label', 'Chiudi scheda'); x.addEventListener('click', () => seleziona(null));
    S_.append(x, h); righe.forEach(r => { const p = document.createElement('p'); p.textContent = r; S_.append(p); });
  }
  // tocco: cerca la pista o l'impianto più vicino sullo schermo
  const v3 = new T.Vector3();
  function tocca(cx, cy) {
    const r = canvas.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
    const scr = (X, Y, Z) => { v3.set(X, Y, Z).project(camera); if (v3.z > 1) return Infinity; return Math.hypot((v3.x + 1) / 2 * r.width - x, (1 - v3.y) / 2 * r.height - y); };
    let best = null, bd = 26;
    for (const im of impianti) for (let k = 0; k < im.pts.length - 1; k++) for (let f = 0; f <= 1; f += 0.125) {
      const a = im.pts[k], b = im.pts[k + 1]; const d = scr(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f) - 6;
      if (d < bd) { bd = d; best = { k: 'i', o: im }; }
    }
    for (const p of piste) for (let k = 0; k < p.pts.length; k += 2) { const v = p.pts[k]; const d = scr(v[0], quota(v[0], v[1]) + 3, v[1]) + (p.racc ? 6 : 0); if (d < bd) { bd = d; best = { k: 'p', o: p }; } }
    seleziona(best, false);
  }
  let giu = null;
  canvas.addEventListener('pointerdown', e => { giu = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', e => { if (giu && Math.hypot(e.clientX - giu.x, e.clientY - giu.y) < 7 && performance.now() - giu.t < 600) tocca(e.clientX, e.clientY); giu = null; });

  // --- camera iniziale: da Aosta verso le piste (guardando a sud) ---
  let mnx = Infinity, mxx = -Infinity, mnz = Infinity, mxz = -Infinity;
  for (const p of piste) for (const v of p.pts) { mnx = Math.min(mnx, v[0]); mxx = Math.max(mxx, v[0]); mnz = Math.min(mnz, v[1]); mxz = Math.max(mxz, v[1]); }
  const cx = (mnx + mxx) / 2, cz = (mnz + mxz) / 2;
  controls.target.set(cx, quota(cx, cz), cz);
  camera.position.set(cx + 600, quota(cx, cz) + 4200, cz - 6200);
  controls.update();
  const limita = () => { const t = controls.target; t.x = Math.max(x0, Math.min(-x0, t.x)); t.z = Math.max(z0, Math.min(-z0, t.z)); };

  // --- ciclo di disegno: gira solo se qualcosa si muove, altrimenti un fotogramma per cambio ---
  let raf = 0, inFrame = false, ultimo = performance.now(), tempo = 0, volo = null, chiuso = false, nascosto = false;
  const meteoVivo = () => !!(particelle || nuvole.length) && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function frame(now) {
    raf = 0; if (chiuso) return; inFrame = true;
    const dt = Math.min(0.1, (now - ultimo) / 1000); ultimo = now; tempo += dt;
    if (volo) {
      volo.t = Math.min(1, volo.t + dt / 0.9); const f = volo.t * volo.t * (3 - 2 * volo.t);
      const nuovo = volo.da.clone().lerp(volo.a, f), dlt = nuovo.clone().sub(controls.target);
      controls.target.copy(nuovo); camera.position.add(dlt);
      if (volo.t >= 1) { volo = null; const dist = camera.position.distanceTo(controls.target); if (dist > 4500) camera.position.lerp(controls.target, 1 - 4500 / dist); }
    }
    const mosso = controls.update();
    limita();
    if (movimento) for (const im of impianti) if (im.stato === 'funziona') posiziona(im, tempo);
    if (meteoVivo()) animaMeteo(dt);
    renderer.render(scene, camera);
    inFrame = false;
    if (!nascosto && (movimento || meteoVivo() || volo || mosso)) raf = requestAnimationFrame(frame);
  }
  function richiedi() { if (!raf && !inFrame && !chiuso && !nascosto) { ultimo = performance.now(); raf = requestAnimationFrame(frame); } }
  controls.addEventListener('change', richiedi);
  function misura() { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); richiedi(); }
  const ro = new ResizeObserver(misura); ro.observe(canvas.parentElement);
  const vis = () => { nascosto = document.hidden; if (!nascosto) richiedi(); };
  document.addEventListener('visibilitychange', vis);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); chiuso = true; dlg.close(); ripiego('La grafica 3D si è interrotta (memoria del telefono): sotto trovi la piantina 2D e l\'elenco.'); });
  ui.btnElenco.addEventListener('click', () => { const ap = ui.pannello.hidden; ui.pannello.hidden = !ap; ui.btnElenco.setAttribute('aria-expanded', String(ap)); });
  ui.btnVista.addEventListener('click', () => { seleziona(null); volo = null; controls.target.set(cx, quota(cx, cz), cz); camera.position.set(cx + 600, quota(cx, cz) + 4200, cz - 6200); controls.update(); richiedi(); });
  const timer = setInterval(aggiornaStato, 30000);
  misura(); aggiornaStato();
  ui.carico.hidden = true;

  return {
    chiudi() {
      chiuso = true; if (raf) cancelAnimationFrame(raf); clearInterval(timer); ro.disconnect();
      document.removeEventListener('visibilitychange', vis);
      controls.dispose();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      [texNuvola, texSole].forEach(t => t.dispose());
      renderer.dispose();
      ui.svuota();
    },
    // per i test: congela l'animazione e disegna un fotogramma a un tempo dato
    _foto(t) { tempo = t; for (const im of impianti) if (im.stato === 'funziona') posiziona(im, t); renderer.render(scene, camera); }
  };
}

function costruisciUI(dlg) {
  const area = dlg.querySelector('.p3d-area');
  area.textContent = '';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
  const canvas = el('canvas', 'p3d-canvas'); canvas.setAttribute('aria-label', 'Piantina 3D di piste e impianti. Trascina per ruotare, pizzica per ingrandire, tocca una pista o un impianto per i dettagli.');
  const hud = el('div', 'p3d-hud');
  const ora = el('b', 'p3d-ora'), riga = el('div'), meteo = el('div'), fonte = el('div', 'p3d-fonte');
  hud.append(ora, riga, meteo, fonte);
  const bar = el('div', 'p3d-bar');
  const btnElenco = el('button', 'p3d-btn', 'Aperti e chiusi'); btnElenco.type = 'button'; btnElenco.setAttribute('aria-expanded', 'false');
  const btnVista = el('button', 'p3d-btn', 'Vista iniziale'); btnVista.type = 'button';
  bar.append(btnElenco, btnVista);
  const pannello = el('div', 'p3d-pannello'); pannello.hidden = true;
  const elenco = el('div'); pannello.append(elenco);
  const scheda = el('div', 'p3d-scheda'); scheda.hidden = true; scheda.setAttribute('aria-live', 'polite');
  const leg = el('div', 'p3d-leg');
  leg.textContent = 'Nitide = aperte/in funzione · sbiadite = chiuse o fuori orario · © OpenStreetMap contributors (ODbL) · Rilievo: Copernicus EU-DEM (AWS Terrain Tiles) · Tracciati approssimativi, seggiole ingrandite.';
  const carico = el('div', 'p3d-carico', 'Caricamento della piantina 3D…');
  area.append(canvas, hud, bar, pannello, scheda, leg, carico);
  return { canvas, ora, riga, meteo, fonte, btnElenco, btnVista, pannello, elenco, scheda, carico, svuota() { area.textContent = ''; } };
}
