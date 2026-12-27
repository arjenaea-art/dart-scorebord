/* Dartbord tekenen en het statistiekenscherm. Rekenwerk zit in data.js. */
(function (root) {
  const V = root.Vision, D = root.Data, E = root.Engine, G = root.Games, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const COL = ['var(--hot)', 'var(--mint)', 'var(--sky)', 'var(--amb)'], HEX = ['#ff2e63', '#14e6b4', '#38a9ff', '#ffb020'];
  const nl = (v, d = 1) => v === null || v === undefined || !isFinite(v) ? '-' : v.toFixed(d).replace('.', ','), pc = (a, b, d = 0) => b ? nl(a / b * 100, d) + '%' : '-';

  /* ---------- bord ---------- */
  const q2 = (r, a) => V.pol(r, a).map(v => v.toFixed(2)).join(' ');
  const wedge = (a, b, i) => { const s = i * 18 - 9, e = s + 18; return `M${q2(a, s)}L${q2(b, s)}A${b} ${b} 0 0 1 ${q2(b, e)}L${q2(a, e)}A${a} ${a} 0 0 0 ${q2(a, s)}Z`; };
  const SKIN = { live: ['#10165c', '#c9d2ff', '#ff2e63', '#14e6b4', '#060827', '#f3f5ff'], dim: ['#0b1050', '#1b2380', '#2f39a8', '#2a3399', '#070a33', '#a9b3f2'] };
  function board(kind = 'live', extra = '', nums = n => '') {
    const [dk, lt, a, b, rim, tx] = SKIN[kind], ring = (r0, r1, c0, c1) => V.ORDER.map((n, i) => `<path data-s="${n}" fill="${i % 2 ? c1 : c0}" d="${wedge(r0, r1, i)}"/>`).join('');
    return `<svg class="bd" viewBox="-212 -212 424 424" role="img" aria-label="Dartbord"><circle r="212" fill="${rim}"/>${ring(15.9, 170, dk, lt)}${ring(98, 108, a, b)}${ring(161, 171, a, b)}<circle r="15.9" fill="${b}"/><circle r="6.6" fill="${a}"/>${V.ORDER.map((n, i) => { const [x, y] = V.pol(191, i * 18); return `<text x="${x.toFixed(1)}" y="${(y + 9).toFixed(1)}" text-anchor="middle" font-size="26" font-weight="800" font-family="Tektur,Arial Narrow,sans-serif" style="font-stretch:75%" fill="${tx}">${nums(n) || n}</text>`; }).join('')}${extra}<g class="pins"></g></svg>`;
  }
  const lines = `<svg viewBox="-212 -212 424 424" aria-hidden="true"><g fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="1">${[6.6, 15.9, 98, 108, 161, 171].map(r => `<circle r="${r}"/>`).join('')}${V.ORDER.map((n, i) => `<path d="M${q2(15.9, i * 18 + 9)}L${q2(171, i * 18 + 9)}"/>`).join('')}</g></svg>`;

  /* ---------- heatmap ---------- */
  const RAMP = [[0, 60, 40, 255, 0], [.12, 84, 44, 255, 130], [.34, 214, 32, 190, 205], [.58, 255, 46, 99, 235], [.8, 255, 176, 32, 250], [1, 255, 255, 236, 255]];
  const ramp = v => { let i = 1; while (i < RAMP.length - 1 && v > RAMP[i][0]) i++; const a = RAMP[i - 1], b = RAMP[i], t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0]))); return [1, 2, 3, 4].map(k => a[k] + (b[k] - a[k]) * t); };
  function heat(c, xy) {
    const S = 212, n = c.width = c.height = S, g = c.getContext('2d'), F = new Float32Array(S * S), cam = xy.filter(p => p[2]).length, sg = cam < 25 ? 6 : cam < 120 ? 5 : cam < 500 ? 4 : 3.3; let top = 0;
    for (const [x, y, real] of xy) { const s = real ? sg : 7, r = Math.ceil(s * 3), X = (x + 212) / 2, Y = (y + 212) / 2, w = 1 / (s * s); for (let v = Math.max(0, Math.floor(Y - r)); v <= Math.min(S - 1, Y + r); v++) for (let u = Math.max(0, Math.floor(X - r)); u <= Math.min(S - 1, X + r); u++) F[v * S + u] += w * Math.exp(-((u - X) ** 2 + (v - Y) ** 2) / (2 * s * s)); }
    for (const v of F) if (v > top) top = v; const d = g.createImageData(S, S); if (top) for (let i = 0; i < F.length; i++) { const p = ramp(Math.pow(F[i] / top, .72)); d.data[i * 4] = p[0]; d.data[i * 4 + 1] = p[1]; d.data[i * 4 + 2] = p[2]; d.data[i * 4 + 3] = p[3]; } g.putImageData(d, 0, 0); return n;
  }
  /* vakken gekleurd naar hoe vaak ze geraakt zijn, met percentage per getal op de rand */
  function zones(R) {
    const F = R.field, f = l => F[l] || 0, top = Math.max(1, ...V.ORDER.flatMap(n => [f('' + n), f('T' + n) * 1.6, f('D' + n) * 1.6]), f('25'), f('Bull')), col = v => { const p = ramp(Math.pow(v / top, .6)); return `rgba(${p.slice(0, 3).map(Math.round)},${(p[3] / 255).toFixed(2)})`; };
    let o = ''; V.ORDER.forEach((n, i) => { o += `<path fill="${col(f('' + n))}" d="${wedge(15.9, 98, i)}"/><path fill="${col(f('' + n))}" d="${wedge(108, 161, i)}"/><path fill="${col(f('T' + n) * 1.6)}" d="${wedge(98, 108, i)}"/><path fill="${col(f('D' + n) * 1.6)}" d="${wedge(161, 171, i)}"/>`; });
    o += `<circle r="15.9" fill="${col(f('25'))}"/><circle r="6.6" fill="${col(f('Bull'))}"/>`;
    o += V.ORDER.map((n, i) => { const k = R.num[n] || 0; if (!k) return ''; const [x, y] = V.pol(134, i * 18), v = k / R.thrown * 100; return v < .5 ? '' : `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" font-size="15" font-weight="700" font-family="Saira Semi Condensed,sans-serif" fill="#fff" stroke="#060827" stroke-width="3.5" paint-order="stroke">${Math.round(v)}%</text>`; }).join('');
    return board('dim', o);
  }

  /* ---------- grafieken ---------- */
  function lineChart(series, o = {}) {
    const W = o.w || 340, Hh = 190, l = 36, r = 14, t = 14, b = 24, n = Math.max(2, ...series.map(s => s.v.length)), all = series.flatMap(s => s.v), hi = o.max || Math.ceil(Math.max(...all, 10) / 10) * 10, lo = o.min === undefined ? Math.max(0, Math.floor(Math.min(...all) / 10) * 10 - 10) : o.min, X = i => l + (W - l - r) * i / (n - 1), Y = v => t + (Hh - t - b) * (1 - (v - lo) / (hi - lo || 1));
    const g = [lo, (lo + hi) / 2, hi].map(v => `<path d="M${l} ${Y(v).toFixed(1)}H${W - r}" stroke="#333da3"/><text x="${l - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${Math.round(v)}</text>`).join('');
    return `<svg class="line" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(o.label || 'Grafiek')}">${g}${series.map(s => `<path d="M${s.v.map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L')}" fill="none" stroke="${s.c}" stroke-width="3" stroke-linejoin="round"/>${s.v.length < 40 ? s.v.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${i === s.v.length - 1 ? 5 : 3}" fill="${s.c}"/>`).join('') : ''}`).join('')}<text x="${l}" y="${Hh - 5}">${esc(o.from || '')}</text><text x="${W - r}" y="${Hh - 5}" text-anchor="end">${esc(o.to || '')}</text></svg>`;
  }
  const bars = (L, k) => { const m = Math.max(...L.map(q => q[1]), 1e-9); return `<div class="bars">${L.map(([n, v, t, c]) => `<b>${esc(n)}</b><i style="--w:${(v / m * 100).toFixed(1)}%${c || k ? `;--k:${c || k}` : ''}"></i><span>${esc(t)}</span>`).join('')}</div>`; };
  const KIND = [['T', 'Triple', 'var(--hot)'], ['D', 'Dubbel', 'var(--mint)'], ['B', 'Bull', 'var(--amb)'], ['S', 'Enkel', 'var(--sky)'], ['M', 'Mis', '#6c77c9']];
  const HIST = ['0 tot 19', '20 tot 39', '40 tot 59', '60 tot 99', '100 tot 139', '140 tot 179', '180'];

  /* ---------- scherm ---------- */
  let back = null, view = 'all', who = '', leg, days = 0, game = '', live = null, mode = 'warm', open = null, sure = 0;
  const list = () => { const L = D.list(); if (live && live.legs.some(l => l.T.length) && !L.some(m => m.id === live.id && m.e >= live.e)) return [live, ...L.filter(m => m.id !== live.id)]; return L; };
  const date = t => { const d = new Date(t), n = new Date(), y = new Date(n); y.setDate(n.getDate() - 1); const h = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); return (d.toDateString() === n.toDateString() ? 'Vandaag' : d.toDateString() === y.toDateString() ? 'Gisteren' : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' })) + ', ' + h; };
  const TR = m => G.TRAIN.includes(m.g), yield_ = (m, n) => { const q = D.calc([m], n).tr; return m.g === 'dbl' ? pc(q.dh, q.dn) : m.g === 'gem' ? nl(q.avg) : `${q.fh}/${q.fn}`; };
  const what = m => m.g === 'oud' ? 'Eerdere partijen' : m.g === 'x01' ? String(m.c.start) : TR(m) ? G.NAMES[m.g] + (m.g === 'dbl' && m.c.mode === 'rond' ? '' : m.g === 'dbl' && m.c.mode === 'een' ? ' ' + E.label({ m: 2, n: m.c.one }) : `, ${m.c.rounds} beurten`) : G.NAMES[m.g];
  const legsOf = (m, i) => m.legs.filter(l => l.w === i).length;
  const result = m => m.n.length < 2 ? '' : m.g === 'x01' ? m.n.map((_, i) => legsOf(m, i)).join('-') : m.tie ? 'gelijk' : m.w === null ? '' : '';
  const tog = (id, L, on) => `<div class="tog" id="${id}">${L.map(([v, t]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(on)}">${esc(t)}</button>`).join('')}</div>`;

  function heatBox(R) {
    const real = R.xy.length - R.typed; return `<div class="heat"><div class="bx">${mode === 'warm' ? board('dim') + '<canvas></canvas>' + lines : zones(R)}</div>${tog('hmode', [['warm', 'Heatmap'], ['vak', 'Procent per vak']], mode)}<p class="note">${R.thrown} ${R.thrown === 1 ? 'pijl' : 'pijlen'}${mode === 'warm' && R.typed ? `, ${R.typed} zonder camera (midden van het vak)` : ''}</p></div>`;
  }
  const fill = R => { const c = $('sbody').querySelector('.heat canvas'); if (c) heat(c, R.xy); };
  const big = L => `<dl class="big">${L.map(([k, v]) => `<div><dd>${esc(v)}</dd><dt>${esc(k)}</dt></div>`).join('')}</dl>`;
  function where(R) {
    if (!R.thrown) return ''; const F = Object.entries(R.field).filter(q => q[0] !== 'Mis').sort((a, b) => b[1] - a[1]).slice(0, 8);
    return `<section><h3>Waar je gooit</h3><div class="mix" aria-hidden="true">${KIND.filter(k => R.kind[k[0]]).map(k => `<i style="--w:${R.kind[k[0]]};--k:${k[2]}"></i>`).join('')}</div><ul class="key">${KIND.map(k => `<li style="--k:${k[2]}">${k[1]} ${pc(R.kind[k[0]], R.thrown)}</li>`).join('')}</ul></section><section><h3>Meest geraakt</h3>${bars(F.map(([l, n]) => [l, n, `${pc(n, R.thrown)} (${n})`, l[0] === 'T' ? 'var(--hot)' : l[0] === 'D' || l === 'Bull' ? 'var(--mint)' : 'var(--sky)']))}</section>`;
  }
  function aim(R) {
    const a = R.aim; if (a.n < 9) return ''; const s = (v, p, m) => Math.abs(v) < 2.5 ? '' : `${nl(Math.abs(v), 0)} mm ${v > 0 ? p : m}`, off = [s(a.dx, 'naar rechts', 'naar links'), s(a.dy, 'te laag', 'te hoog')].filter(Boolean);
    return `<section><h3>Mikken op de 20</h3>${bars([['20', a.s20, pc(a.s20, a.n), 'var(--mint)'], ['T20', a.t20, pc(a.t20, a.n), 'var(--hot)'], ['5', a.s5, pc(a.s5, a.n), '#6c77c9'], ['1', a.s1, pc(a.s1, a.n), '#6c77c9']])}<p class="note" style="margin-top:10px">Pijlen bij meer dan 170 over.${a.k >= 15 ? (off.length ? ` Gemiddeld zit je ${off.join(' en ')} van de triple 20.` : ' Gemiddeld zit je precies rond de triple 20.') : ''}</p></section>`;
  }
  const hist = R => R.turns && R.darts && R.hist.some(Boolean) ? `<section><h3>Scores per beurt</h3>${bars(HIST.map((h, i) => [h, R.hist[i], pc(R.hist[i], R.hist.reduce((a, b) => a + b, 0)) + ` (${R.hist[i]})`]).reverse())}</section>` : '';
  const dbl = R => { const L = Object.entries(R.dbl).sort((a, b) => b[1][0] - a[1][0]).slice(0, 8); return L.length ? `<section><h3>Uitgooien</h3>${bars(L.map(([l, [n, h]]) => [l, h / n, `${h} van ${n}, ${pc(h, n)}`]))}<p class="note" style="margin-top:10px">Raak van alle pijlen waarmee je uit kon.</p></section>` : ''; };
  const posAvg = R => R.pos[0][0] ? `<section><h3>Gemiddeld per pijl</h3>${bars(R.pos.map(([n, p], i) => [['Eerste', 'Tweede', 'Derde'][i], n ? p / n : 0, nl(n ? p / n : 0)]), 'var(--amb)')}</section>` : '';

  /* de drie trainingen */
  function train(R) {
    const q = R.tr; let o = ''; const D_ = n => E.label({ m: 2, n: +n });
    if (q.dn) { const B = Object.entries(q.dbl).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0] || b[1][0] - a[1][0]); o += `<section><h3>Dubbels trainen</h3>${bars(B.map(([n, [a, h]]) => [D_(n), h / a, `${pc(h, a)} (${h} van ${a})`]))}<p class="note" style="margin-top:10px">Samen ${q.dh} van ${q.dn} raak, ${pc(q.dh, q.dn)}.</p></section>`; }
    if (q.fn) { const K = ['Tot 60', '61 tot 100', '101 tot 170'].filter(k => q.fin[k]); o += `<section><h3>Finishes trainen</h3>${bars(K.map(k => [k, q.fin[k][1] / q.fin[k][0], `${pc(q.fin[k][1], q.fin[k][0])} (${q.fin[k][1]} van ${q.fin[k][0]})`]), 'var(--hot)')}<p class="note" style="margin-top:10px">Samen ${q.fh} van ${q.fn} uit.${q.fbest ? ` Hoogste: ${q.fbest}.` : ''}</p></section>`; }
    if (q.gd) { const G_ = q.gem.slice(-30); o += `<section><h3>Gemiddelde trainen</h3>${G_.length > 1 ? lineChart([{ v: G_.map(z => z.avg), c: '#38a9ff' }], { label: 'Gemiddelde per training', from: date(G_[0].t).split(',')[0], to: date(G_[G_.length - 1].t).split(',')[0] }) : ''}<p class="note" style="margin-top:10px">Gemiddeld ${nl(q.avg)} over ${q.gd / 3} beurten.</p></section>`; }
    return o;
  }
  function drawAll(L) {
    const now = Date.now(), from = days === 1 ? new Date().setHours(0, 0, 0, 0) : days ? now - days * 864e5 : 0, games = [...new Set(L.map(m => m.g === 'oud' ? 'x01' : m.g))]; if (game && !games.includes(game)) game = '';
    const S = L.filter(m => m.t >= from && (!game || (m.g === 'oud' ? 'x01' : m.g) === game)), R = D.calc(S, who), x = R.darts > 0;
    const only = R.trains && !R.games, t_ = R.tr, k = only ? [['Trainingen', R.trains], ['Pijlen', R.thrown], ...(t_.dn ? [['Dubbels raak', pc(t_.dh, t_.dn)]] : []), ...(t_.gd ? [['Gemiddelde', nl(t_.avg)]] : []), ...(t_.fn ? [['Uitgegooid', pc(t_.fh, t_.fn)]] : [])] : x ? [['Gemiddelde', nl(R.avg)], ['Eerste 9', nl(R.avg9)], ['Uitgooien', R.att ? nl(R.out, 0) + '%' : '-'], ['Gewonnen', pc(R.wins, R.games)], ['Triple 20', pc(R.field.T20 || 0, R.thrown, 1)], ['Pijlen', R.thrown || R.darts], ['180', R.n180], ['140 of meer', R.n140], ['100 of meer', R.n100], ['Hoogste beurt', R.high || '-'], ['Hoogste finish', R.bestOut || '-'], ['Pijlen in beste leg', R.bestLeg || '-']] : [['Partijen', R.games], ['Gewonnen', pc(R.wins, R.games)], ['Pijlen', R.thrown], ['Hoogste beurt', R.high || '-'], ['Triples', pc(R.kind.T, R.thrown)], ['Mis', pc(R.kind.M, R.thrown)]];
    const T = R.trend.slice(-30);
    $('sbody').innerHTML = `<div class="chips" id="sdays">${[[0, 'Alles'], [1, 'Vandaag'], [7, '7 dagen'], [30, '30 dagen']].map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${days === v}">${t}</button>`).join('')}${games.length > 1 ? ['', ...games].map(g => `<button type="button" data-g="${g}" aria-pressed="${game === g}">${g ? esc(G.NAMES[g]) : 'Alle spellen'}</button>`).join('') : ''}</div>`
      + (R.games || R.trains ? heatBox(R) + big(k) + `<div class="cols">${train(R)}${where(R)}${aim(R)}${hist(R)}${dbl(R)}${T.length > 1 ? `<section><h3>Verloop van je gemiddelde</h3>${lineChart([{ v: T.map(q => q.avg), c: '#14e6b4' }], { label: 'Gemiddelde per wedstrijd', from: date(T[0].t).split(',')[0], to: date(T[T.length - 1].t).split(',')[0] })}</section>` : ''}${posAvg(R)}</div>` : '<p class="note">Geen pijlen in deze periode.</p>')
      + `<p class="note">Bewaard op dit apparaat.</p>`;
    fill(R);
  }
  function drawList(L) {
    const S = L.filter(m => m.g === 'oud' ? false : m.n.includes(who));
    $('sbody').innerHTML = S.length ? `<div class="rows">${S.slice(0, 200).map(m => { const i = m.n.indexOf(who), R = D.calc([m], who), won = m.done && m.w === i, tr = TR(m); return `<button type="button" data-m="${esc(m.id)}" style="border-left:8px solid ${m.n.length < 2 ? 'var(--sky)' : !m.done ? 'var(--line)' : won ? 'var(--mint)' : 'var(--hot)'}"><span>${esc(what(m))}${m.n.length > 1 ? ' tegen ' + esc(m.n.filter((_, k) => k !== i).join(', ')) : ', alleen'}</span><small>${date(m.t)}${R.avg !== null ? `, gemiddelde ${nl(R.avg)}` : ''}${m.done ? '' : m === live ? ', bezig' : ', niet afgemaakt'}</small><span class="sc">${esc(m.g === 'x01' && m.n.length === 2 ? legsOf(m, i) + '-' + legsOf(m, 1 - i) : tr ? yield_(m, who) : m.n.length < 2 ? '' : m.tie ? 'Gelijk' : m.done ? (won ? 'Winst' : 'Verlies') : '')}</span></button>`; }).join('')}</div>` : '<p class="note">Nog geen wedstrijden met deze naam.</p>';
  }
  /* vergelijking van de spelers; ook gebruikt op het uitslagscherm */
  function compare(m, lg) {
    const R = m.n.map(n => D.calc([m], n, lg)), x = m.g === 'x01', row = (t, f, best) => { const v = R.map(f), s = v.map(q => q[1]), b = best && m.n.length > 1 ? Math[best](...s.filter(q => q !== null)) : null; return `<tr><td>${t}</td>${v.map(q => `<td class="${b !== null && q[1] === b && s.filter(z => z === b).length === 1 ? 'top' : ''}">${esc(q[0])}</td>`).join('')}</tr>`; }, num = (v, d) => [nl(v, d), v];
    return `<table class="cmp"><thead><tr><th></th>${m.n.map((n, i) => `<th style="--c:${COL[i]}">${esc(n)}</th>`).join('')}</tr></thead><tbody>${(x ? [lg === undefined && m.c.legs > 1 ? row('Legs', r => [r.legWins, r.legWins], 'max') : '', row('Gemiddelde', r => num(r.avg), 'max'), row('Eerste 9', r => num(r.avg9), 'max'), row('Hoogste beurt', r => [r.high, r.high], 'max'), row('180', r => [r.n180, r.n180], 'max'), row('140 of meer', r => [r.n140, r.n140], 'max'), row('100 of meer', r => [r.n100, r.n100], 'max'), m.c.out === 'single' ? '' : row('Uitgooien', r => [r.att ? `${r.hit}/${r.att}` : '-', r.out], 'max'), row('Hoogste finish', r => [r.bestOut || '-', r.bestOut || null], 'max'), row(lg === undefined ? 'Beste leg' : 'Pijlen', r => lg === undefined ? [r.bestLeg || '-', r.bestLeg || null] : [r.darts, null], 'min')]
      : m.g === 'dbl' ? [row('Raak', r => [pc(r.tr.dh, r.tr.dn), r.tr.dh], 'max'), row('Dubbels', r => [`${r.tr.dh} van ${r.tr.dn}`, null])]
      : m.g === 'fin' ? [row('Uitgegooid', r => [`${r.tr.fh} van ${r.tr.fn}`, r.tr.fh], 'max'), row('Procent', r => [pc(r.tr.fh, r.tr.fn), null]), row('Hoogste finish', r => [r.tr.fbest || '-', r.tr.fbest || null], 'max')]
      : m.g === 'gem' ? [row('Gemiddelde', r => num(r.tr.avg), 'max'), row('Beurten', r => [r.tr.gd / 3, null]), row('Hoogste beurt', r => [r.high, r.high], 'max')]
      : [row('Hoogste beurt', r => [r.high, r.high], 'max'), row('Pijlen', r => [r.thrown, null])]).join('')}${row('Triples', r => [pc(r.kind.T, r.thrown), r.thrown ? r.kind.T / r.thrown : null], 'max')}${row('Mis', r => [pc(r.kind.M, r.thrown), r.thrown ? r.kind.M / r.thrown : null], 'min')}</tbody></table>`;
  }
  function drawMatch(m) {
    if (leg !== undefined && !m.legs[leg]) leg = undefined; if (!m.n.includes(who)) who = m.n[0]; const played = m.legs.filter(l => l.T.length).length, R = D.calc([m], who, leg), L = leg === undefined && played === 1 ? m.legs[0] : leg === undefined ? null : m.legs[leg], x = m.g === 'x01';
    $('stitle').textContent = m.n.length === 2 && x ? `${m.n[0]} ${legsOf(m, 0)}-${legsOf(m, 1)} ${m.n[1]}` : m.n.join(', ');
    let o = `<p class="note">${esc(what(m))}, ${date(m.t)}${m.done ? '' : m === live ? ', nog bezig' : ', niet afgemaakt'}</p>`;
    if (played > 1) o += `<div class="chips" id="slegs"><button type="button" data-l="" aria-pressed="${leg === undefined}">Hele wedstrijd</button>${m.legs.map((l, i) => l.T.length ? `<button type="button" data-l="${i}" aria-pressed="${leg === i}">Leg ${i + 1}</button>` : '').join('')}</div>`;
    o += compare(m, leg);
    if (L && x) { const s = m.n.map((n, i) => ({ v: [m.c.start, ...L.T.filter(t => t.p === i).map(t => t.r)], c: HEX[i] })); o += `<section><h3>Wie was het eerst bij 0</h3>${lineChart(s, { min: 0, max: m.c.start, label: 'Resterende score per beurt', from: 'start', to: 'beurt ' + (Math.max(...s.map(q => q.v.length)) - 1) })}</section>`; }
    o += `<section>${m.n.length > 1 ? `<div class="chips who" id="mwho" style="margin-bottom:10px">${m.n.map((n, i) => `<button type="button" data-n="${esc(n)}" style="--c:${COL[i]}" aria-pressed="${n === who}">${esc(n)}</button>`).join('')}</div>` : ''}${heatBox(R)}</section><div class="cols">${TR(m) && m.g !== 'gem' ? train(R) : ''}${where(R)}${aim(R)}${hist(R)}${dbl(R)}${posAvg(R)}</div>`;
    if (L) o += `<section><h3>Alle beurten</h3><table class="turns"><tbody>${L.T.map(t => `<tr style="--c:${COL[t.p]}"><td>${esc(m.n[t.p])}</td><td>${t.d.map(D.label).join(' ')}</td><td>${t.f === 1 ? 'Te veel' : t.s}</td><td>${x ? t.r : t.q ? (m.g === 'dbl' ? E.label({ m: 2, n: t.q }) : t.q) : ''}</td></tr>`).join('')}</tbody></table></section>`;
    if (m !== live) o += `<button type="button" id="mdel">${sure === m.id ? 'Zeker weten? Tik nog eens om te verwijderen' : 'Wedstrijd verwijderen'}</button>`;
    $('sbody').innerHTML = o; fill(R);
  }
  function draw(top) {
    const L = list(), N = D.names(L), m = open && L.find(q => q.id === open); if (!N.includes(who)) who = N[0] || '';
    if (!L.length) { $('stitle').textContent = 'Statistieken'; $('snav').innerHTML = ''; $('sbody').innerHTML = `<div class="empty"><h3>Nog geen pijlen gegooid</h3><p>Speel een leg. Daarna zie je hier je gemiddelde, waar je gooit en je heatmap.</p></div>`; return; }
    if (m) { $('snav').innerHTML = ''; drawMatch(m); }
    else {
      open = null; $('stitle').textContent = 'Statistieken';
      $('snav').innerHTML = (N.length > 1 ? `<div class="chips who" id="swho">${N.map((n, i) => `<button type="button" data-n="${esc(n)}" style="--c:${COL[i % 4]}" aria-pressed="${n === who}">${esc(n)}</button>`).join('')}</div>` : '') + tog('sview', [['all', 'Totaal'], ['list', 'Per wedstrijd']], view);
      if (view === 'all') drawAll(L); else drawList(L);
    }
    if (top) $('stats').scrollTop = 0;
  }
  $('stats').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const p = b.parentElement.id, v = b.dataset.v;
    if (b.id !== 'mdel') sure = 0;
    if (b.id === 'statsBack') { if (open && !back.one) { open = null; leg = undefined; draw(true); } else close(); return; }
    if (b.id === 'mdel') { if (sure !== open) { sure = open; draw(); } else { D.del(open); open = null; sure = 0; if (back.one) back.one = false; draw(true); } return; }
    if (p === 'swho' || p === 'mwho') { who = b.dataset.n; draw(); } else if (p === 'sview') { view = v; draw(true); } else if (p === 'hmode') { mode = v; draw(); }
    else if (p === 'sdays') { if (v !== undefined) days = +v; else game = b.dataset.g; draw(); } else if (p === 'slegs') { leg = b.dataset.l === '' ? undefined : +b.dataset.l; draw(); } else if (b.dataset.m) { open = b.dataset.m; leg = undefined; draw(true); }
  });
  function close() { $('stats').hidden = true; live = null; if (back && back.fn) back.fn(); }
  /* o: {rec: lopende wedstrijd, id: direct deze wedstrijd openen, name, fn: na sluiten} */
  function show(o = {}) { live = o.rec || null; open = o.id || null; back = { one: !!o.id && !!o.only, fn: o.fn }; leg = undefined; if (o.name) who = o.name; view = o.id ? view : 'all'; $('stats').hidden = false; draw(true); }
  root.Stats = { show, close, compare, board, heat, COL, refresh: () => { if (!$('stats').hidden) draw(); } };
})(window);
