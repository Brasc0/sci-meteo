// Forme 3D di impianti e alberi, disegnate qui con pochi triangoli (nessun modello o immagine esterna).
// Misure in metri; il punto (0,0,0) delle vetture è il cavo, quello di piloni e stazioni è indicato sotto.
// I colori delle vetture sono scelti per la leggibilità: non sono la livrea vera.
export function creaOggetti(T, C) {
  const FERRO = '#3b3f4a', ZINCO = '#c3c9d1', ZINCO2 = '#99a1ac', GOMMA = '#23242a', VETRO = '#1f3850', RIFLESSO = '#6fa3c4',
    BIANCO = '#eef1f4', GIALLO = '#f4bf1f', GIALLO2 = '#d99a0c', ROSSO = '#cf3a2c', LEGNO = '#a8754a', LEGNO2 = '#7d5433', CEMENTO = '#b9b5ab', TETTO = '#6d5148';

  // --- mattoni di base: ogni pezzo ha il suo colore per vertice ---
  const colora = (g, hex) => {
    const c = C(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new T.BufferAttribute(a, 3)); return g;
  };
  const cubo = (w, h, d, x, y, z, col, rx = 0, ry = 0, rz = 0) => {
    const g = new T.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); return colora(g, col);
  };
  const tubo = (r1, r2, h, seg, x, y, z, col, asse = 'y') => {
    const g = new T.CylinderGeometry(r1, r2, h, seg); if (asse === 'x') g.rotateZ(Math.PI / 2); if (asse === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return colora(g, col);
  };
  // trave tra due punti
  const trave = (a, b, s, col) => {
    const va = new T.Vector3(...a), vb = new T.Vector3(...b), o = new T.Object3D(); o.position.copy(va); o.lookAt(vb); o.updateMatrix();
    const g = new T.BoxGeometry(s, s, va.distanceTo(vb)); g.translate(0, 0, va.distanceTo(vb) / 2); g.applyMatrix4(o.matrix); return colora(g, col);
  };
  // guscio arrotondato: sezioni [quota, larghezza, profondità] dal basso in alto; colori[k] = colore della fascia tra la sezione k e la k+1
  const guscio = (sez, colori, seg = 20, n = 4) => {
    const v = [], ix = [];
    for (const [y, w, d] of sez) for (let i = 0; i < seg; i++) {
      const a = (i + 0.5) / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      v.push(Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w / 2, y, Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * d / 2);
    }
    for (let k = 0; k < sez.length - 1; k++) for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + (i + 1) % seg, c = a + seg, d = b + seg; ix.push(a, c, b, b, c, d); }
    const g0 = new T.BufferGeometry(); g0.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g0.setIndex(ix); g0.computeVertexNormals();
    const g = g0.toNonIndexed(), col = new Float32Array(g.attributes.position.count * 3);
    for (let k = 0; k < sez.length - 1; k++) { const c = C(colori[k]); for (let i = 0; i < seg * 6; i++) col.set([c.r, c.g, c.b], (k * seg * 6 + i) * 3); }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); return g;
  };
  const unisci = l => T.mergeGeometries(l.map(g => { const h = g.index ? g.toNonIndexed() : g; if (h.attributes.uv) h.deleteAttribute('uv'); return h; }));

  // --- cabina della telecabina: guscio arrotondato, vetri tutto intorno, porte scorrevoli, portasci con sci, braccio e morsa ---
  function cabina(posti) {
    const w = posti >= 10 ? 2.2 : 2.0, d = posti >= 10 ? 2.35 : 2.1, x = w / 2;
    const p = [
      guscio([[-4.36, 0.02, 0.02], [-4.35, w * 0.72, d * 0.72], [-4.2, w * 0.9, d * 0.9], [-3.95, w, d], [-3.5, w * 1.03, d * 1.03], [-3.44, w * 1.03, d * 1.03],
        [-2.95, w * 1.01, d * 1.01], [-2.45, w * 0.95, d * 0.95], [-2.3, w * 0.92, d * 0.92], [-2.1, w * 0.78, d * 0.78], [-2.02, w * 0.5, d * 0.5], [-2.0, 0.02, 0.02]],
      [FERRO, FERRO, GIALLO2, GIALLO, BIANCO, VETRO, RIFLESSO, GIALLO, BIANCO, BIANCO, BIANCO]),
      // braccio, sospensione e morsa
      cubo(0.16, 1.7, 0.2, 0, -1.0, 0, ZINCO), cubo(1.1, 0.12, 0.18, 0, -1.86, 0, ZINCO2), cubo(0.12, 0.25, 0.14, -0.5, -1.98, 0, ZINCO2), cubo(0.12, 0.25, 0.14, 0.5, -1.98, 0, ZINCO2),
      cubo(0.36, 0.3, 0.95, 0, 0.02, 0, FERRO), tubo(0.16, 0.16, 0.14, 8, 0.25, 0.2, -0.32, GOMMA, 'x'), tubo(0.16, 0.16, 0.14, 8, 0.25, 0.2, 0.32, GOMMA, 'x')
    ];
    for (const sx of [-1, 1]) {
      // montanti agli angoli e porte (cornice e linea centrale) sui due lati
      for (const sz of [-1, 1]) p.push(trave([sx * x * 0.9, -3.45, sz * d * 0.45], [sx * x * 0.83, -2.35, sz * d * 0.415], 0.1, GIALLO));
      p.push(trave([sx * x * 1.035, -4.0, 0], [sx * x * 0.96, -2.36, 0], 0.05, BIANCO));
      for (const sz of [-1, 1]) p.push(trave([sx * x * 1.03, -4.0, sz * 0.52], [sx * x * 0.955, -2.36, sz * 0.52], 0.06, FERRO));
      // portasci e sci
      p.push(cubo(0.16, 0.3, 0.34, sx * (x * 1.03 + 0.06), -3.72, d * 0.37, FERRO));
      ['#d8372c', '#2f7fd6', '#f2f2f2'].forEach((c, k) => p.push(cubo(0.05, 1.45, 0.07, sx * (x * 1.03 + 0.1), -3.05, d * 0.37 - 0.11 + k * 0.11, c)));
    }
    return unisci(p);
  }

  // --- seggiola: un posto per persona (sedile e schienale separati), telaio, barra con poggiapiedi, cupola se c'è ---
  function seggiola(posti, bolla) {
    const n = Math.max(2, Math.min(8, posti || 4)), pw = 0.56, w = n * pw, SEDILE = '#2c63c9', SCHIENA = '#234f9f', p = [];
    p.push(cubo(0.3, 0.28, 0.75, 0, 0.02, 0, FERRO), tubo(0.13, 0.13, 0.12, 8, 0.2, 0.17, 0, GOMMA, 'x'));
    p.push(trave([0, -0.1, 0], [0, -0.75, -0.5], 0.13, ZINCO), trave([0, -0.7, -0.48], [0, -2.0, -0.62], 0.13, ZINCO)); // braccio piegato all'indietro
    p.push(cubo(w + 0.1, 0.12, 0.12, 0, -2.02, -0.6, ZINCO));                                                             // traversa alta
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + 0.04);
      p.push(trave([x, -2.02, -0.6], [x, -3.28, -0.42], 0.09, ZINCO), trave([x, -3.28, -0.42], [x, -3.25, 0.32], 0.09, ZINCO), trave([x, -2.72, -0.5], [x, -2.72, 0.22], 0.08, FERRO)); // telaio e bracciolo
      p.push(trave([x * 0.98, -2.72, 0.22], [x * 0.98, -3.75, 0.62], 0.06, ZINCO2));
    }
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + pw * (k + 0.5);
      p.push(cubo(pw - 0.06, 0.14, 0.62, x, -3.2, -0.05, SEDILE, 0.08), cubo(pw - 0.06, 0.8, 0.12, x, -2.76, -0.46, SCHIENA, -0.16));
    }
    p.push(cubo(w, 0.07, 0.07, 0, -2.7, 0.24, ZINCO2), cubo(w * 0.94, 0.07, 0.12, 0, -3.78, 0.64, ZINCO2)); // barra e poggiapiedi
    if (bolla) { // cupola trasparente, qui a fasce azzurre
      const R = 1.15, cy = -2.9, cz = -0.35;
      for (let k = 0; k < 5; k++) { const a = 0.35 + k * 0.3; p.push(cubo(w + 0.16, 0.05, 0.36, 0, cy + Math.sin(a) * R, cz + Math.cos(a) * R, k % 2 ? '#8fc6de' : '#a6d6ea', Math.PI / 2 - a)); }
    }
    return unisci(p);
  }

  // --- funivia: cabina grande con vetrate, sospensione e carrello sulle funi ---
  function funivia() {
    const p = [guscio([[-9.2, 0.02, 0.02], [-9.2, 2.9, 6.2], [-8.9, 3.3, 6.8], [-8.0, 3.4, 7.0], [-7.9, 3.4, 7.0], [-7.1, 3.35, 6.9], [-6.4, 3.25, 6.8], [-6.2, 3.2, 6.7], [-6.0, 2.9, 6.3], [-5.98, 0.02, 0.02]],
      [FERRO, GIALLO2, GIALLO, BIANCO, VETRO, RIFLESSO, GIALLO, BIANCO, BIANCO], 28, 7)];
    for (const s of [-1, 1]) {
      for (const z of [-2.2, -0.75, 0.75, 2.2]) p.push(trave([s * 1.71, -7.95, z], [s * 1.63, -6.3, z], 0.1, GIALLO));
      p.push(trave([0, -0.4, 0], [0, -5.9, s * 2.3], 0.24, ZINCO));
      for (const z of [0.7, 1.7, 2.7]) p.push(tubo(0.3, 0.3, 0.22, 10, 0, 0.15, s * z, GOMMA, 'x'));
    }
    p.push(cubo(0.5, 0.5, 6.4, 0, -0.25, 0, FERRO), cubo(1.6, 0.25, 5.2, 0, -5.9, 0, ZINCO2));
    return unisci(p);
  }

  // --- pilone: fusto (altezza 1, da scalare) e testa (origine al livello del cavo, non scalata) ---
  const fusto = grosso => unisci([tubo(grosso ? 0.95 : 0.75, grosso ? 1.7 : 1.3, 1, 10, 0, 0.5, 0, ZINCO)]);
  function testa(off, tipo) {
    const lungo = tipo === 'seggiovia' ? 5 : 7.5, rulli = tipo === 'seggiovia' ? 5 : 7, p = [];
    p.push(cubo(off * 2 + 1.6, 1.0, 1.2, 0, -1.75, 0, ZINCO), cubo(2.4, 1.6, 1.8, 0, -1.7, 0, ZINCO2));
    for (const s of [-1, 1]) {
      const x = s * off;
      p.push(trave([s * 1.0, -4.6, 0], [s * off * 0.7, -2.0, 0], 0.5, ZINCO2));           // saetta
      p.push(cubo(0.45, 0.4, lungo, x + s * 0.55, -0.75, 0, FERRO), cubo(0.6, 1.0, 0.7, x + s * 0.55, -1.2, 0, ZINCO2)); // bilanciere
      for (let k = 0; k < rulli; k++) p.push(tubo(0.42, 0.42, 0.4, 8, x, -0.5, (k / (rulli - 1) - 0.5) * (lungo - 0.8), GOMMA, 'x'));
      p.push(cubo(0.9, 0.12, lungo + 0.6, x + s * 1.5, -1.5, 0, ZINCO2), cubo(0.08, 0.08, lungo + 0.6, x + s * 1.95, -0.4, 0, GIALLO)); // passerella e corrimano
      for (const z of [-1, 1]) p.push(cubo(0.08, 1.1, 0.08, x + s * 1.95, -0.95, z * (lungo / 2), GIALLO));
    }
    p.push(cubo(0.3, 2.2, 0.3, 0, 0.2, 0, ZINCO2), cubo(off * 1.6, 0.3, 0.3, 0, 1.3, 0, ZINCO2)); // falcone di servizio
    return unisci(p);
  }

  // --- stazione: origine a terra sotto la puleggia, +z verso la linea, h = altezza del cavo ---
  // modi: 'fine' (capannone dietro la puleggia), 'mezzo' (capannone al centro, due linee), 'capsula' (solo copertura della puleggia)
  function stazione(tipo, h, off, modo) {
    const p = [], tele = tipo === 'telecabina', fun = tipo === 'funivia';
    const W = off * 2 + (tele ? 5.5 : 5), L = tele ? 27 : fun ? 12 : 19;
    if (!fun) {
      // copertura della puleggia: capsula chiara con fascia scura, come si vede nelle foto aeree
      const z0 = -off - 2.5, zc = z0 + L / 2;
      const cap = guscio([[h - 0.6, W * 0.9, L * 0.95], [h + 0.2, W, L], [h + 1.6, W, L], [h + 2.9, W * 0.97, L * 0.985], [h + 3.9, W * 0.82, L * 0.93], [h + 4.4, W * 0.5, L * 0.8], [h + 4.45, 0.02, 0.02]],
        [ZINCO2, BIANCO, VETRO, BIANCO, BIANCO, BIANCO], 28, 5); cap.translate(0, 0, zc); p.push(cap);
      p.push(tubo(off, off, 0.7, 24, 0, h - 0.6, 0, FERRO), tubo(off * 0.3, off * 0.3, 1.2, 12, 0, h - 0.8, 0, ROSSO));
      for (const z of [0, L * 0.55]) { // portali
        p.push(cubo(W + 3.4, 1.0, 1.1, 0, h + 0.2, z, ZINCO));
        for (const s of [-1, 1]) p.push(cubo(1.1, h + 14, 1.1, s * (W / 2 + 1.3), (h - 14) / 2, z, ZINCO));
      }
      for (const s of [-1, 1]) for (let k = 0; k < 7; k++) p.push(tubo(0.4, 0.4, 0.4, 8, s * off, h - 0.45, z0 + L + 0.6 + k * 0.95, GOMMA, 'x')); // rulli d'uscita
      p.push(cubo(W + 9, 15, L + 7, 0, -6.9, zc, CEMENTO));                                    // banchina
      p.push(cubo(W * 0.42, 0.12, L * 0.8, 0, 0.7, zc + 2, '#59606b'));
      for (const s of [-1, 1]) for (let k = 0; k < 5; k++) p.push(cubo(0.14, 1.3, 0.14, s * (W / 2 + 4.1), 1.2, zc + (k - 2) * L * 0.22, GIALLO));
      for (const s of [-1, 1]) p.push(cubo(0.14, 0.14, L * 0.9, s * (W / 2 + 4.1), 1.85, zc, GIALLO));
      if (!tele) { // casotto di comando
        const x = W / 2 + 6.2; p.push(cubo(4.4, 14, 5, x, -3, 2, CEMENTO), cubo(4.2, 3.6, 4.8, x, 2.4, 2, LEGNO), cubo(4.4, 1.3, 5.0, x, 3.0, 2, VETRO), cubo(5.4, 0.5, 6, x, 4.5, 2, TETTO, 0, 0, 0.1));
      }
    }
    if (fun || (tele && modo !== 'capsula')) {
      // capannone con tetto a due falde, vetrate, rivestimento in legno e portone verso la linea
      const LW = fun ? 34 : W + 13, LL = fun ? 30 : modo === 'mezzo' ? 24 : 27, zc = fun ? -LL / 2 + 4 : modo === 'mezzo' ? -1 : -off - 3 - LL / 2, E = fun ? h + 4 : h - 1, inc = 0.3;
      p.push(cubo(LW + 2, 15, LL + 2, 0, -6.6, zc, CEMENTO), cubo(LW, E - 0.8, LL, 0, 0.8 + (E - 0.8) / 2, zc, '#ded6c6'));
      p.push(cubo(LW + 0.3, E * 0.34, LL + 0.3, 0, E * 0.83, zc, LEGNO));
      for (const s of [-1, 1]) {
        for (let k = 0; k < 6; k++) p.push(cubo(0.5, E * 0.36, LL / 6 - 1.0, s * (LW / 2 + 0.05), E * 0.4, zc + (k - 2.5) * LL / 6, k % 3 ? VETRO : RIFLESSO)); // vetrate sui lati
        for (let k = 0; k < 11; k++) p.push(cubo(0.35, E * 0.34, 0.35, s * (LW / 2 + 0.25), E * 0.83, zc + (k - 5) * LL / 11, LEGNO2));                             // listelli
        const f = new T.BoxGeometry((LW / 2 + 2) / Math.cos(inc), 0.7, LL + 4); f.rotateZ(-s * inc); f.translate(s * (LW / 4 + 0.7), E + Math.tan(inc) * (LW / 4 - 0.7) + 0.2, zc); p.push(colora(f, TETTO));
        const n = new T.BoxGeometry((LW / 2) * 0.8, 0.4, LL * 0.96); n.rotateZ(-s * inc); n.translate(s * LW / 4, E + Math.tan(inc) * LW / 4 + 0.65, zc); p.push(colora(n, '#f4f7fb'));  // neve sul tetto
      }
      for (const z of [-1, 1]) { // timpani e aperture
        for (let k = 0; k < 4; k++) { const y = k * LW / 2 * Math.tan(inc) / 4; p.push(cubo(LW * (1 - (k + 0.5) / 4), LW / 2 * Math.tan(inc) / 4, 0.6, 0, E + y + LW / 16 * Math.tan(inc), zc + z * (LL / 2 - 0.3), LEGNO)); }
        p.push(cubo(fun ? 22 : W + 2, fun ? E * 0.7 : h * 0.62, 0.5, 0, fun ? E * 0.52 : h * 0.31 + 0.9, zc + z * (LL / 2 + 0.05), z > 0 ? '#2b2f38' : VETRO));
      }
      p.push(cubo(LW * 0.5, 0.4, 4, 0, h * 0.64 + 1, zc - LL / 2 - 2, TETTO), cubo(LW * 0.36, 1.8, 0.4, 0, E * 0.83, zc - LL / 2 - 0.3, ROSSO)); // pensilina e insegna
    }
    return unisci(p);
  }

  // --- alberi: abete a strati; la componente rossa del colore = quanta neve, la verde = quanto è chiaro il ramo ---
  function abete(strati, seg) {
    const v = [], c = [];
    const tri = (a, b, d, ca, cb, cd) => { v.push(...a, ...b, ...d); c.push(...ca, ...cb, ...cd); };
    for (let k = 0; k < strati; k++) {
      const uno = strati === 1, y0 = uno ? 0 : 1.6 + k * 11.2 / strati, y1 = uno ? 17 : y0 + (14.6 / strati) * 1.5 + (k === strati - 1 ? 0.6 : 0), r = uno ? 3.7 : 4.3 * (1 - k / strati * 0.72);
      const m = 0.75 + 0.35 * k / strati, basso = [0, m * 0.75, 0], alto = [0, m * 1.25, 0], neve = [0.9, m, 0];
      const P = (j, f) => { const a = (j + k * 0.5) / seg * Math.PI * 2; return [Math.cos(a) * r * f, y0 + (y1 - y0) * (1 - f), Math.sin(a) * r * f]; };
      for (let i = 0; i < seg; i++) {
        if (strati < 3) { const n = [uno ? 0.3 : 0.38, m * 1.2, 0]; tri(P(i + 1, 1), P(i, 1), [0, y1, 0], basso, basso, n); continue; }
        // da vicino: neve sui rami con bordo irregolare, verde sotto
        const cima = k === strati - 1, corta = cima ? 0.22 : 0.5, lunga = cima ? 0.5 : 0.8, fa = i % 2 ? corta : lunga, fb = (i + 1) % seg % 2 ? corta : lunga;
        tri(P(i + 1, 1), P(i, 1), P(i, fa), basso, basso, alto); tri(P(i + 1, 1), P(i, fa), P(i + 1, fb), basso, alto, alto); tri(P(i + 1, fb), P(i, fa), [0, y1, 0], neve, neve, neve);
      }
    }
    if (strati > 1) { const s = 4; for (let i = 0; i < s; i++) { const P = (j, y) => [Math.cos(j / s * 6.2832) * 0.5, y, Math.sin(j / s * 6.2832) * 0.5], z = [0, 0.35, 0]; tri(P(i + 1, -1), P(i, -1), P(i, 2.2), z, z, z); tri(P(i + 1, -1), P(i, 2.2), P(i + 1, 2.2), z, z, z); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
    return g;
  }
  // materiale degli alberi: colore del ramo per albero + neve sui rami sopra i 1300-1700 m
  function materialeAlberi() {
    const m = new T.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
        #if defined(USE_INSTANCING) && defined(USE_INSTANCING_COLOR)
          vColor.rgb = mix(instanceColor.rgb * color.g * 1.6, vec3(0.80, 0.86, 0.95), color.r * smoothstep(1300.0, 1700.0, instanceMatrix[3].y));
        #endif`);
    };
    return m;
  }
  return { cabina, seggiola, funivia, fusto, testa, stazione, abete, materialeAlberi, tappeto: () => unisci([cubo(1.2, 0.5, 1.2, 0, 0.25, 0, '#8a8f99')]) };
}
