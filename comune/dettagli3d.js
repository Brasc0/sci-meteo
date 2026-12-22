// Dettagli della piantina 3D: rifugi, edifici, laghi, parcheggi, cannoni, paletti, sciatori e gatti delle nevi.
// Posizioni vere da 3d/dettagli.json. Sciatori, gatti e auto sono decorativi: non contano persone o mezzi reali.
const MAX_SCIATORI = 200;   // abbassare questo numero per alleggerire
const PASSO_SCIATORI = 60;  // uno sciatore ogni tot metri di pista aperta
const N_GATTI = 5;
const GIACCHE = ['#e23b2e', '#1f77d0', '#f2b21b', '#17a673', '#e8590c', '#8e44c9', '#e64980', '#12b5cb', '#f1f3f5'];
const AUTO = ['#e9ecef', '#adb5bd', '#343a40', '#8c2f2a', '#28527a', '#d8dadd', '#5b636b'];

// indirizzo del sito di un locale: solo https, senza credenziali
const sitoSicuro = v => { try { const u = new URL(String(v)); return u.protocol === 'https:' && !u.username && String(v).length < 300 ? u.href : null; } catch (e) { return null; } };
const num = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
const punto = v => Array.isArray(v) && num(v[0], -2e4, 2e4) && num(v[1], -2e4, 2e4);
const poligoni = (l, max) => (Array.isArray(l) ? l : []).filter(o => o && Array.isArray(o.p) && o.p.length >= 3 && o.p.length <= 600 && o.p.every(punto)).slice(0, max);
const testo = (v, n) => typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null;

const dentroPoli = (p, x, z) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };

// dove NON disegnare alberi: laghi, parcheggi ed edifici, con 4 m di margine
export function occupato(grezzo) {
  const d = grezzo && typeof grezzo === 'object' ? grezzo : {}, M = 4;
  const l = [...poligoni(d.laghi, 60), ...poligoni(d.parcheggi, 80), ...poligoni(d.edifici, 900), ...poligoni([{ p: d.stellaDiPila }], 1)].map(({ p }) => { const X = p.map(q => q[0]), Z = p.map(q => q[1]); return [Math.min(...X) - M, Math.max(...X) + M, Math.min(...Z) - M, Math.max(...Z) + M, p]; });
  return (x, z) => l.some(([a, b, c, e, p]) => x > a && x < b && z > c && z < e && [[0, 0], [M, 0], [-M, 0], [0, M], [0, -M]].some(([i, j]) => dentroPoli(p, x + i, z + j)));
}

export function creaDettagli({ T, C, scene, quota, piste, FORME, etichetta, colori, dati, grezzo }) {
  const d = grezzo && typeof grezzo === 'object' ? grezzo : {};
  const gr = new T.Group(), vicini = new T.Group(); scene.add(gr); gr.add(vicini); // "vicini": cose piccole, disegnate solo da vicino
  const lam = () => new T.MeshLambertMaterial({ vertexColors: true });
  const o = new T.Object3D(), caso = k => { const x = Math.sin(k * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

  // --- triangolazione di un poligono semplice (taglio delle orecchie) ---
  function triangola(p) {
    const area = p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
    const ix = p.map((_, i) => i), out = []; if (area < 0) ix.reverse();
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let giri = 0;
    while (ix.length > 3 && giri++ < 4000) {
      let ok = false;
      for (let i = 0; i < ix.length; i++) {
        const ia = ix[(i + ix.length - 1) % ix.length], ib = ix[i], ic = ix[(i + 1) % ix.length], a = p[ia], b = p[ib], c = p[ic];
        if (cr(a, b, c) <= 1e-9) continue;
        if (ix.some(k => k !== ia && k !== ib && k !== ic && cr(a, b, p[k]) >= 0 && cr(b, c, p[k]) >= 0 && cr(c, a, p[k]) >= 0)) continue;
        out.push([a, b, c]); ix.splice(i, 1); ok = true; break;
      }
      if (!ok) break;
    }
    if (ix.length === 3) out.push(ix.map(i => p[i]));
    return out;
  }
  // superficie appoggiata sul terreno: triangoli suddivisi finché seguono il pendio
  function telo(p, alza, col, piatto) {
    const v = [], c = [], k = C(col);
    const yf = piatto ? Math.min(...p.map(q => quota(q[0], q[1]))) : 0;
    const met = (a, b, e, n) => {
      const L = [[a, b], [b, e], [e, a]].map(([m, q]) => Math.hypot(m[0] - q[0], m[1] - q[1])), i = L.indexOf(Math.max(...L));
      if (n < 9 && L[i] > 14) { const t = [a, b, e], A = t[i], B = t[(i + 1) % 3], D = t[(i + 2) % 3], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; met(A, M, D, n + 1); met(M, B, D, n + 1); return; }
      for (const q of [a, e, b]) { v.push(q[0], Math.max(piatto ? yf : -1e9, quota(q[0], q[1])) + alza, q[1]); c.push(k.r, k.g, k.b); }
    };
    triangola(p).forEach(t => met(t[0], t[1], t[2], 0));
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
  }

  // --- laghi (d'inverno ghiacciati) e parcheggi ---
  const laghi = poligoni(d.laghi, 60), parcheggi = poligoni(d.parcheggi, 80), edifici = poligoni(d.edifici, 900);
  const teli = [];
  for (const l of laghi) {
    const cx = l.p.reduce((s, q) => s + q[0], 0) / l.p.length, cz = l.p.reduce((s, q) => s + q[1], 0) / l.p.length;
    teli.push(telo(l.p, 1.0, '#8fc3dc', true), telo(l.p.map(q => [cx + (q[0] - cx) * 0.8, cz + (q[1] - cz) * 0.8]), 1.6, '#b7ddec', true));
  }
  for (const l of parcheggi) teli.push(telo(l.p, 0.8, '#6c7079', false));
  if (teli.length) { const m = lam(); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; m.side = T.DoubleSide; const g = new T.Mesh(FORME.unisci(teli), m); g.renderOrder = 1; gr.add(g); }

  // --- edifici: muri con file di finestre; tetto a due falde se la pianta è quasi un rettangolo, altrimenti piano con neve ---
  {
    const v = [], c = [];
    const tri = (a, b, e, k) => { v.push(...a, ...b, ...e); for (let i = 0; i < 3; i++) c.push(k.r, k.g, k.b); };
    const quad = (a, b, e, f, k) => { tri(a, b, e, k); tri(a, e, f, k); };
    const MURI = ['#d9cfbd', '#cbbfa9', '#b98a5e', '#e4dccd'].map(h => C(h)), VET = C('#27394c'), NEVE = C('#eef3f9'), LEG = C('#8a5f3c');
    edifici.forEach((e, n) => {
      let p = e.p; const area = p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
      if (Math.abs(area) < 12) return; if (area > 0) p = p.slice().reverse();
      const q = p.map(a => quota(a[0], a[1])), y0 = Math.min(...q) - 1.5, h = num(e.h, 2, 60) ? e.h : 7, y1 = q.reduce((s, a) => s + a, 0) / q.length + h;
      const muro = MURI[Math.floor(caso(n) * MURI.length)], tetto = C(/^#[0-9a-f]{6}$/i.test(e.tetto) ? e.tetto : '#6d5148');
      let lungo = [0, 0, 0];
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.3) return; if (L > lungo[2]) lungo = [b[0] - a[0], b[1] - a[1], L];
        quad([a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]], muro);
        if (L < 4) return;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nf = Math.min(14, Math.floor(L / 3.4)), piani = Math.min(8, Math.floor(h / 3));
        for (let f = 0; f < piani; f++) {
          const yb = y1 - h + f * (h / piani) + 1.0;
          for (let w = 0; w < nf; w++) { const s = L * (w + 0.5) / nf - 0.75, P = (t, y) => [a[0] + ux * t - uz * 0.12, y, a[1] + uz * t + ux * 0.12]; quad(P(s, yb), P(s, yb + 1.4), P(s + 1.5, yb + 1.4), P(s + 1.5, yb), VET); }
        }
      });
      // rettangolo orientato sul lato più lungo
      const ux = lungo[0] / lungo[2], uz = lungo[1] / lungo[2]; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (const s of p) { const a = s[0] * ux + s[1] * uz, b = -s[0] * uz + s[1] * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
      const W = (x, y, z) => [x * ux - z * uz, y, x * uz + z * ux], largo = b1 - b0;
      if (Math.abs(area) > 0.8 * (a1 - a0) * largo && largo < 32) {
        const s = 0.8, bm = (b0 + b1) / 2, yc = y1 + largo * 0.2, yg = y1 - s * 0.4;
        for (const [m, dy, k] of [[s, 0, tetto], [-0.6, 0.35, NEVE]]) {
          quad(W(a0 - m, yg + dy, b0 - m), W(a0 - m, yc + dy, bm), W(a1 + m, yc + dy, bm), W(a1 + m, yg + dy, b0 - m), k);
          quad(W(a1 + m, yg + dy, b1 + m), W(a1 + m, yc + dy, bm), W(a0 - m, yc + dy, bm), W(a0 - m, yg + dy, b1 + m), k);
        }
        tri(W(a0, y1, b0), W(a0, yc, bm), W(a0, y1, b1), LEG); tri(W(a1, y1, b1), W(a1, yc, bm), W(a1, y1, b0), LEG);
      } else triangola(p).forEach(t => { const P = r => [r[0], y1 + 0.05, r[1]]; tri(P(t[0]), P(t[2]), P(t[1]), NEVE); });
    });
    // stazione panoramica "Stella di Pila": pareti a vetri e tetto chiaro sulla pianta a stella (altezza stimata)
    const st = poligoni([{ p: d.stellaDiPila }], 1)[0];
    if (st) {
      const A = st.p.reduce((s, a, i) => { const b = st.p[(i + 1) % st.p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0), p = A > 0 ? st.p.slice().reverse() : st.p, q = p.map(a => quota(a[0], a[1])), y0 = Math.min(...q) - 2, y1 = q.reduce((s, a) => s + a, 0) / q.length + 7;
      const cx = p.reduce((s, a) => s + a[0], 0) / p.length, cz = p.reduce((s, a) => s + a[1], 0) / p.length, L1 = C('#7fa9bf'), L2 = C('#dfe5ea'), W1 = C('#c9a26b'), fuori = p.map(a => [cx + (a[0] - cx) * 1.06, cz + (a[1] - cz) * 1.06]);
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length], F = fuori[i], G = fuori[(i + 1) % p.length], sg = (y, h, k, P, Q) => quad([P[0], y, P[1]], [P[0], y + h, P[1]], [Q[0], y + h, Q[1]], [Q[0], y, Q[1]], k);
        sg(y0, y1 - 4.5 - y0, W1, a, b); sg(y1 - 4.5, 4.5, L1, a, b); sg(y1, 1.1, L2, F, G); quad([a[0], y1, a[1]], [F[0], y1, F[1]], [G[0], y1, G[1]], [b[0], y1, b[1]], L2);
      });
      triangola(fuori).forEach(t => { const P = r => [r[0], y1 + 1.1, r[1]]; tri(P(t[0]), P(t[2]), P(t[1]), NEVE); });
    }
    if (v.length) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
      const m = lam(); m.side = T.DoubleSide; gr.add(new T.Mesh(g, m));
    }
  }
  const istanze = (geo, lista, dove, mat) => { // lista: [x, y, z, rotazione, scala, colore?]
    if (!lista.length) return null; const m = new T.InstancedMesh(geo, mat || lam(), lista.length);
    lista.forEach((a, k) => { o.position.set(a[0], a[1], a[2]); o.rotation.set(0, a[3], 0); o.scale.setScalar(a[4]); o.updateMatrix(); m.setMatrixAt(k, o.matrix); if (a[5]) m.setColorAt(k, a[5]); });
    m.computeBoundingSphere(); dove.add(m); return m;
  };
  // auto in file nei parcheggi (circa metà dei posti: decorative)
  {
    const l = [], tinte = AUTO.map(h => C(h));
    for (const q of parcheggi) {
      let L = [1, 0, 0]; q.p.forEach((a, i) => { const b = q.p[(i + 1) % q.p.length], n = Math.hypot(b[0] - a[0], b[1] - a[1]); if (n > L[2]) L = [(b[0] - a[0]) / n, (b[1] - a[1]) / n, n]; });
      const [ux, uz] = L, A = q.p.map(a => a[0] * ux + a[1] * uz), B = q.p.map(a => -a[0] * uz + a[1] * ux);
      for (let b = Math.min(...B) + 3, r = 0; b < Math.max(...B) - 2; b += r++ % 2 ? 11 : 5.2) for (let a = Math.min(...A) + 2; a < Math.max(...A) - 1; a += 2.7) {
        const x = a * ux - b * uz, z = a * uz + b * ux; if (l.length >= 500 || caso(l.length * 3 + a + b) < 0.45 || ![[-1.4, -2.6], [1.4, -2.6], [-1.4, 2.6], [1.4, 2.6]].every(([m, n]) => dentroPoli(q.p, x + m * ux - n * uz, z + m * uz + n * ux))) continue;
        l.push([x, quota(x, z) + 0.8, z, Math.atan2(-uz, ux), 1, tinte[l.length % tinte.length]]);
      }
    }
    istanze(FORME.auto(), l, vicini);
  }

  // --- punti lungo le piste (in discesa), con la quota già calcolata ---
  const PS = 6, vie = [];
  for (const g of piste) for (const t of g.tratti) {
    const a = []; let resto = 0;
    for (let k = 1; k < t.length; k++) { const A = t[k - 1], B = t[k], L = Math.hypot(B[0] - A[0], B[1] - A[1]); let s = resto; for (; s < L; s += PS) a.push(A[0] + (B[0] - A[0]) * s / L, A[1] + (B[1] - A[1]) * s / L); resto = s - L; }
    const n = a.length / 2; if (n < 12) continue;
    const p = new Float32Array(n * 5); // x, y, z, direzione liscia (dx, dz)
    for (let k = 0; k < n; k++) { const i = Math.max(0, k - 3), j = Math.min(n - 1, k + 3), dx = a[j * 2] - a[i * 2], dz = a[j * 2 + 1] - a[i * 2 + 1], l = Math.hypot(dx, dz) || 1; p.set([a[k * 2], quota(a[k * 2], a[k * 2 + 1]), a[k * 2 + 1], dx / l, dz / l], k * 5); }
    vie.push({ g, p, n, lun: (n - 1) * PS });
  }
  // --- paletti: destra e sinistra della pista ogni 30 m, cima del colore della pista (arancione a destra) ---
  {
    const l = [], ar = C('#ff7a1a');
    for (const v of vie) if (!v.g.racc) for (let k = 2, i = 0; k < v.n; k += 5, i++) for (const s of [-1, 1]) { const x = v.p[k * 5] - v.p[k * 5 + 4] * 9 * s, z = v.p[k * 5 + 2] + v.p[k * 5 + 3] * 9 * s; l.push([x, quota(x, z), z, 0, 1.7, s > 0 ? ar : C(colori[v.g.colore] || '#888888')]); }
    istanze(FORME.paletto(), l, vicini);
  }
  // --- cannoni: girati verso la pista più vicina ---
  {
    const l = (Array.isArray(d.cannoni) ? d.cannoni : []).filter(punto).slice(0, 600).map(([x, z]) => { let b = 1e9, r = 0; for (const v of vie) for (let k = 0; k < v.n; k += 3) { const dx = v.p[k * 5] - x, dz = v.p[k * 5 + 2] - z, q = dx * dx + dz * dz; if (q < b) { b = q; r = Math.atan2(dx, dz); } } return [x, quota(x, z), z, r, 2]; });
    istanze(FORME.cannone(), l, vicini);
  }

  // --- rifugi e bar ---
  const TIPI = { rifugio: 'Rifugio', bar: 'Bar', ristorante: 'Ristorante' };
  const rifugi = (Array.isArray(d.rifugi) ? d.rifugi : []).filter(r => r && testo(r.nome, 60) && punto([r.x, r.z])).slice(0, 60).map(r => ({ nome: testo(r.nome, 60), tipo: TIPI[r.tipo] || 'Punto di ristoro', orari: testo(r.orari, 160), fonteOrari: testo(r.fonteOrari, 60), pagina: sitoSicuro(r.pagina), x: r.x, z: r.z, y: quota(r.x, r.z) }));
  const senza = rifugi.filter(r => !edifici.some(e => dentroPoli(e.p, r.x, r.z) || e.p.some(q => Math.hypot(q[0] - r.x, q[1] - r.z) < 12)));
  istanze(FORME.baita(), senza.map((r, k) => [r.x, r.y, r.z, caso(k) * 6.28, 1]), gr);
  for (const r of rifugi) {
    r.targa = etichetta(r.nome, '#b4530f', false); r.targa.center.set(0.5, 0); r.targa.position.set(r.x, r.y + 20, r.z); r.targa.visible = false;
  }

  // --- sciatori: scendono a curve sulle piste aperte ---
  const mSci = lam(), sci = new T.InstancedMesh(FORME.sciatore(), mSci, MAX_SCIATORI); sci.frustumCulled = false; sci.visible = false; gr.add(sci);
  { const t = GIACCHE.map(h => C(h)); for (let k = 0; k < MAX_SCIATORI; k++) sci.setColorAt(k, t[k % t.length]); }
  const mGat = lam(), gat = new T.InstancedMesh(FORME.gatto(), mGat, N_GATTI); gat.frustumCulled = false; gr.add(gat);
  const mFari = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide, blending: 2 }); // 2 = AdditiveBlending
  const luci = new T.InstancedMesh(FORME.fari(), mFari, N_GATTI); luci.frustumCulled = false; luci.renderOrder = 3; gr.add(luci);
  let gente = [], mezzi = [], attivi = true, quota1 = 1, gattiVivi = false, notte = false, scala = 3, larg = 1, dist = 1e9, ultT = 0;
  const lungo = (v, s) => { const f = Math.max(0, Math.min(v.n - 1.001, s / PS)), k = Math.floor(f), t = f - k, p = v.p, i = k * 5, j = i + 5; return [0, 1, 2, 3, 4].map(q => p[i + q] + (p[j + q] - p[i + q]) * t); };

  // chi c'è e dove: richiamata quando cambiano stato, ora o selezione
  function aggiorna({ minuti, stagione, notte: nt, sel }) {
    notte = nt;
    const ap = vie.filter(v => v.g.stato === 'aperta' && (!sel || (sel.k === 'p' && sel.o === v.g) || sel.k === 'r'));
    const tot = ap.reduce((s, v) => s + v.lun, 0), n = attivi ? Math.min(MAX_SCIATORI, Math.floor(tot / PASSO_SCIATORI)) * quota1 : 0;
    gente = []; let da = 0;
    for (const v of ap) { const q = n * v.lun / (tot || 1); let k = Math.floor(da + q) - Math.floor(da); da += q; for (let i = 0; i < k && gente.length < MAX_SCIATORI; i++) { const c = gente.length; gente.push({ v, s: (i + caso(c)) / k * v.lun, vel: 11 + caso(c + 500) * 9, amp: 2.2 + caso(c + 900) * 2.6, giro: 30 + caso(c + 300) * 26 }); } }
    // gatti: la sera (17-24) lavorano sulle piste aperte in giornata, di giorno sono fermi a bordo pista
    gattiVivi = attivi && stagione && minuti >= 17 * 60 + 15;
    const buone = vie.filter(v => v.g.src === 'aperta' && v.lun > 500).sort((a, b) => b.lun - a.lun), usate = new Set(); mezzi = [];
    if (attivi && (!sel || sel.k === 'r')) for (const v of buone) { if (usate.has(v.g) || mezzi.length >= N_GATTI) continue; usate.add(v.g); mezzi.push({ v, s: gattiVivi ? caso(mezzi.length + 40) * v.lun : v.lun * 0.96 }); }
    muovi(ultT);
  }
  const sopra = v => 3.6 + Math.max(0, larg - 1) * v.g.w * 0.35; // il nastro della pista è disegnato un po' sopra la neve
  function metti(m, k, x, y, z, r, inc, s) { o.position.set(x, y, z); o.rotation.set(inc, r, 0, 'YXZ'); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(k, o.matrix); }
  function muovi(t) {
    ultT = t;
    sci.visible = attivi && gente.length > 0 && dist < 5200; gat.visible = attivi && mezzi.length > 0 && dist < 7000; luci.visible = gat.visible && gattiVivi && notte;
    if (sci.visible) {
      gente.forEach((a, k) => {
        const s = (a.s + a.vel * t) % a.v.lun, q = lungo(a.v, s), f = s / a.giro * 6.2832, lat = Math.sin(f) * a.amp, dl = Math.cos(f) * a.amp * 6.2832 / a.giro;
        const q2 = lungo(a.v, s + 8), inc = Math.atan2(q[1] - q2[1], 8);
        metti(sci, k, q[0] - q[4] * lat, q[1] + sopra(a.v), q[2] + q[3] * lat, Math.atan2(q[3] - q[4] * dl, q[4] + q[3] * dl), inc, scala);
      });
      sci.count = gente.length; sci.instanceMatrix.needsUpdate = true;
    }
    if (gat.visible) {
      mezzi.forEach((a, k) => {
        const L = a.v.lun, f = gattiVivi ? (a.s + 7 * t) % (2 * L) : a.s, giu = f < L, s = giu ? f : 2 * L - f, lat = gattiVivi ? (giu ? 3 : -3) : 13, q = lungo(a.v, s), q2 = lungo(a.v, s + 10), v = giu ? 1 : -1;
        const x = q[0] - q[4] * lat, z = q[2] + q[3] * lat, y = gattiVivi ? q[1] + sopra(a.v) : quota(x, z) + 0.6, r = Math.atan2(q[3] * v, q[4] * v), inc = Math.atan2(q[1] - q2[1], 10) * v, sc = Math.max(1.2, scala * 0.7);
        metti(gat, k, x, y, z, r, inc, sc); metti(luci, k, x, y, z, r, inc, sc);
      });
      gat.count = luci.count = mezzi.length; gat.instanceMatrix.needsUpdate = true; luci.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    rifugi, aggiorna, muovi, data: /^\d{4}-\d\d-\d\d$/.test(d.data) ? d.data.split('-').reverse().slice(0, 2).join('/') : 'n.d.',
    vivo: () => attivi && dist < 5200 && ((gente.length > 0 && sci.visible) || (gattiVivi && mezzi.length > 0)),
    distanza(d_) { dist = d_; larg = Math.min(1.8, Math.max(0.35, d_ / 2800)); // stessa regola di zoomScala
      scala = Math.min(10, Math.max(3, d_ / 300)); vicini.visible = d_ < 1900; },
    // nomi dei locali: se due si coprono sullo schermo, il più lontano sale di una riga
    targhe(camera, sel) {
      const P = camera.projectionMatrix.elements, posti = [];
      for (const r of rifugi) {
        const mio = sel && sel.k === 'r' && sel.o === r; r.riq = null; r.lon = camera.position.distanceTo(r.targa.position);
        r.targa.visible = mio || (!sel && r.lon < 2600); if (r.targa.visible) posti.push(r);
      }
      posti.sort((a, b) => a.lon - b.lon);
      for (const r of posti) {
        const v = o.position.copy(r.targa.position).project(camera), w = r.targa.scale.x * P[0] / 2, h = r.targa.scale.y * P[5]; let n = 0;
        if (v.z < 1) while (n < 6) { const b = v.y + n * h * 1.08; if (!posti.some(q => q !== r && q.riq && v.x - w < q.riq[1] && v.x + w > q.riq[0] && b < q.riq[3] && b + h > q.riq[2])) { r.riq = [v.x - w, v.x + w, b, b + h]; break; } n++; }
        r.targa.center.set(0.5, -n * 1.08);
      }
    },
    accendi(v) { attivi = !!v; }, accesi: () => attivi,
    dimezza() { if (quota1 <= 0.25) return false; quota1 /= 2; return true; }
  };
}
