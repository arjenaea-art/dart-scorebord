/* Alle spellen achter een gezicht. x01 staat in engine.js; hier Cricket, Rondje bord, Shanghai, Bob's 27, High score
   en de trainingen: Dubbels, Gemiddelde en Finishes.
   turn(st)   stand van de lopende beurt: {status: open|full|bust|out|win (out = finish gelukt, beurt klaar), total, left, used}
   add/replace/commit geven een nieuwe toestand terug. */
(function (root) {
  const E = root.Engine, pts = E.pts, copy = s => JSON.parse(JSON.stringify(s));
  const CRICKET = [20, 19, 18, 17, 16, 15, 25];
  const NAMES = { x01: 'X01', cricket: 'Cricket', clock: 'Rondje bord', shanghai: 'Shanghai', bob: "Bob's 27", high: 'High score', dbl: 'Dubbels', gem: 'Gemiddelde', fin: 'Finishes' }, TRAIN = ['dbl', 'gem', 'fin'];
  /* bereik van de finishes, alleen getallen die met drie pijlen en een dubbel uit kunnen */
  const RANGE = { a: [2, 60], b: [61, 100], c: [101, 170], d: [2, 170] };
  const FIN = Object.fromEntries(Object.entries(RANGE).map(([k, [lo, hi]]) => [k, Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter(n => E.finish(n, 3, 'double'))]));
  const any = L => L[Math.random() * L.length | 0];
  /* waar ronde r om gaat. Bij door elkaar komt elk dubbel een keer langs voordat er een terugkomt */
  function goal(s) {
    const c = s.cfg; if (c.game === 'fin') { const L = FIN[c.range] || FIN.d; let n = any(L); if (n === s.goal) n = any(L); return n; }
    if (c.game !== 'dbl') return 0; if (c.mode === 'een') return c.one || 20; if (c.mode !== 'mix') return s.round > 20 ? 25 : s.round;
    if (!s.bag || !s.bag.length) s.bag = [...Array.from({ length: 20 }, (_, i) => i + 1), 25]; const i = Math.random() * s.bag.length | 0; return s.bag.splice(i, 1)[0];
  }
  const start = {
    cricket: () => ({ marks: CRICKET.map(() => 0), pts: 0 }), clock: () => ({ at: 1 }), shanghai: () => ({ pts: 0 }),
    bob: () => ({ pts: 27, out: false }), high: () => ({ pts: 0 }),
    dbl: () => ({ pts: 0, n: 0 }), gem: () => ({ pts: 0, n: 0 }), fin: () => ({ pts: 0, n: 0 })
  };
  const rounds = c => c.game === 'shanghai' ? 7 : c.game === 'bob' ? 21 : c.game === 'high' ? (c.rounds || 7) : c.game === 'dbl' && c.mode === 'rond' ? 21 : TRAIN.includes(c.game) ? (c.rounds || 20) : Infinity;

  function create(cfg) {
    if (cfg.game === 'x01' || !cfg.game) return E.create({ ...cfg, game: 'x01' });
    const s = { cfg, leg: 1, starter: 0, cur: 0, round: 1, darts: [], turns: [], winner: null, lastLeg: null, tie: false,
      players: cfg.names.map(name => ({ name, legs: 0, v: start[cfg.game](), s: { darts: 0, points: 0, hits: 0, high: 0 } })) };
    if (TRAIN.includes(cfg.game)) s.goal = goal(s); return s;
  }

  /* Beurt doorrekenen zonder iets vast te leggen */
  function play(st) {
    const g = st.cfg.game, v = copy(st.players[st.cur].v); let status = 'open', total = 0, used = 0, hits = 0; const each = [];
    const rest = st.players.filter((_, i) => i !== st.cur).map(p => p.v);
    for (const d of st.darts) {
      if (status !== 'open') break; used++; let info = '';
      if (g === 'cricket') {
        const k = CRICKET.indexOf(d.n);
        if (d.m && k >= 0) {
          let m = d.m; hits += m; while (m && v.marks[k] < 3) { v.marks[k]++; m--; }
          if (m && rest.some(o => o.marks[k] < 3)) { v.pts += m * d.n; total += m * d.n; }
          info = E.label(d);
        }
        if (v.marks.every(x => x >= 3) && rest.every(o => v.pts >= o.pts)) status = 'win';
      } else if (g === 'clock') {
        const goal = v.at === 21 ? 25 : v.at; if (d.m && d.n === goal) { hits++; v.at++; info = 'raak'; }
        if (v.at > 21) status = 'win';
      } else if (g === 'shanghai') {
        if (d.m && d.n === st.round) { const p = pts(d); v.pts += p; total += p; hits++; }
        const own = st.darts.slice(0, used).filter(x => x.n === st.round).map(x => x.m);
        if ([1, 2, 3].every(m => own.includes(m))) status = 'win';
      } else if (g === 'bob') {
        const goal = st.round === 21 ? 25 : st.round; if (d.m === 2 && d.n === goal) { hits++; v.pts += 2 * goal; total += 2 * goal; }
      } else if (g === 'dbl') {
        v.n++; if (d.m === 2 && d.n === st.goal) { hits++; v.pts++; info = 'raak'; }
      } else if (g === 'fin') {
        total += pts(d); const rem = st.goal - total; if (rem === 0 && d.m === 2) { status = 'out'; hits++; v.pts++; } else if (rem < 2) status = 'bust';
      } else { v.pts += pts(d); total += pts(d); }
      each.push(info);
    }
    if (status === 'open' && st.darts.length >= 3) status = 'full';
    if (g === 'fin') return { v, status, total, used, left: 3 - used, hits, each, from: st.goal, rem: status === 'bust' ? st.goal : st.goal - total };
    return { v, status, total, used, left: 3 - used, hits, each };
  }
  const turn = st => st.cfg.game === 'x01' ? E.turn(st) : play(st);

  function add(st, d) {
    if (st.cfg.game === 'x01') return E.add(st, d);
    if (st.winner !== null || st.tie || play(st).status !== 'open') return st;
    const s = copy(st); s.darts.push(d); return s;
  }
  function replace(st, i, d) {
    if (st.cfg.game === 'x01') return E.replace(st, i, d);
    if (!st.darts[i]) return st; const s = copy(st); s.darts[i] = d; s.darts.length = play(s).used; return s;
  }
  function commit(st) {
    if (st.cfg.game === 'x01') return E.commit(st);
    if (st.winner !== null || st.tie) return st;
    const s = copy(st), t = play(s), p = s.players[s.cur], g = s.cfg.game; p.v = t.v; let total = t.total;
    if (g === 'bob' && !t.hits) { const goal = s.round === 21 ? 25 : s.round; p.v.pts -= 2 * goal; total = -2 * goal; if (p.v.pts <= 0) p.v.out = true; }
    if (g === 'dbl') p.v.n += 3 - t.used; if (g === 'gem' || g === 'fin') p.v.n++; /* niet gegooide pijlen tellen als mis */
    p.s.darts += t.status === 'win' || t.status === 'out' ? t.used : 3; p.s.points += Math.max(0, t.total); p.s.hits += t.hits; p.s.high = Math.max(p.s.high, t.total);
    s.turns.push({ p: s.cur, darts: s.darts, scored: g === 'fin' && t.status !== 'out' ? 0 : g === 'dbl' ? t.hits : total, hits: t.hits, ...(s.goal ? { goal: s.goal } : {}), ...(t.status === 'bust' ? { bust: true } : {}) }); s.darts = [];
    if (t.status === 'win') { p.legs++; s.winner = s.cur; return s; }
    const best = () => {
      const top = Math.max(...s.players.map(x => x.v.pts)), w = s.players.map((x, i) => x.v.pts === top ? i : -1).filter(i => i >= 0);
      if (w.length === 1) { s.winner = w[0]; s.players[w[0]].legs++; } else s.tie = true;
    };
    const round = s.round;
    for (let k = 0; k < s.players.length; k++) {
      s.cur = (s.cur + 1) % s.players.length; if (s.cur === s.starter) s.round++;
      if (s.round > rounds(s.cfg)) { best(); return s; }
      if (s.round !== round && TRAIN.includes(g)) s.goal = goal(s);
      if (!(g === 'bob' && s.players[s.cur].v.out)) return s;
    }
    best(); return s; /* iedereen is af bij Bob's 27 */
  }

  /* Tekst voor op het scherm: groot getal, regel eronder, en waarop gegooid moet worden */
  const D_ = n => n === 25 ? 'Bull' : 'D' + n, nl = v => v.toFixed(1).replace('.', ',');
  function view(st, i) {
    const g = st.cfg.game, p = st.players[i], on = i === st.cur;
    if (g === 'x01') {
      const t = on ? E.turn(st) : null, rem = on ? t.rem : p.rem, f = E.finish(rem, on ? t.left : 3, st.cfg.out);
      return { big: rem, line: on && t.status === 'bust' ? 'Te veel' : on && t.status === 'win' ? 'Uit!' : f && on && t.status === 'open' ? f.join(' ') : '', sub: 'Gem. ' + E.avg(p.s).toFixed(1).replace('.', ',') };
    }
    const t = on ? play(st) : null, v = on ? t.v : p.v, goal = n => n === 21 ? 'Bull' : String(n);
    if (g === 'cricket') return { big: v.pts, line: on && t.status === 'win' ? 'Gewonnen!' : '', sub: 'Rake pijlen ' + (p.s.hits + (on ? t.hits : 0)), marks: v.marks };
    if (g === 'clock') return { big: v.at > 21 ? 'Klaar' : goal(v.at), line: on && v.at <= 21 ? 'gooi ' + goal(v.at) : '', sub: `${Math.min(21, v.at) - 1} van 21` };
    if (g === 'shanghai') return { big: v.pts, line: on ? 'gooi op ' + st.round : '', sub: 'Ronde ' + Math.min(7, st.round) + ' van 7' };
    if (g === 'bob') return { big: v.pts, line: p.v.out ? 'Af' : on ? 'gooi ' + (st.round === 21 ? 'Bull' : 'D' + st.round) : '', sub: 'Ronde ' + Math.min(21, st.round) + ' van 21' };
    if (TRAIN.includes(g)) {
      const R = rounds(st.cfg), at = `Beurt ${Math.min(R, st.round)} van ${R}`, live = i === st.cur && st.winner === null && !st.tie;
      if (g === 'dbl') return { big: live ? D_(st.goal) : `${v.pts}x`, line: '', sub: `${v.pts} van ${v.n} raak${v.n ? `, ${Math.round(v.pts / v.n * 100)}%` : ''}`, sub2: at };
      if (g === 'gem') { const n = v.n * 3 + (on ? t.used : 0); return { big: nl(n ? v.pts / n * 3 : 0), line: '', sub: `Totaal ${v.pts}`, sub2: at }; }
      const f = live && t.status === 'open' ? E.finish(t.rem, t.left, 'double') : null;
      return { big: live ? t.rem : v.pts, line: !live ? '' : t.status === 'out' ? 'Uit!' : t.status === 'bust' ? 'Te veel' : f ? f.join(' ') : t.status === 'open' ? 'Kan niet meer' : '', sub: `${v.pts} van ${v.n + (live && t.status === 'out' ? 1 : 0)} uit`, sub2: at };
    }
    return { big: v.pts, line: '', sub: 'Ronde ' + Math.min(rounds(st.cfg), st.round) + ' van ' + rounds(st.cfg) };
  }
  root.Games = { TRAIN, FIN, NAMES, CRICKET, create, turn, add, replace, commit, view, rounds };
})(typeof window === 'undefined' ? globalThis : window);
