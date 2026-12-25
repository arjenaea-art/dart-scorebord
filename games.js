/* Alle spellen achter een gezicht. x01 staat in engine.js; hier Cricket, Rondje bord, Shanghai, Bob's 27 en High score.
   turn(st)   stand van de lopende beurt: {status: open|full|bust|win, total, left, used}
   add/replace/commit geven een nieuwe toestand terug. */
(function (root) {
  const E = root.Engine, pts = E.pts, copy = s => JSON.parse(JSON.stringify(s));
  const CRICKET = [20, 19, 18, 17, 16, 15, 25];
  const NAMES = { x01: 'X01', cricket: 'Cricket', clock: 'Rondje bord', shanghai: 'Shanghai', bob: "Bob's 27", high: 'High score' };
  const start = {
    cricket: () => ({ marks: CRICKET.map(() => 0), pts: 0 }), clock: () => ({ at: 1 }), shanghai: () => ({ pts: 0 }),
    bob: () => ({ pts: 27, out: false }), high: () => ({ pts: 0 })
  };
  const rounds = c => c.game === 'shanghai' ? 7 : c.game === 'bob' ? 21 : c.game === 'high' ? (c.rounds || 7) : Infinity;

  function create(cfg) {
    if (cfg.game === 'x01' || !cfg.game) return E.create({ ...cfg, game: 'x01' });
    return { cfg, leg: 1, starter: 0, cur: 0, round: 1, darts: [], turns: [], winner: null, lastLeg: null, tie: false,
      players: cfg.names.map(name => ({ name, legs: 0, v: start[cfg.game](), s: { darts: 0, points: 0, hits: 0, high: 0 } })) };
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
      } else { v.pts += pts(d); total += pts(d); }
      each.push(info);
    }
    if (status === 'open' && st.darts.length >= 3) status = 'full';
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
    p.s.darts += t.status === 'win' ? t.used : 3; p.s.points += Math.max(0, t.total); p.s.hits += t.hits; p.s.high = Math.max(p.s.high, t.total);
    s.turns.push({ p: s.cur, darts: s.darts, scored: total, hits: t.hits }); s.darts = [];
    if (t.status === 'win') { p.legs++; s.winner = s.cur; return s; }
    const best = () => {
      const top = Math.max(...s.players.map(x => x.v.pts)), w = s.players.map((x, i) => x.v.pts === top ? i : -1).filter(i => i >= 0);
      if (w.length === 1) { s.winner = w[0]; s.players[w[0]].legs++; } else s.tie = true;
    };
    for (let k = 0; k < s.players.length; k++) {
      s.cur = (s.cur + 1) % s.players.length; if (s.cur === s.starter) s.round++;
      if (s.round > rounds(s.cfg)) { best(); return s; }
      if (!(g === 'bob' && s.players[s.cur].v.out)) return s;
    }
    best(); return s; /* iedereen is af bij Bob's 27 */
  }

  /* Tekst voor op het scherm: groot getal, regel eronder, en waarop gegooid moet worden */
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
    return { big: v.pts, line: '', sub: 'Ronde ' + Math.min(rounds(st.cfg), st.round) + ' van ' + rounds(st.cfg) };
  }
  root.Games = { NAMES, CRICKET, create, turn, add, replace, commit, view, rounds };
})(typeof window === 'undefined' ? globalThis : window);
