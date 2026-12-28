/* Het oog: draait in een aparte worker zodat het scherm soepel blijft.
   Twee kleine neurale netwerken (zie OVER.txt): bord.json zoekt het bord, punt.json zoekt de punten van de pijlen. */
importScripts('vision.js', 'ort.wasm.min.js');
const V = self.Vision, N = V.RS;
let nets = null, H = null, L = null, G = V.RINGS, map = null, base = null, ref = null, prev = null, state = '', q0 = 0, crop = null, busy = false;
let darts = [], cands = [], gone = 0, accept = 3, wait = false, stuck = 0, idle = 0, sick = 0, own = 0, turnNo = 0, grey = false, told = false, tries = 0, gainUp = 1, armed = true, armBy = 0, lates = [], aud = null, audAt = 0, audOk = false, extra = [], spare = null, settle = 0, nid = 0, turns = 0, todo = [], ringN = 0, ringC = [], clean = null, sw = null, swAt = 0, swOld = [], swNone = 0, force = 0, calImg = null, cal0 = null, early = [], tl = null, tlAt = 0, tlOld = [], odd = 0;
const SURE = .3, MAYBE = .3, LOW = .12, TWIN = .38, VAGUE = .35, FAST = .4, MOVE = .45, MISS1 = .36, MISS2 = .3, SPARE = .27; /* hoe zeker het netwerk moet zijn */
const FIT = [224, 96]; /* kleinste uitsnede en rand eromheen */
const GREY = new Uint8Array(N * N * 3).fill(114);
const send = (type, o = {}) => postMessage({ type, ...o });
const say = s => { if (s !== state) { state = s; send('state', { state: s }); } };

const unpack = async (f, got) => {
  const r = await fetch(f); if (!r.ok) throw new Error(f + ' ' + r.status);
  const rd = r.body && r.body.getReader ? r.body.getReader() : null; let t;
  if (rd) { const c = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; c.push(value); n += value.length; got(n); } t = await new Blob(c).text(); } else t = await r.text();
  const b = atob(JSON.parse(t).onnx), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a;
};
async function load(total) {
  const got = [0, 0, 0], step = i => n => { got[i] = n; send('load', { part: Math.min(1, (got[0] + got[1] + got[2]) / total) }); };
  const here = new URL('./', location.href).href;
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = here; ort.env.logLevel = 'error';
  const w = await fetch('ort-wasm-simd-threaded.wasm'); if (!w.ok) throw new Error('wasm ' + w.status);
  ort.env.wasm.wasmBinary = await w.arrayBuffer(); step(2)(ort.env.wasm.wasmBinary.byteLength);
  const [b, p] = await Promise.all([unpack('bord.json', step(0)), unpack('punt.json', step(1))]);
  const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  nets = { board: await ort.InferenceSession.create(b, o), tip: await ort.InferenceSession.create(p, o) };
  await tips(GREY, null); /* eerste keer is traag: alvast warmdraaien */
}

/* ---------- bord zoeken ---------- */
async function rough(img) {
  const Z = 320, k = Z / Math.max(img.w, img.h), ox = (Z - img.w * k) / 2, oy = (Z - img.h * k) / 2, o = new Uint8Array(Z * Z * 3).fill(114), n = Math.max(1, Math.round(1 / k));
  for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) {
    const u = (x - ox) / k, v = (y - oy) / k; if (u < 0 || v < 0 || u > img.w - n || v > img.h - n) continue;
    let r = 0, g = 0, b = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = (((v | 0) + j) * img.w + (u | 0) + i) * 4; r += img.data[q]; g += img.data[q + 1]; b += img.data[q + 2]; }
    const q = (y * Z + x) * 3, m = n * n; o[q] = r / m; o[q + 1] = g / m; o[q + 2] = b / m;
  }
  const f = (await nets.board.run({ img: new ort.Tensor('uint8', o, [1, Z, Z, 3]) })).out.data, M = 80, P = [];
  let area = 0; for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = y * M + x; if (f[i] > 0) { area++; P.push([f[M * M + i] * 170, f[2 * M * M + i] * 170, ((x + .5) * 4 - ox) / k, ((y + .5) * 4 - oy) / k]); } }
  if (area < 25) return null;
  /* homografie uit alle punten, in rondes met uitschieters eruit */
  const cx = P.reduce((a, p) => a + p[2], 0) / area, cy = P.reduce((a, p) => a + p[3], 0) / area, sc = Math.sqrt(P.reduce((a, p) => a + (p[2] - cx) ** 2 + (p[3] - cy) ** 2, 0) / area) || 1;
  let w = P.map(() => 1), h = null;
  for (let it = 0; it < 7; it++) {
    const A = Array.from({ length: 8 }, () => new Float64Array(8)), b = new Float64Array(8);
    P.forEach((p, i) => { if (!w[i]) return; const X = p[0] / 100, Y = p[1] / 100, U = (p[2] - cx) / sc, Q = (p[3] - cy) / sc;
      for (const [r, t] of [[[X, Y, 1, 0, 0, 0, -U * X, -U * Y], U], [[0, 0, 0, X, Y, 1, -Q * X, -Q * Y], Q]]) for (let a = 0; a < 8; a++) { b[a] += w[i] * r[a] * t; for (let c = 0; c < 8; c++) A[a][c] += w[i] * r[a] * r[c]; } });
    const s = V.solve(A.map(r => Array.from(r)), Array.from(b)); if (!s) return null;
    h = [s[0] / 100, s[1] / 100, s[2], s[3] / 100, s[4] / 100, s[5], s[6] / 100, s[7] / 100, 1];
    h = [h[0] * sc + cx * h[6], h[1] * sc + cx * h[7], h[2] * sc + cx, h[3] * sc + cy * h[6], h[4] * sc + cy * h[7], h[5] * sc + cy, h[6], h[7], 1];
    const e = P.map(p => { const q = V.apply(h, p[0], p[1]); return Math.hypot(q[0] - p[2], q[1] - p[3]); }), m = e.slice().sort((a, b) => a - b)[area >> 1] + .3 / k;
    w = e.map(v => v > 4 * m ? 0 : 1 / (1 + (v / m) ** 2));
  }
  return h;
}
function polish(img, H0) {
  const lens = { k: 0, cx: img.w / 2, cy: img.h / 2, f: Math.max(img.w, img.h) * .75 }; let best = null;
  const r = V.phase(img, H0); if (!r.H) return null;
  let f = V.fineFit(img, r.H, lens, V.RINGS); if (!f) return null;
  /* ringbreedte van dit bord meten en daarmee nog eens passen */
  let g = V.RINGS; for (let i = 0; i < 2; i++) { g = V.measureRings(V.rectify(img, V.rectMap(f.H, f.L))); const n = V.fineFit(img, f.H, f.L, g); if (n && n.quality > f.quality - .03) f = n; }
  best = { H: f.H, L: f.L, G: V.measureRings(V.rectify(img, V.rectMap(f.H, f.L))), q: f.quality }; best.G = Array.from(best.G); return best;
}
async function find(img, hint) {
  const t = performance.now(); let c = [];
  if (hint) c.push(hint); else { const a = await rough(img); if (a) c.push(a); }
  let best = null; for (const h of c) { const r = polish(img, h); if (r && (!best || r.q > best.q)) best = r; }
  if (!hint && (!best || best.q < .3)) { const k = Math.min(1, 640 / Math.max(img.w, img.h)), s = V.shrink(img, k), a = V.findBoard(s); if (a) { const r = polish(img, V.reframe(a.H, 0, 0, 1 / k)); if (r && (!best || r.q > best.q)) best = r; } }
  if (!best) return null; const p = V.pose(best.H, img.w / 2, img.h / 2, Math.max(img.w, img.h));
  return { ...best, angle: p.angle, px: V.scaleAt(best.H, 0, 0), ms: performance.now() - t };
}

/* ---------- punten zoeken ---------- */
/* Alleen de stukken die veranderd zijn hoeven door het netwerk: boxes = [[x0, y0, x1, y1], ...] in het rechtgetrokken beeld, null = alles.
   Een klus kan in stappen: elke stand (way: 0 gewoon, 1 links-rechts gespiegeld, 2 op zijn kop, 3 beide) telt mee in het gemiddelde. */
function job(rc, rf, boxes) {
  const fit = (a, b) => { const s = Math.min(N, Math.max(FIT[0], Math.ceil((b - a + FIT[1]) / 32) * 32)); return [Math.max(0, Math.min(N - s, Math.round((a + b - s) / 2))), s]; };
  let L_ = boxes ? boxes.map(q => { const [X0, W] = fit(q[0], q[2]), [Y0, Hh] = fit(q[1], q[3]); return { X0, Y0, W, Hh }; }) : [];
  if (!boxes || L_.reduce((k, q) => k + q.W * q.Hh, 0) > .8 * N * N) L_ = [{ X0: 0, Y0: 0, W: N, Hh: N }];
  for (const q of L_) q.h = new Float32Array(q.W * q.Hh / 4);
  return { rc, rf: rf || GREY, L: L_, n: 0 };
}
async function pass(j, way) {
  for (const { X0, Y0, W, Hh, h } of j.L) {
    const u = a => {
      if (!way && W === N && Hh === N) return new Uint8Array(a.buffer, a.byteOffset, a.length);
      const o = new Uint8Array(W * Hh * 3);
      for (let y = 0; y < Hh; y++) {
        const from = ((y + Y0) * N + X0) * 3; let t = (way & 2 ? Hh - 1 - y : y) * W * 3;
        if (!(way & 1)) o.set(a.subarray(from, from + W * 3), t); else { t += (W - 1) * 3; for (let x = 0; x < W; x++, t -= 3) { o[t] = a[from + x * 3]; o[t + 1] = a[from + x * 3 + 1]; o[t + 2] = a[from + x * 3 + 2]; } }
      }
      return o;
    };
    const M = W / 2, K = Hh / 2, g = (await nets.tip.run({ cur: new ort.Tensor('uint8', u(j.rc), [1, Hh, W, 3]), ref: new ort.Tensor('uint8', u(j.rf), [1, Hh, W, 3]) })).heat.data;
    for (let y = 0, i = 0; y < K; y++) { const v = (way & 2 ? K - 1 - y : y) * M; for (let x = 0; x < M; x++, i++) h[i] += g[v + (way & 1 ? M - 1 - x : x)]; }
  }
  j.n++; return j;
}
function peaks(j, low, far = 208) {
  const out = [];
  for (const { X0, Y0, W, Hh, h } of j.L) {
    const M = W / 2, K = Hh / 2, lim = low * j.n;
    for (let y = 2; y < K - 2; y++) for (let x = 2; x < M - 2; x++) {
      const v = h[y * M + x]; if (v < lim) continue; let top = true;
      for (let q = -2; q <= 2 && top; q++) for (let i = -2; i <= 2; i++) { const o = h[(y + q) * M + x + i]; if (o > v || (o === v && (q < 0 || (q === 0 && i < 0)))) { top = false; break; } }
      if (!top) continue; let s = 0, X = 0, Y = 0;
      for (let q = -2; q <= 2; q++) for (let i = -2; i <= 2; i++) { const w = Math.max(0, h[(y + q) * M + x + i] - .1 * v); s += w; X += w * (x + i); Y += w * (y + q); }
      out.push({ x: (X / s * 2 + 1 + X0 - N / 2) / V.RP, y: (Y / s * 2 + 1 + Y0 - N / 2) / V.RP, s: v / j.n });
    }
  }
  out.sort((p, q) => q.s - p.s); const keep = [];
  for (const p of out) if (Math.hypot(p.x, p.y) < far && keep.every(q => Math.hypot(p.x - q.x, p.y - q.y) > 4)) keep.push(p);
  return keep;
}
async function tips(rc, rf, boxes, low = .3, ways = [0]) { const j = job(rc, rf, boxes); for (const w of ways) await pass(j, w); return peaks(j, low); }

/* ---------- volgen ---------- */
/* ref = leeg bord, prev = laatste stand (met de pijlen die al geteld zijn). Een nieuwe pijl is wat er sinds prev bijkwam.
   Los daarvan telt de app steeds na (audit): alles wat afwijkt van het lege bord nog eens bekijken, dus ook een gemiste pijl komt boven. */
const reset = () => { darts = []; cands = []; gone = stuck = idle = turnNo = own = settle = 0; ref = prev = base = null; state = ''; grey = told = false; armed = true; lates = []; aud = null; extra = []; spare = null; audAt = 0; todo = []; ringN = 0; ringC = []; clean = sw = null; swOld = []; swNone = force = 0; swAt = performance.now() + 2500; early = []; tlStop(); };
function near(a, list, lim) { let b = null, d = lim; for (const q of list) { const e = Math.hypot(a.x - q.x, a.y - q.y); if (e < d) { d = e; b = q; } } return b; }
const strong = m => { const o = []; for (let i = 0; i < m.length; i++) if (m[i] === 1) o.push(i); return o; };
/* losse plukken in het verschilbeeld. at(punt) = nummer van de pluk eronder, boxes = kaders eromheen (overlappende samen) */
function pieces(m) {
  const M = N / 4, id = new Int16Array(M * M), W = 2, B = [null]; let n = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || id[i]) continue; n++; const q = [i], b = { n, x0: M, y0: M, x1: 0, y1: 0, k: 0, big: 0, ok: false }; id[i] = n;
    while (q.length) {
      const c = q.pop(), x = c % M, y = c / M | 0; b.k++; if (m[c] === 1) b.big++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; let nb = 0;
      for (let v = Math.max(0, y - W); v <= Math.min(M - 1, y + W); v++) for (let u = Math.max(0, x - W); u <= Math.min(M - 1, x + W); u++) { const k = v * M + u; if (!m[k]) continue; if (Math.abs(u - x) + Math.abs(v - y) === 1) nb++; if (!id[k]) { id[k] = n; q.push(k); } }
      if (nb > 1) b.ok = true;
    }
    b.w = b.big * 3 + b.k; b.ok = b.ok && (b.big > 0 || b.k > 9); B.push(b);
  }
  const boxes = list => { let R = list.filter(b => b && b.ok).sort((a, b) => b.w - a.w).filter((b, i, L_) => i < 3 && b.w > .15 * L_[0].w).map(b => [b.x0 * 4, b.y0 * 4, b.x1 * 4 + 4, b.y1 * 4 + 4]); for (let go = true; go;) { go = false; for (let i = 0; i < R.length && !go; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (a[0] - 48 < b[2] && b[0] - 48 < a[2] && a[1] - 48 < b[3] && b[1] - 48 < a[3]) { R[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; R.splice(j, 1); go = true; break; } } } return R; };
  return { id, B, boxes, all: boxes(B), at: p => { const X = Math.round((p.x * V.RP + N / 2) / 4), Y = Math.round((p.y * V.RP + N / 2) / 4); let b = 0, d = 20; for (let y = Math.max(0, Y - 4); y <= Math.min(M - 1, Y + 4); y++) for (let x = Math.max(0, X - 4); x <= Math.min(M - 1, X + 4); x++) if (id[y * M + x] && (x - X) ** 2 + (y - Y) ** 2 < d) { d = (x - X) ** 2 + (y - Y) ** 2; b = id[y * M + x]; } return b; } };
}
const share = (cells, f) => { if (!cells.length) return 0; let k = 0; for (const i of cells) if (f(i)) k++; return k / cells.length; };
const mix = (a, b) => { for (let i = 0; i < a.length; i++) a[i] = (a[i] * 3 + b[i] + 2) >> 2; };
const full = { f: 0, m: null, box: [0, 0, N, N], gain: 1 };
const vague = L_ => L_.length > 0 && (L_[0].s < VAGUE || (L_.length > 1 && L_[1].s > .6 * L_[0].s));
/* bij een pijl vlak naast een andere moet het netwerk zekerder zijn */
const fresh = L_ => L_.filter(p => { const d = near(p, darts, 6); return !d || (p.s > SURE && Math.hypot(p.x - d.x, p.y - d.y) > 2.5); });
const alts = (P, c) => P.filter(p => p !== c).slice(0, 2).map(p => { const q = V.scoreAt(p.x, p.y, G); return { m: q.m, n: q.n }; });
function report(type, d, rc, o) { const sc = V.scoreAt(d.x, d.y, G); send(type, { id: d.id, x: d.x, y: d.y, s: d.s, m: sc.m, n: sc.n, edge: sc.edge, vague: false, alt: [], thumb: thumb(rc, d.x, d.y), ...o }); }

async function look(img, still) {
  let dx = 0, dy = 0;
  if (base) { const d = V.drift(img, base); if (d[2] > .55) [dx, dy] = d; }
  const rc = V.rectify(img, map, dx, dy);
  if (!ref) { /* begin: alleen starten met een leeg bord */
    let P = await tips(rc, null, null, .4, [0, 1]);
    /* al gegooid voordat dit eerste beeld er was? vergelijken met het beeld van het uitlijnen, toen was het bord nog leeg */
    let E = [], bits = null; if (cal0) { const ch = V.change(rc, cal0); if (ch.f < .2) { bits = pieces(ch.o); if (bits.all.length) E = (await tips(rc, cal0, bits.all, .24, [0, 1, 2, 3])).filter(p => p.s > .34 || near(p, P, 5)).slice(0, accept); } }
    P = P.filter(p => !near(p, E, 6));
    if (E.length && !P.length) {
      if (!still || early.length !== E.length || !E.every(p => near(p, early, 2.5))) { early = E; return { want: true, P: E }; }
      const M = N / 4, all_ = strong(V.change(rc, cal0).o); ref = rc.slice(); early = []; stuck = 0; base = img; q0 = 0;
      for (const p of E) { const k = bits.at(p), own_ = k ? all_.filter(i => bits.id[i] === k) : [], d = { id: ++nid, x: p.x, y: p.y, s: p.s, cells: own_.length > 9 ? own_ : disc(p) }; darts.push(d); const zone = new Set(); for (const i of [...d.cells, ...disc(p)]) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const u = i % M + a, v = (i / M | 0) + b; if (u >= 0 && v >= 0 && u < M && v < M) zone.add(v * M + u); }
        for (const i of zone) for (let j = 0; j < 4; j++) { const q = (((i / M | 0) * 4 + j) * N + (i % M) * 4) * 3; for (let c = 0; c < 12; c++) ref[q + c] = cal0[q + c]; } } /* leeg beeld = nu, met onder de pijlen het beeld van het uitlijnen */
      clean = ref; prev = rc; settle = 0; send('clear', { first: true }); for (const d of darts) report('dart', d, rc, { late: true, vague: d.s < .5 }); say('ready'); return { want: true, P: E };
    }
    early = [];
    if (P.length && ++stuck < 8) { if (stuck > 1) say('notempty'); return { want: true, slow: stuck > 1, P }; } /* blijft het zo, dan toch beginnen: wat er nu hangt telt niet mee */
    if (!still) return { want: true, P };
    stuck = 0; ref = prev = clean = rc; base = img; q0 = 0; tune(img, 0, 0); say('ready'); send('clear', { first: true }); return { want: false, P };
  }
  let now = V.change(rc, prev);
  if (now.f > .3) { /* iemand voor het bord, telefoon verschoven of ander licht */
    if (still) stuck++; aud = null; say('blocked'); if (stuck < 4 || !still) return { want: true, slow: true, f: now.f };
    if (stuck === 4 || stuck % 12 === 0) {
      const r = await find(img); if (!r || r.q < .3) return { want: true, slow: true, f: now.f }; /* bord niet te zien: er staat echt iets voor */
      const far = Math.max(...[[0, 0], [0, -150], [150, 0], [-150, 0], [0, 150]].map(p => { const a = V.toImg(H, L, ...p), b = V.toImg(r.H, r.L, ...p); return Math.hypot(a[0] - b[0], a[1] - b[1]); })) / V.scaleAt(H, 0, 0);
      if (far > 4) { map = null; send('moved'); return { want: false }; }
      /* zelfde plek, dus alleen het licht is anders: deze stand is het nieuwe uitgangspunt */
      stuck = 0; cands = []; prev = rc; if (darts.length || wait) grey = true; else ref = rc; return { want: true, f: now.f };
    } else return { want: true, slow: true, f: now.f };
  }
  stuck = 0; const all = grey ? full : prev === ref ? now : V.change(rc, ref), quick = now.f < .045; /* quick: verandering zo klein als een pijl, dus geen arm of hand */
  /* zijn er pijlen uit het bord? de plek van de pijl is dan veranderd en lijkt weer op het lege bord */
  for (const d of darts) d.away = share(d.cells, i => now.o[i]) > .55 && (grey || share(d.cells, i => all.o[i] !== 1) > .6);
  if (still && !grey && darts.some(d => d.away)) { const E = await tips(rc, ref, pieces(darts.some(d => d.ring) ? all.o : all.m).all, .28); const T = performance.now();
    /* 'stays' = pijlen die er volgens het netwerk (punt) of volgens hun omtrek nog zitten */
    const stays = darts.filter(d => !d.away || near(d, E, 7)), chg = d => share(d.cells, i => now.o[i]) > .55, only = stays.length < darts.length && stays.every(chg);
    for (const d of darts) {
      /* er zijn pijlen weg en bij elke andere is het beeld ook veranderd: een pijl van de volgende beurt zit op of over de oude plek.
         Zit de punt nog op precies dezelfde plek, dan is het misschien een aangetikte pijl: langer wachten */
      if (only && stays.includes(d)) { const p = near(d, E, 7); d.swap = d.swap || T; d.away = T - d.swap > (p && Math.hypot(p.x - d.x, p.y - d.y) < 2.5 ? 4000 : 1200); }
      else { d.swap = 0; if (d.away && near(d, E, 7)) d.away = false; }
    } } /* punt zit er nog: alleen bedekt of geraakt */
  const away = darts.filter(d => d.away).length, left = accept - darts.length;
  if (own && performance.now() > own && still && !away) { /* zelf ingevoerd en niet gezien: huidige stand is het nieuwe uitgangspunt */
    own = 0; const cells = strong(now.m); if (now.f > .0006) { darts.push({ id: ++nid, x: 999, y: 999, s: 0, cells }); accept++; } prev = rc; cands = []; aud = null; return { want: true, P: [], f: now.f };
  }
  /* de speler haalt pijlen eruit terwijl er nog een ontbreekt: dan telt ook de twijfelplek van de laatste natelling, met een vraag erbij */
  if (away && left > 0 && spare && !wait) { const d = { id: ++nid, x: spare.x, y: spare.y, s: spare.s, cells: darts.find(q => q.away).cells, away: true }, o = spare.rc; spare = null; darts.push(d); report('dart', d, o, { late: true, vague: true }); }
  if (settle && !away) { const t = performance.now() - settle, S = strong(now.m), d = darts[darts.length - 1]; let own_ = S.length < 4; if (!own_ && d && now.box) { const near_ = new Set(), M = N / 4; for (const i of d.cells) for (let b = -6; b <= 6; b += 2) for (let a = -6; a <= 6; a += 2) near_.add(i + b * M + a); own_ = share(S, i => near_.has(i)) > (t < 450 ? .4 : .85); }
    if (own_ && now.box) { prev = rc; aud = null; if ((still && t > 120) || t > 700) settle = 0; return { want: true, P: [], f: now.f }; } if (still) settle = 0; } /* pijl trilde nog na toen hij geteld werd: stilstaand beeld overnemen */
  let P = [], hit = 0, work = null; const go = (left > 0 || own) && !wait && !away && (still || quick);
  /* nieuwe pijl: vergelijken met de vorige stand. Niets veranderd: netwerk overslaan, maar af en toe toch het hele bord nakijken */
  if (go) {
    const check = !now.box && still && ++turnNo % 9 === 0, bits = now.box ? pieces(now.m) : null;
    if ((bits && bits.all.length) || check) {
      const j = work = job(rc, prev, check ? null : bits.all); await pass(j, 0); P = fresh(peaks(j, LOW));
      if (P.length && !(P[0].s > .58 && !(P[1] && P[1].s > .3 * P[0].s))) { await pass(j, 1); P = fresh(peaks(j, LOW)); if (still && !(P.length && near(P[0], cands, 5)) && (!P.length || vague(P) || P[0].s < .5)) { await pass(j, 2); await pass(j, 3); P = fresh(peaks(j, LOW * .8)); } }
    }
    const best = P[0];
    if (best && !armed && vague(P)) { if (still) { prev = rc; aud = null; } cands = []; P = []; } /* net na het leeghalen: hand of arm die nog weggaat */
    else if (best) {
      /* duidelijk beeld: meteen melden. Anders moet de punt bij de volgende blik op dezelfde plek zitten */
      const again = near(best, cands, still ? 5 : 2);
      if ((quick && best.s > (still ? FAST : .5) && !vague(P)) || (again && (still || !vague(P))) || (still && ++tries > 3)) {
        const cells = strong(now.m), unsure = vague(P), bit = bits || pieces(now.m), took = [], had = darts.slice(), first = !darts.length && prev === ref, mass = p => { const k = bit.at(p); return k ? bit.B[k].k : 0; };
        for (const c of P) { /* meestal een nieuwe pijl, soms twee tegelijk */
          if (hit && (hit >= left || !(c.s > TWIN || (c.s > .26 && mass(c) > 14 && mass(best) > 14 && Math.hypot(c.x - best.x, c.y - best.y) > 60)) || took.includes(bit.at(c)) || Math.hypot(c.x - best.x, c.y - best.y) < 25)) continue;
          const id = bit.at(c), mine = cells.filter(i => bit.id[i] === id); took.push(id); hit++; const d = { id: ++nid, x: c.x, y: c.y, s: c.s, cells: mine.length > 9 ? mine : cells }; darts.push(d); if (own) { own = 0; accept++; d.hand = true; continue; }
          report('dart', d, rc, { vague: unsure, alt: unsure ? alts(P, c) : [] });
        }
        for (const d of darts) if (!had.includes(d) && !d.hand && work.n < 4) todo.push({ d, j: work, rest: darts.filter(q => q !== d) });
        if (first) { /* wat verder nog veranderde hoort bij het bord (schaduw, hand die net weg is): leeg beeld bijwerken */
          const M = N / 4; ref = ref.slice(); for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { let mine = false; for (let b = -3; b <= 3 && !mine; b++) for (let a = -3; a <= 3; a++) { const u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < M && v < M && bit.id[v * M + u] && P.some(p => bit.at(p) === bit.id[v * M + u])) { mine = true; break; } } if (!mine) for (let j = 0; j < 4; j++) { const k = ((y * 4 + j) * N + x * 4) * 3; for (let i = 0; i < 12; i++) ref[k + i] = rc[k + i]; } }
        }
        prev = rc; cands = []; tries = idle = 0; told = false; armed = true; aud = null; extra = []; spare = null; settle = performance.now(); audAt = 0; audOk = false;
      } else { if (!cands.length) tries = 0; cands = P; }
    } else cands = [];
    if (still) {
      if (!now.box || now.f < .0006 || performance.now() > armBy) armed = true; else if (!armed && !P.length) { prev = rc; idle = 0; aud = null; }
      if (now.box && !P.length && prev !== rc && now.f > .0004) { /* wel iets nieuws, maar geen pijlpunt */
        if (++idle > 7) { if (now.f > .002 && !told) { told = true; send('unsure', {}); } prev = rc; idle = 0; aud = null; tlAt = 0; } /* leeg beeld laten staan: de bordtelling kijkt er nog een keer naar */
      } else if (!now.box && now.ring > 3) idle = 0; /* iets in de zwarte ring: eerst bekijken, niet wegmengen */
      else if (!now.box) { idle = 0; if (!darts.length) { const same = prev === ref; mix(prev, rc); if (!same && (!all.box || odd > 3)) { ref = prev; if (odd > 3) clean = prev.slice(); odd = 0; } } else mix(prev, rc); }
    }
  } else if (!still) idle = 0;
  if (still && go && !hit && !cands.length && armed && now.ring > 3 && now.f < .045) { if (++ringN > 1) hit = await rim(rc, now); if (ringN > 24) { prev = rc; if (!darts.length) ref = rc; ringN = 0; ringC = []; aud = null; } } else { ringN = 0; ringC = []; }
  /* bord weer leeg? */
  let want = !armed || (ringN > 0 && ringN < 12) || cands.length > 0 || idle > 0 || away > 0 || hit > 0;
  if (darts.length || wait) {
    /* out = aantal keer achter elkaar dat het leeg moet lijken. Bij twijfel over het lege beeld (plain) kijkt het netwerk zonder vergelijking. */
    let out = 0, plain = grey; const same = !grey && all.f < .06, off = darts.length && darts.every(d => share(d.cells, i => now.o[i]) > .5);
    if (still && !hit) {
      if (darts.length && away === darts.length && (same || grey)) out = 2;
      else if (off) { out = away ? 3 : 8; plain = true; }
      else if (away && (same || grey)) out = 4;
      else if (!grey && all.f < .0012 && (now.box || wait) && !darts.some(d => d.ring && !d.away)) out = 3;
      else if (wait) out = 6;
    }
    let late = [];
    if (out) {
      const E = (await tips(rc, plain ? null : ref, plain || (!all.box && !all.ring) ? null : pieces(darts.some(d => d.ring) ? all.o : all.m).all, .28, [0, 1])).filter(p => p.s > .42 || near(p, darts, 9));
      const gone_ = darts.length && away === darts.length; /* elke pijl is aantoonbaar weg: wat er nu zit is van de volgende beurt */
      late = gone_ ? E : darts.length && off ? E.filter(p => !near(p, darts, 9)) : []; /* pijl van de volgende speler zit er al in */
      /* punten elders: vaak de pijlen in de hand. Pas geloven als ze lang op precies dezelfde plek zitten */
      const fixed = late.length && late.length === lates.length && late.every(p => near(p, lates, 2.5)); lates = late; aud = null;
      if (E.length !== late.length) { gone = 0; P = E; } else { want = true; if (!late.length || gone_) gone++; else if (fixed) gone += .34; else gone = 0; }
    } else { gone = 0; lates = []; }
    if (out && gone >= out) {
      /* eerst nakijken of er al een nieuwe pijl in zit, met het schone beeld van het lege bord. Anders zou die voorgoed bij het lege bord horen */
      const ch = V.change(rc, clean), bx = ch.f < .1 ? pieces(ch.o).all : []; let keep = false; if (bx.length) { const N_ = await tips(rc, clean, bx, .25, [0, 1, 2, 3]); if (N_.length) { late = N_; keep = true; } else late = []; }
      const had = darts.length, old = clean; darts = []; cands = []; gone = 0; wait = grey = told = false; ref = prev = clean = rc; swStop(); armed = keep; armBy = performance.now() + 2500; tlStop(); lates = []; aud = null; extra = []; spare = null; todo = []; send('clear', { had });
      if (!late.length) { if (++turns % 3 === 1 || Math.hypot(dx, dy) > .5) tune(img, dx, dy); }
      else if (keep || !plain) ref = prev = clean = old; /* leeg beeld klopt nog: de nieuwe pijl komt er de volgende keer vanzelf uit */
      else { grey = true; for (const c of late.slice(0, 3)) { const d = { id: ++nid, x: c.x, y: c.y, s: c.s, cells: strong(now.m) }; darts.push(d); report('dart', d, rc, { vague: true }); } }
      say('ready'); return { want: true, P: late, f: now.f };
    }
    say(away && !gone ? 'removing' : darts.length >= accept || wait ? 'full' : 'ready');
  } else say('ready');
  if (todo.length && !hit && !cands.length && !away && (still || !now.box)) { await second(still && !now.box); if (todo.length) return { want: true, P, f: now.f, dx, dy, out: away }; }
  /* rustig moment: natellen, een stapje per blik zodat een nieuwe pijl nooit hoeft te wachten */
  let seen = P;
  if (hit || cands.length || away || !still) { sw = null; swOld = []; swNone = 0; if (!force) swAt = performance.now() + (hit ? 4000 : 1500); }
  else if (clean && (sw || performance.now() > swAt)) { const r = await sweep(rc, now, img, dx, dy); if (r) return { want: r.more, P: r.P || P, f: now.f, dx, dy, out: away }; }
  if (hit || !still) { if (!still) tl = null; if (hit) { tl = null; tlOld = []; tlAt = 0; odd = 0; } }
  else if (away) { if (!spare && tlOld.length && accept > darts.length) spare = { ...tlOld[0], rc }; tl = null; }
  else if (!want && !wait && !own && accept > darts.length) { const r = await tel(rc); if (r) return { want: r.more, P: r.P || P, f: now.f, dx, dy, out: away }; }
  if (still && !want && !grey && !wait && !own && !now.box && all.box) { const r = await audit(rc, all); if (r) { want = r.more; seen = r.E || P; } }
  else if (now.box || !still) aud = null;
  return { want, slow: idle > 2, P: seen, f: now.f, dx, dy, out: away };
}
/* Zwarte ring om het speelvlak: telt als mis. Los van de gewone herkenning en strenger, want hier komen ook armen en handen binnen:
   het beeld moet stil zijn en het netwerk moet de punt drie keer achter elkaar op dezelfde plek zien. */
async function rim(rc, now) {
  const bits = pieces(now.o); if (!bits.all.length) return 0; const j = job(rc, prev, bits.all); for (let w = 0; w < 4; w++) await pass(j, w);
  const c = peaks(j, LOW, 227).find(p => Math.hypot(p.x, p.y) > 168 && !near(p, darts, 6)); if (!c || c.s < .24) { ringC = []; return 0; }
  if (ringC.length && !near(c, ringC, 4)) ringC = []; ringC.push(c); if (ringC.length < 3) return 0;
  const id = bits.at(c), all_ = strong(now.o), mine = all_.filter(i => bits.id[i] === id), d = { id: ++nid, x: c.x, y: c.y, s: c.s, cells: mine.length > 5 ? mine : all_, ring: true }; darts.push(d); if (own) { own = 0; accept++; d.hand = true; } else report('dart', d, rc);
  prev = rc; tries = idle = ringN = 0; ringC = []; told = false; aud = null; extra = []; spare = null; audAt = 0; audOk = false; return 1;
}
/* Bordtelling: elke seconde, en meteen na elke pijl. Alles wat afwijkt van het schone lege bord nog eens door het netwerk en vergelijken
   met de getelde pijlen. Alleen de veranderde stukjes, dus snel. Twee tellingen achter elkaar dezelfde extra punt = pijl erbij. */
/* Is dit punt een andere kijk op een pijl die al geteld is, maar op de verkeerde plek? (eerste blik was onzeker, daar zit nu geen punt meer, zelfde pluk) Dan verplaatsen, niet bijtellen */
function moved(c, cells, E, rc) {
  const in_ = new Set(cells), L_ = darts.filter(d => !d.hand && !d.away && d.x < 900 && d.s < .5 && c.s > d.s * .9 && !near(d, E, 6));
  const d = L_.find(d => share(d.cells, i => in_.has(i)) > .5) || L_.find(d => d.s < .4 && c.s > d.s + .03); if (!d) return false; /* tweede: heel vage plek waar nu niets meer te zien is */
  todo = todo.filter(q => q.d !== d); d.x = c.x; d.y = c.y; d.s = c.s; d.better = null; d.ring = Math.hypot(c.x, c.y) > 168 && d.ring; d.cells = cells; report('fix', d, rc, { vague: c.s < .5, alt: [] }); return true;
}
const tlStop = () => { tl = null; tlOld = []; tlAt = 0; odd = 0; };
async function tel(rc) {
  if (!clean) return null; const t = performance.now();
  if (!tl) { if (t < tlAt) return null; const m = V.change(rc, clean), bits = m.f < .2 ? pieces(m.o) : null; if (!bits || !bits.all.length) { tlAt = t + 1000; tlOld = []; odd = 0; return null; } tl = { rc, j: job(rc, clean, bits.all) }; }
  const T = tl; await pass(T.j, T.j.n); if (T.j.n < 4) return { more: true };
  tl = null; const E = peaks(T.j, .2), L_ = E.filter(p => !near(p, darts, 5) && p.s > (near(p, darts, 9) ? .6 : near(p, darts, 24) ? .52 : .3)) /* vlak naast een getelde pijl: vaak dezelfde pijl, dus strenger */, twice = L_.filter(p => { const o = near(p, tlOld, 2.5); return o && p.s + o.s > .68; }).slice(0, accept - darts.length);
  if (twice.length) {
    for (const c of twice) { const cells = body(T.rc, c); if (moved(c, cells, E, T.rc)) continue; const d = { id: ++nid, x: c.x, y: c.y, s: c.s, cells }; darts.push(d); report('dart', d, T.rc, { late: true, vague: c.s < .5, via: 'telling' }); }
    prev = rc; cands = []; idle = tries = 0; aud = null; extra = []; spare = null; tlOld = []; tlAt = 0; odd = 0; return { more: true, P: E };
  }
  tlOld = L_; if (L_.length) { tlAt = 0; if (!twice.length && ++odd > 12) { tlAt = t + 3000; } return { more: odd < 12, P: E }; }
  odd = darts.length ? 0 : odd + 1; tlAt = t + 1000; return null;
}
/* Vangnet: om de paar seconden het hele bord bekijken, los van alles wat hierboven is bijgehouden. Twee keer vergeleken met het
   schone beeld van het lege bord en twee keer zonder. Zo komt ook een pijl boven die ongemerkt in het vergelijkingsbeeld terechtkwam,
   en blijft de app nooit wachten op pijlen die allang uit het bord zijn. force = speler tikte op Kijk opnieuw. */
const swStop = () => { sw = null; swOld = []; swNone = 0; swAt = performance.now() + 2500; };
async function sweep(rc, now, img, dx, dy) {
  if (!sw) sw = { rc, a: job(rc, clean, null), b: job(rc, null, null), n: 0 };
  const s = sw; await pass(s.n % 2 ? s.b : s.a, s.n >> 1); if (++s.n < 4) return { more: force > 0 };
  sw = null; const A = peaks(s.a, .15), B = peaks(s.b, .15), k = force ? .22 : .32, at = p => (near(p, B, 5) || { s: 0 }).s, t = performance.now();
  /* bord leeg terwijl er nog pijlen geteld staan */
  if (darts.length || wait) {
    const none = !B.some(p => p.s > .3) && (grey || !A.some(p => p.s > .2)) && darts.every(d => share(d.cells, i => now.o[i]) > .3);
    swNone = none ? swNone + 1 : 0;
    if (swNone > 1) { const had = darts.length; darts = []; cands = []; gone = idle = 0; wait = grey = told = false; ref = prev = clean = s.rc; armed = true; lates = []; aud = null; extra = []; spare = null; todo = []; force = 0; swStop(); send('clear', { had }); say('ready'); return { more: true, P: [] }; }
    if (none) { swAt = 0; return { more: true, P: B }; }
  }
  /* pijl in het bord die niet geteld is */
  const L_ = accept > darts.length && !wait ? A.filter(p => p.s > k && at(p) > (force ? .12 : .2) && !near(p, darts, 9)).concat(grey ? B.filter(p => p.s > .42 && !near(p, darts, 9) && !near(p, A, 5)) : []) : [], twice = L_.filter(p => near(p, swOld, 2.5));
  if (twice.length) {
    for (const c of twice.slice(0, accept - darts.length)) { const cells = body(s.rc, c); if (moved(c, cells, A, s.rc)) continue; const d = { id: ++nid, x: c.x, y: c.y, s: c.s, cells }; darts.push(d); if (own) { own = 0; accept++; d.hand = true; } else report('dart', d, s.rc, { late: true, vague: true, via: 'ronde' }); }
    prev = rc; cands = []; aud = null; extra = []; spare = null; force = 0; swStop(); send('swept', { n: twice.length }); return { more: true, P: A };
  }
  swOld = L_; if (L_.length) { swAt = 0; return { more: true, P: A }; }
  if (force) { force = 0; send('swept', { n: 0 }); } swAt = t + 6000; return { more: false };
}
/* vakjes van de pijl: wat bij deze punt afwijkt van het lege bord */
const body = (rc, c) => { const m = V.change(rc, clean).o, bits = pieces(m), k = bits.at(c), o = k ? strong(m).filter(i => bits.id[i] === k) : []; return o.length > 9 && o.length < 1400 ? o : disc(c); };
/* vakjes rond een punt, als de omtrek van de pijl zelf niet bekend is */
const disc = p => { const M = N / 4, X = Math.round((p.x * V.RP + N / 2) / 4), Y = Math.round((p.y * V.RP + N / 2) / 4), o = []; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y < 11 && X + x >= 0 && Y + y >= 0 && X + x < M && Y + y < M) o.push((Y + y) * M + X + x); return o; };
async function audit(rc, all) {
  const t = performance.now(); if (!aud) { if (t < audAt) return { more: !audOk }; const bits = pieces(all.m); if (!bits.all.length) return null; aud = { bits, j: job(rc, ref, bits.all) }; }
  const A = aud; await pass(A.j, A.j.n); if (A.j.n < 4) return { more: !audOk };
  aud = null; const E = peaks(A.j, .2), bits = A.bits, lost = darts.filter(d => d.x < 900 && !near(d, E, 5)), free = E.filter(p => !near(p, darts, 5)); let more = false;
  /* geteld op de verkeerde plek: het netwerk ziet daar nu geen punt, maar vlakbij in dezelfde pluk wel een duidelijke */
  for (const d of lost) {
    if (d.hand) continue; const k = bits.at(d), c = free.find(p => p.s > MOVE && k && bits.at(p) === k); if (!c) { d.better = null; continue; }
    if (d.better && Math.hypot(d.better.x - c.x, d.better.y - c.y) < 2.5) { d.x = c.x; d.y = c.y; d.s = c.s; d.better = null; free.splice(free.indexOf(c), 1); report('fix', d, rc); } else { d.better = c; more = true; }
  }
  /* pijl gemist: een punt in een pluk waar nog geen pijl bij hoort, of een heel duidelijke punt. Twee keer achter elkaar gezien = tellen */
  const mine = new Set(); for (const d of darts) { if (d.x < 900) mine.add(bits.at(d)); else { const c = {}; for (const i of d.cells) if (bits.id[i]) c[bits.id[i]] = (c[bits.id[i]] || 0) + 1; for (const k in c) if (c[k] > d.cells.length * .2) mine.add(+k); } }
  const miss = accept > darts.length ? free.filter(p => !darts.some(d => d.better === p) && (p.s > .6 || !near(p, darts, 9)) && (p.s > MISS1 || (p.s > MISS2 && bits.at(p) && !mine.has(bits.at(p)) && bits.B[bits.at(p)].k > 8))) : [], old = extra; extra = miss;
  for (const c of miss) {
    if (!near(c, old, 2.5)) { more = true; continue; } if (accept <= darts.length) break; const id = bits.at(c), cells = strong(all.m), own_ = cells.filter(i => bits.id[i] === id), d = { id: ++nid, x: c.x, y: c.y, s: c.s, cells: own_.length > 9 ? own_ : cells };
    darts.push(d); prev = rc; audOk = false; more = true; report('dart', d, rc, { late: true, vague: c.s < .5, alt: [] });
  }
  const s1 = accept > darts.length ? E.find(p => p.s > SPARE && !near(p, darts, 9)) : null; spare = s1 ? { ...s1, rc } : null;
  audOk = !more; audAt = t + (more ? 200 : 1800); return { more, E: E.filter(p => p.s > .3) };
}
/* Een pijl die na een of twee blikken gemeld is, krijgt daarna rustig de overige blikken (gespiegeld, op zijn kop) op hetzelfde beeld.
   Het gemiddelde van vier is nauwkeuriger dan de eerste blik; wijst dat een ander vak aan, dan wordt de pijl verbeterd. */
async function second(quiet) {
  const { d, j, rest } = todo[0]; if (!darts.includes(d) || d.hand || d.away) { todo.shift(); return; }
  if (j.n < 4) { if (quiet && d === darts[darts.length - 1]) j.rc = prev; await pass(j, j.n); if (j.n < 4) return; }
  todo.shift(); const P = peaks(j, LOW).filter(p => { const q = near(p, rest, 6); return !q || (p.s > SURE && Math.hypot(p.x - q.x, p.y - q.y) > 2.5); }), c = P[0], here = near(d, P, 5); if (!c || (here && here !== c && c.s < 1.1 * here.s)) return;
  const a = V.scoreAt(d.x, d.y, G), b = V.scoreAt(c.x, c.y, G), v = vague(P), other = a.m !== b.m || a.n !== b.n; if (other && b.edge < 1.2 && Math.hypot(d.x - c.x, d.y - c.y) < 5) return; /* net over de draad: te krap om te verbeteren */
  d.x = c.x; d.y = c.y; d.s = c.s; aud = null;
  if (other) report('fix', d, j.rc, { vague: v, alt: v ? alts(P, c) : [] });
}
/* uitlijning bijstellen op een leeg bord */
function tune(img, dx, dy) {
  const h = V.reframe(H, -dx, -dy, 1), l = { ...L, cx: L.cx + dx, cy: L.cy + dy }, f = V.fineFit(img, h, l, G); if (!f) return;
  if (f.quality > .12 && f.quality > q0 * .7 && f.shift < 14) { H = f.H; L = f.L; map = V.rectMap(H, L); base = img; q0 = Math.max(q0 * .9, f.quality); sick = 0; ref = prev = clean = V.rectify(img, map); sw = null; send('tuned', { H, L, shift: f.shift, q: f.quality }); }
  else if (++sick >= 2) { sick = 0; send('moved'); }
}
function thumb(rc, x, y) { const S = 168, o = new Uint8ClampedArray(S * S * 4), X = Math.round(x * V.RP + N / 2) - S / 2, Y = Math.round(y * V.RP + N / 2) - S / 2; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const u = X + i, v = Y + j, k = (j * S + i) * 4, q = (v * N + u) * 3, in_ = u >= 0 && v >= 0 && u < N && v < N; for (let c = 0; c < 3; c++) o[k + c] = in_ ? rc[q + c] : 40; o[k + 3] = 255; } return o; }

const wrap = d => ({ w: d.w, h: d.h, data: new Uint8ClampedArray(d.buf) });
/* donker beeld ophelderen voordat het de netwerken in gaat */
function boost(img) { const v = []; for (let i = 0; i < img.data.length; i += 4 * 211) v.push(Math.max(img.data[i], img.data[i + 1], img.data[i + 2])); v.sort((a, b) => a - b); const p = v[v.length * .94 | 0]; return p < 150 ? Math.min(5, 205 / Math.max(20, p)) : 1; }
function lift(img, g) { if (g > 1.01) { const d = img.data; for (let i = 0; i < d.length; i += 4) { d[i] *= g; d[i + 1] *= g; d[i + 2] *= g; } } return img; }
onmessage = async e => {
  const d = e.data;
  try {
    if (d.type === 'load') { await load(d.total); send('loaded'); }
    else if (d.type === 'find') { const m = wrap(d), r = await find(lift(m, boost(m)), d.hint); calImg = r ? m : null; send('found', { r, id: d.id }); }
    else if (d.type === 'watch') { gainUp = 1; H = d.H; L = d.L; G = d.G; map = V.rectMap(H, L); wait = false; accept = 3; reset(); cal0 = calImg && d.cal ? V.rectify(calImg, V.rectMap(d.cal.H, d.cal.L)) : null; calImg = null; send('watching'); }
    else if (d.type === 'accept') { accept = darts.length + Math.max(0, d.left); if (d.wait !== undefined) wait = d.wait; }
    else if (d.type === 'hand') { const q = darts.find(x => x.id === d.id); if (q) q.hand = true; } /* speler heeft deze pijl zelf verbeterd: niet meer aankomen */
    else if (d.type === 'again') { force = 1; sw = null; swOld = []; swNone = 0; swAt = 0; } /* Kijk opnieuw */
    else if (d.type === 'own') own = d.miss ? 0 : performance.now() + 2500; /* speler voerde zelf een pijl in: een punt die nu opduikt hoort daarbij */
    else if (d.type === 'frame') { const t = performance.now(), m = wrap(d); if (!ref) gainUp = boost(m); const r = map ? await look(lift(m, gainUp), d.still) : {}; send('looked', { ...r, st: d.still, n: darts.length, ms: performance.now() - t }); }
  } catch (x) { send('error', { at: d.type, text: String(x && x.message || x) }); }
};
