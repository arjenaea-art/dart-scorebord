/* Camera naar score, in gewone JavaScript.
   Bordmaat in mm: midden = 0,0, x naar rechts, y omlaag, 20 bovenaan.
   H = matrix van 9 getallen: bord (mm) naar beeld (px). Beeld = {w, h, data} met RGBA. */
(function (root) {
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const R = { bull: 6.35, outer: 15.9, t0: 99, t1: 107, d0: 162, d1: 170, edge: 226 };
  const rad = a => a * Math.PI / 180;
  const pol = (r, deg) => [r * Math.sin(rad(deg)), -r * Math.cos(rad(deg))];
  /* Sleeppunten: draadkruisingen op buitenrand dubbelring: 5|20, 13|6, 17|3, 8|11 */
  const ANCHORS = [-9, 81, 171, 261].map(a => pol(R.d1, a));

  /* ---------- meetkunde ---------- */
  function solve(A, b) {
    const n = b.length;
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      if (Math.abs(A[p][i]) < 1e-12) return null;
      [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
      for (let j = i + 1; j < n; j++) {
        const f = A[j][i] / A[i][i];
        if (f) { for (let k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; }
      }
    }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; }
    return b;
  }
  function homography(from, to) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = from[i], [u, v] = to[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    const h = solve(A, b);
    return h && [...h, 1];
  }
  const apply = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
  function invert(m) {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
  }
  /* H na verschuiven en schalen van het beeld: u' = (u - ox) * s */
  const reframe = (H, ox, oy, s) => [
    (H[0] - ox * H[6]) * s, (H[1] - ox * H[7]) * s, (H[2] - ox * H[8]) * s,
    (H[3] - oy * H[6]) * s, (H[4] - oy * H[7]) * s, (H[5] - oy * H[8]) * s, H[6], H[7], H[8]];
  const scaleAt = (H, x, y) => { const p = apply(H, x, y), a = apply(H, x + 1, y), b = apply(H, x, y + 1); return Math.sqrt(Math.abs((a[0] - p[0]) * (b[1] - p[1]) - (a[1] - p[1]) * (b[0] - p[0]))); };

  /* Richting waarin een pijl uit het bord steekt, in beeld. (cx, cy) = midden van het hele camerabeeld. */
  function pose(H, cx, cy, size) {
    const h = [0, 1, 2].map(j => [H[j] - cx * H[6 + j], H[3 + j] - cy * H[6 + j], H[6 + j]]);
    const [p, q] = h, S = size * size;
    const n1 = (p[0] * q[0] + p[1] * q[1]) / S, d1 = p[2] * q[2];
    const n2 = (p[0] * p[0] + p[1] * p[1] - q[0] * q[0] - q[1] * q[1]) / S, d2 = p[2] * p[2] - q[2] * q[2];
    let x = -(n1 * d1 + n2 * d2) / (n1 * n1 + n2 * n2 + 1e-30);
    x = Number.isFinite(x) && x > 0 ? Math.min(1 / .3, Math.max(1 / 4, x)) : 1 / .75;
    const f = size / Math.sqrt(x);
    let r = h.map(v => [v[0] / f, v[1] / f, v[2]]);
    const l = 2 / (Math.hypot(...r[0]) + Math.hypot(...r[1])) * Math.sign(r[2][2] || 1);
    r = r.map(v => v.map(c => c * l));
    const [a, b, t] = r;
    let z = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const zl = Math.hypot(...z); z = z.map(c => -c / zl);
    const proj = (X, Y, Z) => {
      const P = [0, 1, 2].map(i => a[i] * X + b[i] * Y + z[i] * Z + t[i]);
      return [P[0] / P[2] * f + cx, P[1] / P[2] * f + cy];
    };
    /* hoek tussen kijklijn en loodlijn op het bord */
    const tl = Math.hypot(...t), cos = -(t[0] * z[0] + t[1] * z[1] + t[2] * z[2]) / tl;
    return { f, proj, angle: Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI, dist: tl };
  }

  /* ---------- score ---------- */
  const RINGS = [6.35, 15.9, 99, 107, 162, 170]; /* bull, 25, triple binnen/buiten, dubbel binnen/buiten */
  function scoreAt(x, y, G = RINGS) {
    const r = Math.hypot(x, y), a = (Math.atan2(x, -y) * 180 / Math.PI + 369) % 360;
    const n = ORDER[Math.floor(a / 18) % 20];
    let edge = Math.min(...G.map(v => Math.abs(r - v)));
    if (r > G[1] && r < G[5]) { const w = a % 18; edge = Math.min(edge, r * Math.sin(rad(Math.min(w, 18 - w)))); }
    let d;
    if (r <= G[0]) d = { m: 2, n: 25 };
    else if (r <= G[1]) d = { m: 1, n: 25 };
    else if (r > G[5]) d = { m: 0, n: 0 };
    else d = { m: r >= G[4] ? 2 : r >= G[2] && r <= G[3] ? 3 : 1, n };
    return { ...d, edge };
  }

  /* ---------- bord vinden: rood/groen van dubbel- en triplering ---------- */
  function chroma(img) {
    const n = img.w * img.h, s = new Float32Array(n), d = img.data;
    for (let i = 0, j = 0; i < n; i++, j += 4) s[i] = (d[j] - d[j + 1]) / (d[j] + d[j + 1] + d[j + 2] + 60);
    return s;
  }
  function boxBlur(src, w, h, r) {
    if (r < 1) return src;
    const t = new Float32Array(src.length), o = new Float32Array(src.length), k = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      let a = 0; const b = y * w;
      for (let x = -r; x <= r; x++) a += src[b + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { t[b + x] = a * k; a += src[b + Math.min(w - 1, x + r + 1)] - src[b + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let a = 0;
      for (let y = -r; y <= r; y++) a += t[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { o[y * w + x] = a * k; a += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; }
    }
    return o;
  }
  /* Meetpunten: +1 = moet rood zijn, -1 = groen, 0 = geen van beide */
  const SAMPLES = (() => {
    const s = [];
    for (let i = 0; i < 20; i++) {
      const e = i % 2 ? -1 : 1;
      for (const da of [-6.5, -3, 0, 3, 6.5]) {
        for (const r of [164.2, 167.8, 101.2, 104.8]) s.push([...pol(r, i * 18 + da), e]);
        for (const r of [158.5, 173.5, 95.5, 110.5]) s.push([...pol(r, i * 18 + da), 0]);
      }
      s.push([...pol(11.5, i * 18), -1]);
    }
    for (let i = 0; i < 6; i++) s.push([...pol(3, i * 60), 1]);
    return s;
  })();
  function fitScore(H, S, w, h, bias, gate, blind) {
    let a = 0, seen = 0;
    for (const [x, y, e] of SAMPLES) {
      const z = H[6] * x + H[7] * y + H[8]; if (z <= 0) return -1;
      const u = (H[0] * x + H[1] * y + H[2]) / z - .5, v = (H[3] * x + H[4] * y + H[5]) / z - .5;
      if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) continue;
      const i = u | 0, j = v | 0, fx = u - i, fy = v - j, k = j * w + i;
      let s = (S[k] * (1 - fx) + S[k + 1] * fx) * (1 - fy) + (S[k + w] * (1 - fx) + S[k + w + 1] * fx) * fy - bias;
      s = Math.max(-1, Math.min(1, s / gate)); seen++;
      a += e ? (blind ? Math.abs(s) : e * s) : -.6 * Math.abs(s);
    }
    return seen < SAMPLES.length * .8 ? -1 : a / seen * (seen / SAMPLES.length);
  }
  function nelderMead(f, x0, step, iters) {
    const n = x0.length, P = [x0.slice()];
    for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += step; P.push(p); }
    let V = P.map(f);
    for (let it = 0; it < iters; it++) {
      const o = V.map((v, i) => i).sort((a, b) => V[a] - V[b]);
      const p = o.map(i => P[i]), v = o.map(i => V[i]);
      const c = Array.from({ length: n }, (_, k) => { let s = 0; for (let i = 0; i < n; i++) s += p[i][k]; return s / n; });
      const go = t => c.map((q, k) => q + t * (p[n][k] - q));
      const r = go(-1), fr = f(r);
      if (fr < v[0]) { const e = go(-2), fe = f(e); if (fe < fr) { p[n] = e; v[n] = fe; } else { p[n] = r; v[n] = fr; } }
      else if (fr < v[n - 1]) { p[n] = r; v[n] = fr; }
      else {
        const k = go(fr < v[n] ? -.5 : .5), fk = f(k);
        if (fk < Math.min(fr, v[n])) { p[n] = k; v[n] = fk; }
        else for (let i = 1; i <= n; i++) { p[i] = p[i].map((q, j) => (q + p[0][j]) / 2); v[i] = f(p[i]); }
      }
      P.splice(0, P.length, ...p); V = v;
      if (Math.abs(V[n] - V[0]) < 1e-6 && it > 40) break;
    }
    let b = 0; V.forEach((v, i) => { if (v < V[b]) b = i; });
    return [P[b], V[b]];
  }
  function refine(img, H0, wide) {
    const { w, h } = img, S0 = chroma(img), px = scaleAt(H0, 0, 0);
    const pick = []; for (let i = 0; i < 400; i++) { const [x, y] = apply(H0, ...pol(30 + (i * 37) % 55, i * 47)); if (x > 0 && y > 0 && x < w && y < h) pick.push(S0[(y | 0) * w + (x | 0)]); }
    const srt = a => a.slice().sort((p, q) => p - q);
    const bias = pick.length ? srt(pick)[pick.length >> 1] : 0;
    let gate = .12;
    let x = ANCHORS.flatMap(p => apply(H0, ...p)), val = 0;
    const cost = (S, g) => q => { const H = homography(ANCHORS, [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]]); return H ? -fitScore(H, S, w, h, bias, g) : 1; };
    for (const [mm, step] of wide ? [[7, 14], [3.5, 6], [1.5, 3], [0, 1.2]] : [[3, 5], [1.5, 2.5], [0, 1]]) {
      const S = boxBlur(S0, w, h, Math.round(mm * px));
      const f = cost(S, gate);
      [x, val] = nelderMead(f, x, step * px, 260);
      [x, val] = nelderMead(f, x, -step * px * .5, 260);
    }
    const H = homography(ANCHORS, [[x[0], x[1]], [x[2], x[3]], [x[4], x[5]], [x[6], x[7]]]);
    return { H, quality: Math.max(0, -val) };
  }
  /* Lens: kleine ton- of kussenvervorming rond het beeldmidden. L = {k, cx, cy, f} */
  const bend = (L, u, v) => { if (!L || !L.k) return [u, v]; const x = (u - L.cx) / L.f, y = (v - L.cy) / L.f, m = 1 + L.k * (x * x + y * y); return [L.cx + x * m * L.f, L.cy + y * m * L.f]; };
  const unbend = (L, u, v) => { if (!L || !L.k) return [u, v]; const X = (u - L.cx) / L.f, Y = (v - L.cy) / L.f; let x = X, y = Y; for (let i = 0; i < 6; i++) { const m = 1 + L.k * (x * x + y * y); x = X / m; y = Y / m; } return [L.cx + x * L.f, L.cy + y * L.f]; };
  const toImg = (H, L, x, y) => bend(L, ...apply(H, x, y));
  const toBoard = (Hi, L, u, v) => apply(Hi, ...unbend(L, u, v));

  /* Laatste stap van het uitlijnen, op volle scherpte: vlak naast elke ringrand en elke draad meten.
     Een ring is maar 8 mm breed, dus hier tellen tienden van millimeters. */
  const edgeSet = G => {
    const c = [], y = [];
    for (let i = 0; i < 20; i++) {
      const e = i % 2 ? -1 : 1;
      for (let a = -7; a <= 7; a += 2) for (const [r, d] of [[G[2], 1], [G[3], -1], [G[4], 1], [G[5], -1]]) for (const o of [1, 2.2]) {
        c.push([...pol(r + d * o, i * 18 + a), e], [...pol(r - d * o, i * 18 + a), 0]);
      }
      for (const r of [101.5, 104.5, 164.5, 167]) for (const o of [1.1, 2.4]) { const t = o / r * 180 / Math.PI; c.push([...pol(r, i * 18 + 9 - t), e], [...pol(r, i * 18 + 9 + t), -e]); }
      for (const r of [45, 58, 70, 82, 91, 114, 124, 134, 144, 154]) for (const o of [1.2, 2.6]) { const t = o / r * 180 / Math.PI; y.push([...pol(r, i * 18 + 9 - t), -e], [...pol(r, i * 18 + 9 + t), e]); }
    }
    return { c, y };
  };
  function fineFit(img, H0, L0, G = RINGS) {
    const EDGE = edgeSet(G);
    const { w, h, data } = img, n = w * h, S = chroma(img), Y = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) Y[i] = data[j] * .3 + data[j + 1] * .5 + data[j + 2] * .2;
    const at = (M, u, v) => { u -= .5; v -= .5; if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) return null; const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * w + i; return (M[k] * (1 - a) + M[k + 1] * a) * (1 - b) + (M[k + w] * (1 - a) + M[k + w + 1] * a) * b; };
    const med = a => a.sort((p, q) => p - q)[a.length >> 1];
    const take = (M, L, f) => { const o = []; for (const p of L) if (f(p)) { const v = at(M, ...toImg(H0, L0, p[0], p[1])); if (v !== null) o.push(v); } return o.length > 20 ? med(o) : null; };
    const wh = take(Y, EDGE.y, p => p[2] > 0), bl = take(Y, EDGE.y, p => p[2] < 0), rd = take(S, EDGE.c, p => p[2] > 0), gr = take(S, EDGE.c, p => p[2] < 0), ze = take(S, EDGE.c, p => !p[2]);
    if ([wh, bl, rd, gr, ze].includes(null)) return null;
    const ym = (wh + bl) / 2, yh = Math.max(12, Math.abs(wh - bl) / 2), sr = Math.max(.05, rd - ze), sg = Math.max(.04, ze - gr);
    const px = scaleAt(H0, 0, 0), P0 = ANCHORS.flatMap(p => apply(H0, ...p)), clip = v => v > 1 ? 1 : v < -1 ? -1 : v;
    const make = q => [homography(ANCHORS, [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]]), { ...L0, k: q[8] / px / 40 }];
    const cost = q => {
      const [H, L] = make(q); if (!H) return 1; let a = 0, c = 0;
      for (const [x, y, e] of EDGE.c) { let v = at(S, ...toImg(H, L, x, y)); if (v === null) continue; v -= ze; v = clip(v > 0 ? v / sr : v / sg); a += e ? e * v : -Math.abs(v); c++; }
      for (const [x, y, e] of EDGE.y) { const v = at(Y, ...toImg(H, L, x, y)); if (v === null) continue; a += e * clip((v - ym) / yh); c++; }
      return c < (EDGE.c.length + EDGE.y.length) * .7 ? 1 : -a / c + .02 * (L.k / .08) ** 2;
    };
    let x = [...P0, (L0.k || 0) * px * 40], v = cost(x); const before = -v;
    for (const st of [1.4, -.8, .5, -.3]) [x, v] = nelderMead(cost, x, st * px, 340);
    const [H, L] = make(x); if (!H || Math.abs(L.k) > .2) return null;
    const shift = Math.max(...[[0, 0], [0, -103], [103, 0], [0, 103], [-103, 0]].map(p => { const a = toImg(H, L, ...p), b = toImg(H0, L0, ...p); return Math.hypot(a[0] - b[0], a[1] - b[1]); })) / px;
    return { H, L, quality: -v, before, shift };
  }

  /* H0 klopt op een paar mm en graden na: kies de draaiing waarbij rood en groen passen, dan verfijnen */
  function phase(img, H0) {
    const { w, h } = img, S = chroma(img), px = scaleAt(H0, 0, 0), Sb = boxBlur(S, w, h, Math.max(1, Math.round(2.5 * px))), bias = median(S);
    const turn = d => { const c = Math.cos(rad(d)), n = Math.sin(rad(d)); return [H0[0] * c + H0[1] * n, -H0[0] * n + H0[1] * c, H0[2], H0[3] * c + H0[4] * n, -H0[3] * n + H0[4] * c, H0[5], H0[6] * c + H0[7] * n, -H0[6] * n + H0[7] * c, H0[8]]; };
    let top = -9, at = 0; for (let d = -18; d < 18; d += 1.5) { const f = fitScore(turn(d), Sb, w, h, bias, .12) - Math.abs(d) * .002; if (f > top) { top = f; at = d; } }
    return refine(img, turn(at), false);
  }
  /* Verkleinen met gemiddelde */
  function shrink(img, k) {
    if (k >= 1) return img; const W = Math.round(img.w * k), Hh = Math.round(img.h * k), o = new Uint8ClampedArray(W * Hh * 4), a = img.w / W, b = img.h / Hh;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const x0 = x * a | 0, x1 = Math.max(x0 + 1, (x + 1) * a | 0), y0 = y * b | 0, y1 = Math.max(y0 + 1, (y + 1) * b | 0); let r = 0, g = 0, z = 0, n = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * img.w + u) * 4; r += img.data[i]; g += img.data[i + 1]; z += img.data[i + 2]; n++; } const i = (y * W + x) * 4; o[i] = r / n; o[i + 1] = g / n; o[i + 2] = z / n; o[i + 3] = 255; }
    return { w: W, h: Hh, data: o };
  }

  /* Zoek het bord zonder hulp. img liefst circa 640 px breed. */
  function findBoard(img) {
    const { w, h } = img, S = chroma(img), n = w * h, o0 = median(S);
    let red = new Float32Array(n), grn = new Float32Array(n);
    const clean = a => boxBlur(a, w, h, 1).map((v, i) => a[i] && v > .5 ? 1 : 0);
    for (let i = 0; i < n; i++) { const j = i * 4, m = Math.max(img.data[j], img.data[j + 1]); if (m > 45) { if (S[i] - o0 > .075) red[i] = 1; else if (S[i] - o0 < -.055) grn[i] = 1; } }
    red = clean(red); grn = clean(grn);
    const starts = [];
    for (const f of [.05, .09]) {
      const r = Math.round(Math.min(w, h) * f), br = boxBlur(red, w, h, r), bg = boxBlur(grn, w, h, r);
      let mx = 0; const both = new Float32Array(n);
      for (let i = 0; i < n; i++) { both[i] = Math.min(br[i], bg[i]); if (both[i] > mx) mx = both[i]; }
      if (mx < .005) continue;
      for (const lim of [.06, .14, .28]) {
      const pts = [];
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x; if ((red[i] || grn[i]) && both[i] > mx * lim) pts.push([x, y]); }
      if (pts.length < 60) continue;
      let keep = pts, mu, C;
      for (let k = 0; k < 4; k++) {
        const N = keep.length; let sx = 0, sy = 0; for (const [x, y] of keep) { sx += x; sy += y; } mu = [sx / N, sy / N];
        let a = 0, b = 0, c = 0; for (const [x, y] of keep) { const p = x - mu[0], q = y - mu[1]; a += p * p; b += p * q; c += q * q; } C = [a / N, b / N, c / N];
        const D = C[0] * C[2] - C[1] * C[1]; if (D <= 1) break;
        const nx = pts.filter(([x, y]) => { const p = x - mu[0], q = y - mu[1]; return (C[2] * p * p - 2 * C[1] * p * q + C[0] * q * q) / D < 4.2; });
        if (nx.length < 40) break; keep = nx;
      }
      /* symmetrische wortel van de covariantie: houdt 'boven' boven */
      const s = Math.sqrt(Math.max(1, C[0] * C[2] - C[1] * C[1])), t = Math.sqrt(C[0] + C[2] + 2 * s), g = Math.SQRT2 / 145 / t;
      const A = [(C[0] + s) * g, C[1] * g, (C[2] + s) * g];
      /* Bij een schuine camera ligt de bull niet in het midden van de ellips: probeer verschoven middens.
         De 'boost' houdt de dubbelring op zijn plek en verplaatst alleen het midden. */
      for (const k of [1, .87, 1.13]) for (const t of [0, .18, .34]) for (let j = 0; j < (t ? 8 : 1); j++) {
        const g = 1 / Math.sqrt(1 - t * t), cx = Math.cos(j * Math.PI / 4), cy = Math.sin(j * Math.PI / 4), q = g - 1, r = R.d1;
        const B = [1 + q * cx * cx, q * cx * cy, g * t * cx * r, q * cx * cy, 1 + q * cy * cy, g * t * cy * r, g * t * cx / r, g * t * cy / r, g];
        const M = [A[0] * k, A[1] * k, mu[0], A[1] * k, A[2] * k, mu[1], 0, 0, 1];
        starts.push([0, 1, 2].flatMap(i => [0, 1, 2].map(c => M[i * 3] * B[c] + M[i * 3 + 1] * B[3 + c] + M[i * 3 + 2] * B[6 + c])));
      }
      }
    }
    if (!starts.length) return null;
    /* Stap 1: ringen passen, kleur rood/groen telt nog niet. Stap 2: draaiing uit het rood/groen-patroon,
       dat herhaalt zich elke 36 graden: kies de stand met 20 het meest naar boven. Stap 3: verfijnen. */
    const px = median(starts.map(H => scaleAt(H, 0, 0)), 1), bias = median(S), U = S.map(v => Math.min(.25, Math.abs(v - bias)));
    const toH = q => homography(ANCHORS, [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]]);
    const flat = H => ANCHORS.flatMap(p => apply(H, ...p));
    const cost = (M, o, blind) => q => { const K = toH(q); return K ? -fitScore(K, M, w, h, o, .12, blind) : 1; };
    const M9 = boxBlur(U, w, h, Math.round(9 * px)), rough = cost(M9, 0, true);
    const ranked = starts.map(H => ({ H, v: rough(flat(H)) })).sort((a, b) => a.v - b.v).slice(0, 9).map(({ H }) => {
      let x = flat(H), v;
      for (const [mm, st] of [[9, 16], [5, 8], [2.5, 4]]) { const M = boxBlur(U, w, h, Math.round(mm * px)); [x, v] = nelderMead(cost(M, 0, true), x, st * px, 240); [x, v] = nelderMead(cost(M, 0, true), x, -st * px * .6, 240); }
      return { x, v };
    }).sort((a, b) => a.v - b.v).slice(0, 3);
    let best = null; const Sb = boxBlur(S, w, h, Math.round(2 * px));
    for (const { x } of ranked) {
      const H = toH(x); if (!H) continue;
      const turn = d => { const c = Math.cos(rad(d)), n = Math.sin(rad(d)); return [H[0] * c + H[1] * n, -H[0] * n + H[1] * c, H[2], H[3] * c + H[4] * n, -H[3] * n + H[4] * c, H[5], H[6] * c + H[7] * n, -H[6] * n + H[7] * c, H[8]]; };
      const up = d => { const K = turn(d), o = apply(K, 0, 0), t = apply(K, 0, -R.d1); return Math.abs(Math.atan2(t[0] - o[0], o[1] - t[1])); };
      let top = -9, at = 0;
      for (let d = 0; d < 36; d += 1.5) { const f = fitScore(turn(d), Sb, w, h, bias, .12); if (f > top) { top = f; at = d; } }
      const alias = Array.from({ length: 10 }, (_, i) => at + i * 36).sort((a, b) => up(a) - up(b))[0];
      const r = refine(img, turn(alias), false);
      if (r.H && (!best || r.quality > best.quality)) best = r;
    }
    return best;
  }
  const median = (a, st = 7) => { const b = Array.from(a).filter((_, i) => i % st === 0).sort((p, q) => p - q); return b[b.length >> 1]; };

  /* ---------- trilling ---------- */
    const quarter = img => { if (img.q) return img.q; const W = img.w >> 2, Hh = img.h >> 2, o = new Uint8Array(W * Hh); for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += img.data[((y * 4 + j) * img.w + x * 4 + i) * 4 + 1]; o[y * W + x] = s >> 4; } return img.q = { w: W, h: Hh, g: o }; };
  /* Verschuiving zoeken op de randen van het beeld (Lucas-Kanade). get(i) = grijswaarde. Geeft [dx, dy, aandeel dat klopt] */
  /* A en B zijn rijen grijswaarden; s = stap naar de volgende pixel, o = kleurkanaal */
  function align(w, h, A, B, s, o, step, dx, dy, max) {
    const m = Math.ceil(max) + 3, W = w * s, lim2 = 160; let P = new Int32Array(60000), n = 0;
    for (;; step++) { n = 0; let full = false;
      for (let y = m; y < h - m && !full; y += step) for (let x = m; x < w - m; x += step) { const j = (y * w + x) * s + o, gx = (B[j + s] - B[j - s]) / 2, gy = (B[j + W] - B[j - W]) / 2; if (gx * gx + gy * gy > lim2) { if (n > 59990) { full = true; break; } P[n++] = j; P[n++] = gx * 2; P[n++] = gy * 2; } }
      if (!full) break; }
    if (n < 450) return [0, 0, 0]; let inl = 0, ga = 1, of = 0; /* ook helderheid en contrast mogen verschillen */
    for (let it = 0; it < 10; it++) {
      let a0 = 0, a1 = 0, a2 = 0, a3 = 0, b1 = 0, b2 = 0, b3 = 0, c2 = 0, c3 = 0, t0 = 0, t1 = 0, t2 = 0, t3 = 0, tot = 0; inl = 0;
      const lim = it < 3 ? 80 : 30, X = Math.floor(dx), Y = Math.floor(dy), fx = dx - X, fy = dy - Y, sh = (Y * w + X) * s, k0 = (1 - fx) * (1 - fy), k1 = fx * (1 - fy), k2 = (1 - fx) * fy, k3 = fx * fy;
      for (let i = 0; i < n; i += 3) {
        const p = P[i], j = p + sh, v = A[j] * k0 + A[j + s] * k1 + A[j + W] * k2 + A[j + W + s] * k3, u = B[p]; if (v > 250 || u > 250) continue;
        const e = v - (u * ga + of); tot++; if (e > lim || e < -lim) continue; inl++;
        const gx = P[i + 1] / 2, gy = P[i + 2] / 2, z = (u - 128) / 64; a0 += gx * gx; a1 += gx * gy; a2 += gx * z; a3 += gx; b1 += gy * gy; b2 += gy * z; b3 += gy; c2 += z * z; c3 += z; t0 += gx * e; t1 += gy * e; t2 += z * e; t3 += e;
      }
      if (inl < 100) return [0, 0, 0]; const S = [[a0 * 1.0001, a1, a2, a3], [a1, b1 * 1.0001, b2, b3], [a2, b2, c2 * 1.0001, c3], [a3, b3, c3, inl * 1.0001]]; inl /= tot; const z = solve(S, [t0, t1, t2, t3]); if (!z || !isFinite(z[0] + z[1])) return [0, 0, 0];
      const k = Math.max(.4, ga); dx -= z[0] / k; dy -= z[1] / k; ga += z[2] / 64; of += z[3] - z[2] * 2; if (ga < .3 || ga > 3 || Math.abs(dx) > max || Math.abs(dy) > max) return [0, 0, 0]; if (it > 2 && Math.hypot(z[0], z[1]) < .02) break;
    }
    return [dx, dy, inl];
  }
  function drift(cur, ref) {
    const a = quarter(cur), b = quarter(ref), r = align(a.w, a.h, a.g, b.g, 1, 0, 1, 0, 0, 6);
    return align(cur.w, cur.h, cur.data, ref.data, 4, 1, 6, r[0] * 4, r[1] * 4, 27);
  }
  /* Uitsnede rond het bord. H hoort bij een beeld van W x Hh; geeft uitsnede, schaal en H/cam in uitsnede-pixels. */
  function crop(H, W, Hh, max) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let a = 0; a < 360; a += 10) { const [x, y] = apply(H, ...pol(232, a)); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const P = pose(H, W / 2, Hh / 2, Math.max(W, Hh));
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(Hh, Math.ceil(y1));
    const k = Math.min(1, max / Math.max(x1 - x0, y1 - y0));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, k, dw: Math.round((x1 - x0) * k), dh: Math.round((y1 - y0) * k), H: reframe(H, x0, y0, k), cam: { cx: (W / 2 - x0) * k, cy: (Hh / 2 - y0) * k, size: Math.max(W, Hh) * k }, angle: P.angle };
  }

  /* ---------- rechtgetrokken bordbeeld: 704 x 704, 1,5 px per mm, 20 boven ---------- */
  const RS = 704, RP = 1.5;
  /* Vooraf uitgerekend waar elke pixel in de uitsnede ligt */
  function rectMap(H, L) {
    const m = new Float32Array(RS * RS * 2); let k = 0;
    for (let y = 0; y < RS; y++) { const Y = (y + .5 - RS / 2) / RP;
      for (let x = 0; x < RS; x++) { const X = (x + .5 - RS / 2) / RP, z = H[6] * X + H[7] * Y + H[8];
        let u = (H[0] * X + H[1] * Y + H[2]) / z, v = (H[3] * X + H[4] * Y + H[5]) / z;
        if (z <= 0) u = v = -1e4; else if (L && L.k) { const a = (u - L.cx) / L.f, b = (v - L.cy) / L.f, q = 1 + L.k * (a * a + b * b); u = L.cx + a * q * L.f; v = L.cy + b * q * L.f; }
        m[k++] = u - .5; m[k++] = v - .5; } }
    m.step = scaleAt(H, 0, 0) / RP; return m;
  }
  /* RGB, 3 bytes per pixel. dx, dy: beeld is zoveel pixels verschoven */
  /* in gehele getallen (1/64 pixel): ongeveer drie keer zo snel als met kommagetallen */
  function rectify(img, map, dx = 0, dy = 0) {
    const { w, h, data: d } = img, o = new Uint8ClampedArray(RS * RS * 3), soft = map.step > 1.35, q = Math.round(map.step * .28 * 64), W = w * 4;
    if (!map.i) { const t = map.i = new Int32Array(map.length); for (let i = 0; i < t.length; i++) t[i] = Math.max(-1e6, Math.min(1e6, Math.round(map[i] * 64))); }
    const M = map.i, X0 = Math.round(dx * 64), Y0 = Math.round(dy * 64), ux = (w - 3) * 64, uy = (h - 3) * 64;
    for (let i = 0, k = 0; k < o.length; i += 2, k += 3) {
      const U = M[i] + X0, Q = M[i + 1] + Y0;
      if (U < 64 || Q < 64 || U > ux || Q > uy) { o[k] = o[k + 1] = o[k + 2] = 60; continue; }
      if (!soft) {
        const fx = U & 63, fy = Q & 63, j = ((Q >> 6) * w + (U >> 6)) * 4, l = j + W, A = (64 - fx) * (64 - fy), B = fx * (64 - fy), C = (64 - fx) * fy, D = fx * fy;
        o[k] = (d[j] * A + d[j + 4] * B + d[l] * C + d[l + 4] * D + 2048) >> 12; o[k + 1] = (d[j + 1] * A + d[j + 5] * B + d[l + 1] * C + d[l + 5] * D + 2048) >> 12; o[k + 2] = (d[j + 2] * A + d[j + 6] * B + d[l + 2] * C + d[l + 6] * D + 2048) >> 12;
      } else {
        let r = 8192, g = 8192, b = 8192;
        for (let z = 0; z < 4; z++) { const u = U + (z & 1 ? q : -q), v = Q + (z & 2 ? q : -q), fx = u & 63, fy = v & 63, j = ((v >> 6) * w + (u >> 6)) * 4, l = j + W, A = (64 - fx) * (64 - fy), B = fx * (64 - fy), C = (64 - fx) * fy, D = fx * fy;
          r += d[j] * A + d[j + 4] * B + d[l] * C + d[l + 4] * D; g += d[j + 1] * A + d[j + 5] * B + d[l + 1] * C + d[l + 5] * D; b += d[j + 2] * A + d[j + 6] * B + d[l + 2] * C + d[l + 6] * D; }
        o[k] = r >> 14; o[k + 1] = g >> 14; o[k + 2] = b >> 14;
      }
    }
    return o;
  }
  /* Ringbreedte verschilt per merk (triple 96-108 of 99-107 mm): meet waar het rood/groen echt begint en ophoudt */
  function measureRings(rc) {
    const at = (r, a) => { const u = r * Math.sin(a) * RP + RS / 2 - .5, v = -r * Math.cos(a) * RP + RS / 2 - .5, x = u | 0, y = v | 0, fx = u - x, fy = v - y; let s = 0;
      for (const [i, j, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const k = ((y + j) * RS + x + i) * 3; s += w * (rc[k] - rc[k + 1]) / (rc[k] + rc[k + 1] + rc[k + 2] + 60); } return s; };
    const line = (lo, hi) => { const o = []; for (let r = lo; r <= hi; r += .25) { let s = 0; for (let i = 0; i < 20; i++) for (const d of [-5, -2.5, 0, 2.5, 5]) s += at(r, rad(i * 18 + d)) * (i % 2 ? -1 : 1); o.push(s / 100); } return o; };
    const out = RINGS.slice(); let good = 0;
    for (const [lo, hi, i] of [[91, 114, 2], [154, 177, 4]]) {
      const p = line(lo, hi), srt = p.slice().sort((a, b) => a - b), ends = [...p.slice(0, 8), ...p.slice(-8)].sort((a, b) => a - b), base = ends[8], top = srt[Math.floor(srt.length * .92)], half = (base + top) / 2;
      if (top - base < .05) continue; let a = p.findIndex(v => v > half), z = p.length - 1; while (z > 0 && p[z] <= half) z--;
      if (a < 1 || z > p.length - 2) continue;
      const A = lo + .25 * (a - (p[a] - half) / (p[a] - p[a - 1])), Z = lo + .25 * (z + (p[z] - half) / (p[z] - p[z + 1])), [n0, n1] = [RINGS[i], RINGS[i + 1]];
      if (A > n0 - 5 && A < n0 + 2 && Z > n1 - 3.5 && Z < n1 + 3.5) { out[i] = A; out[i + 1] = Z; good++; }
    }
    /* bull: rood naar groen, en groen naar buiten */
    const c = []; for (let r = 1; r <= 24; r += .25) { let s = 0; for (let a = 0; a < 36; a++) s += at(r, rad(a * 10 + 4)); c.push(s / 36); }
    const inn = c.slice(0, 10).reduce((a, b) => a + b, 0) / 10, mid = Math.min(...c.slice(24, 56)), far = c.slice(-8).reduce((a, b) => a + b, 0) / 8;
    if (inn - mid > .08) { const h = (inn + mid) / 2, i = c.findIndex(v => v < h), r = 1 + .25 * i; if (r > 4.8 && r < 8.6) out[0] = r; }
    if (far - mid > .035) { const h = (far + mid) / 2, m = c.indexOf(mid); let i = m; while (i < c.length && c[i] < h) i++; const r = 1 + .25 * i; if (r > 13.5 && r < 19) out[1] = r; }
    out.good = good; return out;
  }
  /* Aandeel van het bord dat sterk afwijkt van het lege bord, na lichtcorrectie; m = masker per 4x4 blok */
  function change(cur, ref) {
    const n = RS / 4, m = new Uint8Array(n * n), o = new Uint8Array(n * n), lut = new Float32Array(768); let k = 0, tot = 0, ring = 0;
    /* belichting gelijktrekken: per kleur cur = a * ref + b, met uitschieters (pijlen, hand) eruit */
    for (let c = 0; c < 3; c++) {
      let a = 1, b = 0;
      for (let it = 0; it < 5; it++) {
        const lim = it < 1 ? 90 : it < 2 ? 45 : 20; let w = 0, x = 0, y = 0, xx = 0, xy = 0;
        for (let i = 97 * 3 + c; i < cur.length; i += 3 * 101) { const u = ref[i], v = cur[i]; if (u > 248 || v > 248 || u < 6 || v < 6) continue; const e = v - a * u - b; if (e > lim || e < -lim) continue; w++; x += u; y += v; xx += u * u; xy += u * v; }
        const d = w * xx - x * x; if (w < 200) break; const A = d < w * w * 60 ? a : (w * xy - x * y) / d; if (A < .4 || A > 2.5) break; a = A; b = (y - a * x) / w;
      }
      for (let i = 0; i < 256; i++) lut[c * 256 + i] = Math.max(0, Math.min(255, a * i + b));
    }
    const g = lut[256 + 128] / 128;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const X = x * 4 + 2 - RS / 2, Y = y * 4 + 2 - RS / 2; const D = X * X + Y * Y; if (D > 342 * 342) continue; const inn = D <= 262 * 262; if (inn) tot++; /* m = speelvlak, o = ook de zwarte ring met cijfers tot de rand van het bord (228 mm) */
      let s = 0; for (const [a, b] of [[0, 0], [2, 0], [0, 2], [2, 2]]) { const i = ((y * 4 + b) * RS + x * 4 + a) * 3; for (let c = 0; c < 3; c++) { const u = ref[i + c], v = cur[i + c] - lut[c * 256 + u]; if (u < 249 || v < 0) s += Math.abs(v); } }
      const v = s / 12 > 26 ? 1 : s / 12 > 11 ? 2 : 0; if (!v) continue; o[y * n + x] = v; if (inn) { m[y * n + x] = v; if (v === 1) k++; } else if (v === 1) ring++;
    }
    /* omhullende van alles wat iets afwijkt; losse blokjes (ruis) tellen niet */
    let x0 = n, y0 = n, x1 = -1, y1 = -1;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; if (!m[i]) continue; if ((m[i - 1] > 0) + (m[i + 1] > 0) + (m[i - n] > 0) + (m[i + n] > 0) < 2) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { f: k / tot, m, o, ring, gain: g, box: x1 < 0 ? null : [x0 * 4, y0 * 4, x1 * 4 + 4, y1 * 4 + 4] };
  }
  root.Vision = { solve, phase, shrink, RINGS, RS, RP, rectMap, rectify, measureRings, change, chroma, boxBlur, bend, unbend, crop, pose, ORDER, R, ANCHORS, pol, homography, apply, invert, reframe, scaleAt, scoreAt, refine, fineFit, findBoard, toImg, toBoard, drift, fitScore };
})(typeof window === 'undefined' ? globalThis : window);
