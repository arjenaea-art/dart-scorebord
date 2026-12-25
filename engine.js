/* Spelregels voor x01. Puur: elke functie geeft een nieuwe toestand terug.
   Een pijl is {m, n}: m = 0 mis, 1 enkel, 2 dubbel, 3 triple; n = 1..20 of 25. Bull (50) = {m:2, n:25}. */
(function (root) {
  const pts = d => d.m * d.n;
  const label = d => !d.m ? 'Mis' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', '', 'D', 'T'][d.m] + d.n;
  const parse = s => s === 'Bull' ? { m: 2, n: 25 } : s[0] === 'T' ? { m: 3, n: +s.slice(1) } : s[0] === 'D' ? { m: 2, n: +s.slice(1) } : { m: 1, n: +s };

  /* Gangbare finishtabel voor drie pijlen, dubbel uit */
  const CHART = {};
  `170 T20 T20 Bull|167 T20 T19 Bull|164 T20 T18 Bull|161 T20 T17 Bull|160 T20 T20 D20|158 T20 T20 D19|157 T20 T19 D20|156 T20 T20 D18|155 T20 T19 D19|154 T20 T18 D20|153 T20 T19 D18|152 T20 T20 D16|151 T20 T17 D20|150 T20 T18 D18|149 T20 T19 D16|148 T20 T16 D20|147 T20 T17 D18|146 T20 T18 D16|145 T20 T15 D20|144 T20 T20 D12|143 T20 T17 D16|142 T20 T14 D20|141 T20 T19 D12|140 T20 T20 D10|139 T20 T13 D20|138 T20 T18 D12|137 T20 T19 D10|136 T20 T20 D8|135 T20 T17 D12|134 T20 T14 D16|133 T20 T19 D8|132 T20 T16 D12|131 T20 T13 D16|130 T20 T18 D8|129 T19 T16 D12|128 T18 T14 D16|127 T20 T17 D8|126 T19 T15 D12|125 T18 T13 D16|124 T20 T16 D8|123 T19 T16 D9|122 T18 T18 D7|121 T20 T11 D14|120 T20 20 D20|119 T19 T12 D13|118 T20 18 D20|117 T20 17 D20|116 T20 16 D20|115 T20 15 D20|114 T20 14 D20|113 T20 13 D20|112 T20 12 D20|111 T20 19 D16|110 T20 18 D16|109 T20 17 D16|108 T20 16 D16|107 T19 18 D16|106 T20 14 D16|105 T20 13 D16|104 T20 12 D16|103 T19 14 D16|102 T20 10 D16|101 T17 18 D16|100 T20 D20|99 T19 10 D16|98 T20 D19|97 T19 D20|96 T20 D18|95 T19 D19|94 T18 D20|93 T19 D18|92 T20 D16|91 T17 D20|90 T18 D18|89 T19 D16|88 T16 D20|87 T17 D18|86 T18 D16|85 T15 D20|84 T20 D12|83 T17 D16|82 T14 D20|81 T19 D12|80 T20 D10|79 T13 D20|78 T18 D12|77 T19 D10|76 T20 D8|75 T17 D12|74 T14 D16|73 T19 D8|72 T16 D12|71 T13 D16|70 T18 D8|69 T19 D6|68 T16 D10|67 T17 D8|66 T10 D18|65 T15 D10|64 T16 D8|63 T13 D12|62 T10 D16|61 T15 D8|52 20 D16|49 17 D16|48 16 D16|47 15 D16|46 14 D16|45 13 D16|44 12 D16|43 11 D16|42 10 D16|41 9 D16|39 7 D16|37 5 D16|35 3 D16|33 1 D16|31 15 D8|29 13 D8|27 11 D8|25 9 D8|23 7 D8|21 5 D8|19 3 D8|17 1 D8|15 7 D4|13 5 D4|11 3 D4|9 1 D4|7 3 D2|5 1 D2|3 1 D1`
    .split('|').forEach(l => { const [r, ...d] = l.split(' '); CHART[r] = d; });
  for (let r = 50; r <= 60; r++) if (!CHART[r]) CHART[r] = [String(r - 40), 'D20'];
  for (let r = 2; r <= 40; r += 2) CHART[r] = ['D' + r / 2];

  const DBL = [20, 16, 18, 12, 8, 10, 14, 4, 6, 19, 17, 15, 13, 11, 9, 7, 5, 3, 2, 1].map(n => 'D' + n).concat('Bull');
  const TRP = Array.from({ length: 20 }, (_, i) => 'T' + (20 - i));
  const SGL = Array.from({ length: 20 }, (_, i) => String(20 - i)).concat('25');
  const val = s => pts(parse(s));

  /* Aanbevolen finish, of null als het met dit aantal pijlen niet kan */
  function finish(rem, left, out) {
    if (left < 1 || rem < 1) return null;
    if (out === 'single') {
      const all = [...SGL, ...TRP, ...DBL];
      const one = all.find(s => val(s) === rem);
      if (one) return [one];
      if (left < 2) return null;
      const first = [...TRP, ...SGL, 'Bull'];
      for (const a of first) { const b = all.find(s => val(s) === rem - val(a)); if (b) return [a, b]; }
      if (left < 3) return null;
      for (const a of first) for (const b of first) { const c = all.find(s => val(s) === rem - val(a) - val(b)); if (c) return [a, b, c]; }
      return null;
    }
    const c = CHART[rem];
    if (c && c.length <= left) return c;
    if (left === 1) return DBL.find(s => val(s) === rem) ? [DBL.find(s => val(s) === rem)] : null;
    if (left === 2) for (const a of [...TRP, ...SGL, 'Bull']) { const b = DBL.find(s => val(s) === rem - val(a)); if (b) return [a, b]; }
    return null;
  }

  const newStats = () => ({ darts: 0, points: 0, d9: 0, p9: 0, high: 0, n180: 0, n140: 0, n100: 0, bestOut: 0, bestLeg: 0 });

  function create(cfg) {
    return {
      cfg, leg: 1, starter: 0, cur: 0, darts: [], turns: [], winner: null, lastLeg: null,
      players: cfg.names.map(name => ({ name, rem: cfg.start, legs: 0, legDarts: 0, s: newStats() }))
    };
  }
  const copy = s => JSON.parse(JSON.stringify(s));

  /* Stand van de lopende beurt: open | full | bust | win */
  function turn(st) {
    const from = st.players[st.cur].rem;
    let rem = from, total = 0, status = 'open', used = 0;
    for (const d of st.darts) {
      if (status !== 'open') break;
      used++; total += pts(d); rem -= pts(d);
      if (rem === 0 && (st.cfg.out === 'single' || d.m === 2)) status = 'win';
      else if (rem <= 0 || (rem === 1 && st.cfg.out !== 'single')) status = 'bust';
    }
    if (status === 'open' && st.darts.length >= 3) status = 'full';
    return { from, rem: status === 'bust' ? from : rem, total, status, used, left: 3 - used };
  }

  function add(st, d) {
    if (st.winner !== null || turn(st).status !== 'open') return st;
    const s = copy(st); s.darts.push(d); return s;
  }
  function replace(st, i, d) {
    if (!st.darts[i]) return st;
    const s = copy(st); s.darts[i] = d; s.darts.length = turn(s).used; return s;
  }

  /* Beurt afsluiten. Niet gegooide of niet geziene pijlen tellen als mis. */
  function commit(st) {
    if (st.winner !== null) return st;
    const s = copy(st), t = turn(s), p = s.players[s.cur], q = p.s;
    const scored = t.status === 'bust' ? 0 : t.total, n = t.status === 'win' ? t.used : 3;
    if (p.legDarts < 9) { q.d9 += n; q.p9 += scored; }
    p.legDarts += n; q.darts += n; q.points += scored; p.rem = t.rem;
    q.high = Math.max(q.high, scored);
    if (scored === 180) q.n180++; else if (scored >= 140) q.n140++; else if (scored >= 100) q.n100++;
    s.turns.push({ p: s.cur, darts: s.darts, scored, rem: t.rem, bust: t.status === 'bust' });
    s.darts = []; s.lastLeg = null;
    if (t.status === 'win') {
      p.legs++; q.bestOut = Math.max(q.bestOut, scored);
      q.bestLeg = q.bestLeg ? Math.min(q.bestLeg, p.legDarts) : p.legDarts;
      s.lastLeg = { p: s.cur, darts: p.legDarts, out: scored };
      if (p.legs >= s.cfg.legs) { s.winner = s.cur; return s; }
      s.leg++; s.starter = (s.starter + 1) % s.players.length; s.cur = s.starter; s.turns = [];
      s.players.forEach(x => { x.rem = s.cfg.start; x.legDarts = 0; });
    } else s.cur = (s.cur + 1) % s.players.length;
    return s;
  }
  const avg = q => q.darts ? q.points / q.darts * 3 : 0;
  const avg9 = q => q.d9 ? q.p9 / q.d9 * 3 : 0;

  root.Engine = { pts, label, parse, finish, create, turn, add, replace, commit, avg, avg9, CHART };
})(typeof window === 'undefined' ? globalThis : window);
