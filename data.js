/* Geheugen en rekenwerk voor de statistieken.
   Een wedstrijd = { id, t (start), e (laatst gewijzigd), g spel, c {start,out,legs,rounds}, n [namen], w winnaar of null, tie, done,
                     legs: [{ w, s, T: [{ p speler, s gescoord, r over, f 0 gewoon | 1 te veel | 2 uit, d: [[m, n, x, y], ...] }] }] }
   x en y in mm vanaf de bull (20 = boven), alleen als de camera of een tik op het bord de plek gaf. */
(function (root) {
  const KEY = 'dartscorebord-db1', E = root.Engine;
  const TRAIN = ['dbl', 'gem', 'fin'];
  const pts = d => d[0] * d[1], label = d => E.label({ m: d[0], n: d[1] });

  /* ---------- wedstrijd bijhouden ---------- */
  const uid = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const start = st => ({ id: uid(), t: Date.now(), e: Date.now(), g: st.cfg.game || 'x01', c: { start: st.cfg.start || 0, out: st.cfg.out || '', legs: st.cfg.legs || 1, rounds: st.cfg.rounds || 0, ...(st.cfg.mode ? { mode: st.cfg.mode, one: st.cfg.one } : {}), ...(st.cfg.range ? { range: st.cfg.range } : {}) }, n: st.players.map(p => p.name), w: null, tie: false, done: false, legs: [{ w: null, s: 0, T: [] }] });
  const pack = d => { const o = [d.m, d.m ? d.n : 0]; if (d.x !== undefined && Math.hypot(d.x, d.y) < 260) o.push(Math.round(d.x), Math.round(d.y)); return o; };
  /* na = stand na het afsluiten van de beurt, voor = beurt zoals die was */
  function turn(rec, na, p, darts, t) {
    const L = rec.legs[rec.legs.length - 1], x = rec.g === 'x01', last = na.turns[na.turns.length - 1];
    L.T.push({ p, s: x ? (t.status === 'bust' ? 0 : t.total) : last ? last.scored : t.total, r: x ? t.rem : 0, f: t.status === 'bust' ? 1 : t.status === 'win' || t.status === 'out' ? 2 : 0, d: darts.map(pack), ...(last && last.goal ? { q: last.goal } : {}) });
    rec.e = Date.now();
    if (x ? na.lastLeg : na.winner !== null || na.tie) L.w = x ? p : na.winner;
    if (na.winner !== null || na.tie) { rec.done = true; rec.w = na.winner; rec.tie = !!na.tie; } else if (L.w !== null) rec.legs.push({ w: null, s: na.starter, T: [] });
    return rec;
  }

  /* ---------- rekenen ---------- */
  const one = r => (r <= 40 && r % 2 === 0 && r > 0) || r === 50;
  /* list = wedstrijden, name = speler, leg = nummer of undefined */
  function calc(list, name, leg) {
    const R = { games: 0, wins: 0, legs: 0, legWins: 0, turns: 0, darts: 0, points: 0, d9: 0, p9: 0, high: 0, n180: 0, n140: 0, n100: 0, n60: 0, bestOut: 0, bestLeg: 0, legDarts: [], busts: 0, att: 0, hit: 0, dbl: {}, pos: [[0, 0], [0, 0], [0, 0]], hist: [0, 0, 0, 0, 0, 0, 0],
      thrown: 0, kind: { T: 0, S: 0, D: 0, B: 0, M: 0 }, field: {}, num: {}, xy: [], typed: 0, aim: { n: 0, s20: 0, t20: 0, s5: 0, s1: 0, dx: 0, dy: 0, k: 0 }, trend: [],
      trains: 0, tr: { dbl: {}, dn: 0, dh: 0, gd: 0, gp: 0, gem: [], fn: 0, fh: 0, fbest: 0, fin: {} } };
    const throw_ = d => {
      R.thrown++; const l = label(d); R.field[l] = (R.field[l] || 0) + 1; R.kind[!d[0] ? 'M' : d[1] === 25 ? 'B' : d[0] === 3 ? 'T' : d[0] === 2 ? 'D' : 'S']++; if (d[0]) R.num[d[1]] = (R.num[d[1]] || 0) + 1;
      if (d.length > 2) R.xy.push([d[2], d[3], 1]); else if (d[0]) { R.typed++; const i = root.Vision ? root.Vision.ORDER.indexOf(d[1]) : -1, r = d[1] === 25 ? 0 : d[0] === 3 ? 103 : d[0] === 2 ? 166 : 134; if (d[1] === 25 || i >= 0) { const [x, y] = d[1] === 25 ? [0, 0] : root.Vision.pol(r, i * 18); R.xy.push([x, y, 0]); } }
    };
    for (const M of list) {
      if (M.g === 'oud') { /* tellingen uit de vorige versie van de app */
        const s = M.S[name]; if (!s) continue; R.games += s.games; R.wins += s.wins; for (const k of ['darts', 'points', 'd9', 'p9', 'n180', 'n140', 'n100']) R[k] += s[k] || 0; R.high = Math.max(R.high, s.high || 0); R.bestOut = Math.max(R.bestOut, s.bestOut || 0); if (s.bestLeg) R.bestLeg = R.bestLeg ? Math.min(R.bestLeg, s.bestLeg) : s.bestLeg;
        for (const [x, y] of s.hits || []) { const c = root.Vision.scoreAt(x, y, [6.6, 15.9, 98, 108, 161, 171]); throw_([c.m, c.n, x, y]); } if (s.darts) R.trend.push({ t: M.t, id: M.id, avg: s.points / s.darts * 3 }); continue;
      }
      const i = M.n.indexOf(name); if (i < 0) continue; const x = M.g === 'x01', train = TRAIN.includes(M.g), Q = R.tr; let md = 0, mp = 0, any = false, gd = 0, gp = 0;
      M.legs.forEach((L, k) => {
        if (leg !== undefined && leg !== k) return; let n = 0, ld = 0; const T = L.T.filter(t => t.p === i); if (!T.length) return; any = true;
        if (x) { R.legs++; if (L.w === i) R.legWins++; }
        for (const t of T) {
          R.turns++; for (const d of t.d) throw_(d);
          if (M.g === 'dbl') { const b = Q.dbl[t.q] = Q.dbl[t.q] || [0, 0]; b[0] += 3; b[1] += t.s; Q.dn += 3; Q.dh += t.s; continue; }
          if (M.g === 'fin') { const k = t.q <= 60 ? 'Tot 60' : t.q <= 100 ? '61 tot 100' : '101 tot 170', b = Q.fin[k] = Q.fin[k] || [0, 0]; b[0]++; Q.fn++; if (t.f === 2) { b[1]++; Q.fh++; Q.fbest = Math.max(Q.fbest, t.q); } continue; }
          if (M.g === 'gem') { gd += 3; gp += t.s; Q.gd += 3; Q.gp += t.s; }
          if (!x) { R.high = Math.max(R.high, t.d.reduce((a, d) => a + pts(d), 0)); continue; }
          const c = t.f === 2 ? t.d.length : 3; R.darts += c; R.points += t.s; md += c; mp += t.s; ld += c; if (n++ < 3) { R.d9 += c; R.p9 += t.s; }
          R.high = Math.max(R.high, t.s); if (t.f === 1) R.busts++; if (t.s === 180) R.n180++; else if (t.s >= 140) R.n140++; else if (t.s >= 100) R.n100++; else if (t.s >= 60) R.n60++;
          R.hist[t.s === 180 ? 6 : t.s >= 140 ? 5 : t.s >= 100 ? 4 : t.s >= 60 ? 3 : t.s >= 40 ? 2 : t.s >= 20 ? 1 : 0]++;
          let rem = t.f === 1 ? t.r : t.r + t.s;
          t.d.forEach((d, q) => {
            if (q < 3) { R.pos[q][0]++; R.pos[q][1] += pts(d); }
            if (M.c.out !== 'single' && one(rem)) { const b = rem === 50 ? 'Bull' : 'D' + rem / 2, g = R.dbl[b] = R.dbl[b] || [0, 0]; g[0]++; R.att++; if (d[0] === 2 && pts(d) === rem) { g[1]++; R.hit++; } }
            if (rem > 170) { const a = R.aim; a.n++; if (d[0] && d[1] === 20) { a.s20++; if (d[0] === 3) a.t20++; } if (d[0] && d[1] === 5) a.s5++; if (d[0] && d[1] === 1) a.s1++; if (d.length > 2 && Math.hypot(d[2], d[3] + 103) < 75) { a.k++; a.dx += d[2]; a.dy += d[3] + 103; } }
            rem -= pts(d);
          });
          if (t.f === 2) R.bestOut = Math.max(R.bestOut, t.s);
        }
        if (x && L.w === i) { R.legDarts.push(ld); R.bestLeg = R.bestLeg ? Math.min(R.bestLeg, ld) : ld; }
      });
      if (gd) R.tr.gem.push({ t: M.t, avg: gp / gd * 3, n: gd / 3 }); if (!any) continue; if (train) { R.trains++; continue; } R.games++; if (M.w === i) R.wins++; if (md) R.trend.push({ t: M.t, id: M.id, avg: mp / md * 3 });
    }
    R.avg = R.darts ? R.points / R.darts * 3 : null; R.avg9 = R.d9 ? R.p9 / R.d9 * 3 : null; R.out = R.att ? R.hit / R.att * 100 : null;
    if (R.aim.k) { R.aim.dx /= R.aim.k; R.aim.dy /= R.aim.k; }
    R.trend.sort((a, b) => a.t - b.t); R.tr.gem.sort((a, b) => a.t - b.t); R.tr.avg = R.tr.gd ? R.tr.gp / R.tr.gd * 3 : null; return R;
  }
  /* alle spelers, meeste wedstrijden eerst */
  function names(list) { const c = {}; for (const M of list) for (const n of M.g === 'oud' ? Object.keys(M.S) : M.n) c[n] = (c[n] || 0) + (M.g === 'oud' ? M.S[n].games || 1 : 1); return Object.entries(c).sort((a, b) => b[1] - a[1]).map(q => q[0]); }

  /* ---------- opslag: eerst op het toestel, daarna in het Claude-account ---------- */
  let all = {}, fout = {}, col = null, state = 'lokaal', tell = () => {}; const busy = {};
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  /* opslag van de browser vol: oudste wedstrijden alleen nog in het account laten staan */
  const write = () => { let L = Object.values(all).sort((a, b) => b.t - a.t); for (let i = 0; i < 6; i++) { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(L.map((m, i) => [m.id, i > 12 && m.fx && state === 'account' ? { ...m, fx: m.fx.map(({ b, ...q }) => q) } : m])))); return true; } catch { if (state !== 'account' || L.length < 20) return false; L = L.slice(0, L.length * .8 | 0); } } return false; };
  function init(old, cb) {
    all = read(); tell = cb || tell;
    if (old && !all.oud && Object.keys(old).length) { all.oud = { id: 'oud', t: Date.now(), e: Date.now(), g: 'oud', S: old }; write(); }
    cloud();
  }
  async function cloud() {
    try {
      const C = root.claude; if (!C || !C.use) return; const [db, user] = await Promise.all([C.use('db'), C.use('user')]); const id = user && user.id ? await user.id() : null; if (!db || !id) return;
      const c = db.collection('data/users/' + id), snap = await c.orderBy('t', 'desc').limit(1000).get(); let news = false; const there = {};
      for (const d of snap.docs) { const v = JSON.parse(JSON.stringify(d.data())); there[d.id] = v.e || 0; if (!all[d.id] || (v.e || 0) > (all[d.id].e || 0)) { all[d.id] = v; news = true; } }
      col = c; state = 'account'; if (news) write(); tell();
      for (const m of Object.values(all)) if (!(m.id in there) || (m.e || 0) > there[m.id]) await push(m.id);
    } catch { state = col ? 'account' : 'lokaal'; tell(); }
  }
  /* per wedstrijd nooit twee keer tegelijk schrijven */
  async function push(id) {
    if (!col || !all[id]) return; if (busy[id]) { busy[id] = 2; return; } busy[id] = 1;
    try { await col.doc(id).set(JSON.parse(JSON.stringify(all[id]))); } catch (e) { if (e && e.code === 'unavailable' && !push.again) { push.again = setTimeout(() => { push.again = 0; push(id); }, 4000 + Math.random() * 3000); } }
    const more = busy[id] === 2; delete busy[id]; if (more) push(id);
  }
  function put(rec) { const m = JSON.parse(JSON.stringify(rec)); m.e = Date.now(); m.legs = m.legs.filter(L => L.T.length); const F = fout[m.id] || (all[m.id] || {}).fx; if (F) m.fx = F; if (!m.legs.length) return false; all[m.id] = m; const ok = write(); push(m.id); return ok; }
  /* verbeterde pijl: wat de camera zag (z), wat het moest zijn (w) en een uitsnede van het bord (b), om de herkenning later beter te maken */
  function slip(id, s) { fout[id] = (fout[id] || (all[id] || {}).fx || []).concat(s).slice(-8); }
  function del(id) { const m = all[id]; if (!m) return; all[id] = { id, t: m.t, e: Date.now(), del: true }; write(); push(id); }
  const list = () => Object.values(all).filter(m => !m.del).sort((a, b) => b.t - a.t);
  root.Data = { start, turn, calc, names, init, put, slip, del, list, get: id => all[id], label, pts, get state() { return state; } };
})(typeof window === 'undefined' ? globalThis : window);
