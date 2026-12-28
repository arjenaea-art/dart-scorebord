{
  const E = window.Engine, G = window.Games, V = window.Vision, S = window.Stats, D = window.Data, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const KEY = 'dartscorebord-v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const store = o => { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...o })); } catch { /* geen opslag */ } };
  const COL = S.COL;

  /* ---------- instellingen ---------- */
  const set = { game: 'x01', start: 501, count: 2, legs: 2, out: 'double', rounds: 7, turns: 20, dmode: 'rond', one: 20, range: 'd', voice: 'ref', names: ['Speler 1', 'Speler 2', 'Speler 3', 'Speler 4'], ...(load().set || {}) };
  if (!G.NAMES[set.game]) set.game = 'x01';
  if (!load().caller) { if (set.voice !== 'off') set.voice = 'ref'; store({ set, caller: true }); } /* nieuwe omroeper een keer voorzetten */
  if (!['ref', 'nl', 'en', 'off'].includes(set.voice)) set.voice = 'ref';
  const caller = () => set.voice === 'ref';
  let st = null, past = [], tab = 'board', mod = 1, sel = -1, timer = 0, thumbs = {}, serial = 0, live = [];
  const HELP = { x01: 'Speel terug naar precies 0.', cricket: 'Gooi 15 tot 20 en bull elk drie keer. Daarna tellen ze als punten.', clock: 'Raak 1 tot 20 op volgorde, daarna bull.', shanghai: 'Zeven rondes, ronde 3 gooi je op 3. Enkel, dubbel en triple in een beurt wint direct.', bob: 'Dubbels trainen. Begin met 27, mis je alles dan gaat het dubbel eraf.', high: 'Wie gooit de meeste punten in een paar beurten?',
    dbl: 'Drie pijlen op elk dubbel. Je ziet hoeveel procent raak is.', gem: 'Gooi zo veel mogelijk punten. Je ziet je gemiddelde over alle beurten.', fin: 'Elke beurt een andere finish. Gooi hem uit in drie pijlen.' };
  const FIELDS = [['fGame', 'game'], ['fStart', 'start'], ['fCount', 'count'], ['fLegs', 'legs'], ['fOut', 'out'], ['fRounds', 'rounds'], ['fVoice', 'voice'], ['fTrain', 'game'], ['fTurns', 'turns'], ['fMode', 'dmode'], ['fOne', 'one'], ['fRange', 'range']];
  function drawSetup() {
    for (const [id, k] of FIELDS) for (const b of $(id).querySelectorAll('[data-v]')) b.setAttribute('aria-pressed', String(set[k]) === b.dataset.v);
    for (const b of document.querySelectorAll('[data-only]')) b.hidden = !b.dataset.only.split(' ').includes(set.game) || (b.dataset.if === 'een' && set.dmode !== 'een') || (b.dataset.if === 'tel' && set.game === 'dbl' && set.dmode === 'rond');
    const tr = G.TRAIN.includes(set.game); $('help').textContent = tr ? '' : HELP[set.game]; $('help2').textContent = tr ? HELP[set.game] : '';
    if ($('names').children.length !== set.count)
      $('names').innerHTML = Array.from({ length: set.count }, (_, i) => `<div style="--c:${COL[i]}"><input id="name${i}" aria-label="Naam speler ${i + 1}" maxlength="14" autocomplete="off" value="${esc(set.names[i])}"></div>`).join('');
    const s = load(); $('resume').hidden = !(s.st && s.st.players && s.st.winner === null && !s.st.tie); 
  }
  const pick = L => L.map(([k, n]) => `<button type="button" data-v="${k}">${esc(n)}</button>`).join('');
  $('fGame').innerHTML = pick(Object.entries(G.NAMES).filter(q => !G.TRAIN.includes(q[0]))); $('fTrain').innerHTML = pick(G.TRAIN.map(k => [k, G.NAMES[k]]));
  $('fOne').innerHTML = pick([...Array.from({ length: 20 }, (_, i) => [i + 1, 'D' + (i + 1)]), [25, 'Bull']]);
  for (const [id, k] of FIELDS) $(id).addEventListener('click', e => {
    const v = e.target.dataset.v; if (!v) return; set[k] = /^\d+$/.test(v) ? +v : v; store({ set }); drawSetup(); if (id === 'fVoice') testVoice();
  });
  $('names').addEventListener('input', e => { set.names[+e.target.id.slice(4)] = e.target.value; store({ set }); });
  $('names').addEventListener('focusin', e => e.target.select && e.target.select());

  /* ---------- stem ----------
     Opgenomen clips: stem-ref = Engelse omroeper (Qwen3-TTS, Apache-2.0),
     stem-nl en stem-en = Piper-stemmen ronnie (CC0) en cori (publiek domein). */
  let mute = false, ac = null, gain = null, clips = {}, playing = [], hush = null, voiceState = 'uit', turnId = 0;
  const SILENT = (() => { const n = 8000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }); w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44); return b; })();
  /* Moet vanuit een tik gestart worden. Stille audio op de achtergrond laat iPhone het geluid als media behandelen,
     dan blijft de stem hoorbaar met de telefoon op stil. */
  function unlock() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); gain = ac.createDynamicsCompressor(); const g = ac.createGain(); g.gain.value = 1.9; g.connect(gain); gain.connect(ac.destination); gain.inp = g; }
      if (ac.state !== 'running') ac.resume().catch(() => {});
      if (!hush) { hush = new Audio(URL.createObjectURL(new Blob([SILENT], { type: 'audio/wav' }))); hush.loop = true; hush.setAttribute('playsinline', ''); }
      if (hush.paused) hush.play().catch(() => {});
    } catch { /* geen geluid mogelijk */ }
    return pack();
  }
  function pack(l = set.voice) {
    if (l === 'off' || !ac) return Promise.resolve(null);
    if (!clips[l]) clips[l] = Promise.all([fetch(`stem-${l}.mp3`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }), fetch(`stem-${l}.json`).then(r => r.json())])
      .then(([a, map]) => new Promise((ok, no) => ac.decodeAudioData(a, buf => ok({ buf, map }), no))).then(c => { voiceState = 'klaar'; return c; }).catch(() => { clips[l] = null; voiceState = 'fout'; return null; });
    return clips[l];
  }
  document.addEventListener('pointerdown', () => { if (st && ac && (ac.state !== 'running' || (hush && hush.paused))) unlock(); });
  /* parts: clipnamen zoals ['100'] of ['p1', 'nog', '152', 'T', '20']; {name} = eigen naam via de telefoonstem */
  async function speak(parts, queue) {
    parts = parts.map(p => typeof p === 'number' ? String(p) : p);
    window.__said = (window.__said || []).concat(parts.map(p => p.name || p).join(' ')).slice(-80);
    if (mute || set.voice === 'off' || !ac) return;
    const id = ++turnId, c = await pack(); if (!c || (id !== turnId && !queue)) return;
    if (!queue) { for (const s of playing) try { s.stop(); } catch { /* al klaar */ } playing = []; speak.end = 0; }
    if (ac.state !== 'running') await ac.resume().catch(() => {});
    let t = Math.max(ac.currentTime + .03, speak.end || 0);
    parts = parts.reduce((o, p) => { const k = o[o.length - 1]; if ((k === 'D' || k === 'T') && c.map[k + p]) o[o.length - 1] = k + p; else o.push(p); return o; }, []); /* 'double sixteen' als een geheel */
    for (const p of parts) {
      if (p.name) { const S = window.speechSynthesis; if (S && S.getVoices().length) { sayName(p.name, t - ac.currentTime); t += .45 + p.name.length * .07; } continue; }
      const m = c.map[p]; if (!m) continue;
      const s = ac.createBufferSource(); s.buffer = c.buf; s.connect(gain.inp); s.start(t, m[0], m[1]); playing.push(s); t += m[1] + (p === 'D' || p === 'T' ? -.02 : .09);
    }
    speak.end = t; if (playing.length > 40) playing = playing.slice(-20);
  }
  const sayName = (n, wait) => setTimeout(() => { const u = new SpeechSynthesisUtterance(n); u.lang = set.voice === 'nl' ? 'nl-NL' : 'en-GB'; if (caller()) { const L = window.speechSynthesis.getVoices().filter(v => /^en[-_]GB/i.test(v.lang)), v = L.find(q => /daniel|arthur|oliver|george|ryan|thomas|\bmale\b/i.test(q.name)); if (v) u.voice = v; u.pitch = .55; u.rate = .95; } window.speechSynthesis.speak(u); }, Math.max(0, wait * 1000));
  const who = i => { const n = st.players[i].name; return n === 'Speler ' + (i + 1) ? 'p' + (i + 1) : { name: n }; };
  const words = l => l === 'Bull' ? ['Bull'] : l === 'Mis' ? ['mis'] : /^[DT]/.test(l) ? [l[0], l.slice(1)] : [l];
  async function testVoice() {
    if (set.voice === 'off') { $('vmsg').textContent = ''; return; }
    $('vmsg').textContent = 'Stem laden'; const c = await unlock();
    if (!c) { $('vmsg').textContent = 'Stem laden mislukt. Controleer je internet en tik nog eens.'; return; }
    speak([180]); $('vmsg').textContent = 'Je hoort nu 180. Niets? Zet het mediavolume omhoog en de stille stand uit.';
  }
  $('vtest').addEventListener('click', testVoice);
  const toast = (t, ms = 2600) => { $('say').textContent = t; $('say').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { $('say').hidden = true; }, ms); };

  $('heroBoard').innerHTML = S.board(); $('bsvg').innerHTML = S.board();
  $('nums').innerHTML = Array.from({ length: 20 }, (_, i) => `<button type="button" data-n="${i + 1}">${i + 1}</button>`).join('') + '<button type="button" data-n="25">25</button><button type="button" data-n="50">Bull</button>';

  /* ---------- spelverloop ---------- */
  const show = id => { for (const s of ['setup', 'game', 'done']) $(s).hidden = s !== id; window.scrollTo(0, 0); };
  const keep = () => { past.push(JSON.stringify(st)); if (past.length > 120) past.shift(); };
  const save = () => store({ st, past: past.slice(-30) });
  const over = () => st.winner !== null || st.tie;
  const seeing = () => eye.on && eye.watching;

  const gameOn = () => { if (st && !st.on) { st.on = true; const c = target(); if (!st.darts.length && (caller() || c.length)) speak([...(caller() ? ['start'] : []), ...c]); } };
  /* training: wat er nu gegooid moet worden, voor de stem */
  const target = () => { const g = st.cfg.game; if (g === 'dbl') return words(E.label({ m: 2, n: st.goal })); if (g !== 'fin') return []; const f = E.finish(st.goal, 3, 'double'); return ['nog', st.goal, ...(f || []).flatMap(words)]; };
  function begin(withCam) {
    const names = set.names.slice(0, set.count).map((n, i) => n.trim() || `Speler ${i + 1}`);
    st = G.create({ game: set.game, start: set.start, out: set.out, legs: set.game === 'x01' ? set.legs : 1, rounds: G.TRAIN.includes(set.game) ? set.turns : set.rounds, ...(set.game === 'dbl' ? { mode: set.dmode, one: set.one } : set.game === 'fin' ? { range: set.range } : {}), names }); st.rec = D.start(st); past = []; sel = -1; thumbs = {}; save();
    show('game'); unlock(); setTab(withCam ? 'board' : 'keys'); draw(); wake();
    if (withCam) startCam(); else { gameOn(); setWait(); }
  }
  function dart(d, fromCam) {
    clearTimeout(timer); if (over()) return;
    if (sel >= 0 && st.darts[sel] && !fromCam) {
      const old = st.darts[sel]; if (old.cam) { tell({ type: 'hand', id: old.cam }); slip(old, d); } keep(); st = G.replace(st, sel, d.x === undefined ? { ...d, t: old.t } : d); sel = -1;
    } else {
      if (G.turn(st).status !== 'open') { if (fromCam) return; if (seeing()) { toast('Beurt is vol. Haal je pijlen of tik Volgende.'); return; } commit(); if (over()) return; }
      const n = st.darts.length; keep(); st = G.add(st, d);
      if (st.darts.length === n) { past.pop(); return; }
      flash(d); if (!fromCam && seeing()) { tell({ type: 'own', miss: !d.m }); if (d.m) slip({}, d); }
    }
    after();
  }
  function after() {
    const t = G.turn(st), p = st.players[st.cur], last = st.darts[st.darts.length - 1], x = st.cfg.game === 'x01';
    if (t.status === 'win') { const end = p.legs + 1 >= st.cfg.legs ? 'match' : 'leg'; speak(x ? (caller() ? [t.total, 'uit' + end, who(st.cur)] : [t.total, 'uit', who(st.cur), end]) : caller() ? ['uitmatch', who(st.cur)] : [who(st.cur), 'match']); toast((x ? 'Uit! ' : 'Gewonnen! ') + p.name); }
    else if (t.status === 'out') { speak([t.total, 'uit']); toast('Uit!'); }
    else if (t.status === 'bust') { speak(['bust']); toast(x ? 'Te veel, score blijft ' + t.from : 'Te veel'); }
    else if (last) speak(['cricket', 'clock', 'dbl'].includes(st.cfg.game) ? words(E.label(last)) : [last.m || t.total ? t.total : 'mis']);
    if (t.status !== 'open') timer = seeing() ? setTimeout(function idle() { if (!seeing() || !eye.count) commit(); else timer = setTimeout(idle, 1500); }, 4500) : setTimeout(commit, 2600);
    save(); draw();
  }
  function commit() {
    clearTimeout(timer); sel = -1; if (!st || over()) return;
    const wasX = st.cfg.game === 'x01', by = st.cur, darts = st.darts, t = G.turn(st), leg = st.leg, was = st.goal, round = st.round; keep(); st = G.commit(st); D.turn(st.rec, st, by, darts, t); save(); if (over() || st.leg !== leg) D.put(st.rec);
    if (over()) { finish(); return; }
    const p = st.players[st.cur], f = wasX ? E.finish(p.rem, 3, st.cfg.out) : null;
    if (st.lastLeg) toast(`${st.players[st.lastLeg.p].name} wint de leg in ${st.lastLeg.darts} pijlen`, 3500);
    if (f) speak([who(st.cur), 'nog', p.rem, ...f.flatMap(words)], true);
    else if (G.TRAIN.includes(st.cfg.game)) { const n = st.players.length > 1, c = n || (st.round !== round && (st.goal !== was || st.cfg.game === 'fin')) ? target() : []; if (n || c.length) speak([...(n ? [who(st.cur)] : []), ...c], true); }
    else if (st.players.length > 1) speak([who(st.cur)], true);
    draw();
  }
  function undo() { clearTimeout(timer); if (!past.length) return; st = JSON.parse(past.pop()); sel = -1; save(); show('game'); draw(); }

  /* ---------- uitslag ---------- */
  function finish() {
    $('say').hidden = true; const P = st.players;
    $('done').style.setProperty('--c', st.tie ? 'var(--sky)' : COL[st.winner]); $('winner').textContent = st.tie ? 'Gelijkspel' : P.length < 2 ? (st.cfg.game === 'x01' ? 'Uitgegooid' : 'Klaar') : P[st.winner].name + ' wint';
    $('sb').innerHTML = (st.cfg.game === 'x01' || G.TRAIN.includes(st.cfg.game) ? '' : `<p style="font-size:20px;margin-bottom:8px">${P.map((p, i) => esc(p.name) + ' ' + esc(G.view({ ...st, cur: -1 }, i).big)).join(', ')}</p>`) + S.compare(st.rec); show('done');
  }

  /* ---------- scherm ---------- */
  const MARK = ['', '/', 'X', 'O'], ICON = { on: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9zM16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9zM16 9l6 6M22 9l-6 6"/></svg>' };
  /* Lichtlijst rond de score: twintig vakken in de volgorde van het dartbord. Wit = daar moet je heen. */
  const frame = $('frame'); let fw = 0, fh = 0;
  function layFrame() {
    const w = $('hero').clientWidth, h = $('hero').clientHeight; if (!w || !h || (w === fw && h === fh)) return; fw = w; fh = h; const T = 20;
    const at = (a, inset) => { const x = Math.sin(a * Math.PI / 180), y = -Math.cos(a * Math.PI / 180), k = 1 / Math.max(Math.abs(x), Math.abs(y)); return [(w / 2 + x * k * (w / 2 - inset)).toFixed(1), (h / 2 + y * k * (h / 2 - inset)).toFixed(1)]; }, gap = 70 / (w + h);
    frame.setAttribute('viewBox', `0 0 ${w} ${h}`); let o = '', t = '';
    V.ORDER.forEach((n, i) => { const a = i * 18 - 9 + gap * 5, b = i * 18 + 9 - gap * 5; o += `<path data-n="${n}" d="M${at(a, 0)}L${at(b, 0)}L${at(b, T)}L${at(a, T)}Z"/>`; const [x, y] = at(i * 18, T / 2); t += `<text data-n="${n}" x="${x}" y="${y}">${n}</text>`; });
    frame.innerHTML = o + t;
  }
  function goals() {
    const g = st.cfg.game, t = G.turn(st); if (t.status !== 'open') return [];
    if (g === 'x01') { const f = E.finish(t.rem, t.left, st.cfg.out); return [f ? E.parse(f[0]).n : 20]; }
    const v = G.view(st, st.cur); if (g === 'cricket') return G.CRICKET.filter((n, k) => v.marks[k] < 3); if (g === 'clock') return [+v.big || 25]; if (g === 'high' || g === 'gem') return [20]; if (g === 'dbl') return [st.goal]; if (g === 'fin') { const f = E.finish(t.rem, t.left, 'double'); return f ? [E.parse(f[0]).n] : []; } return [st.round];
  }
  function flash(d) { if (!d.m) return; const p = frame.querySelector(`path[data-n="${d.n}"]`); if (!p) return; p.classList.remove('hit'); void p.getBoundingClientRect(); p.classList.add('hit'); setTimeout(() => p.classList.remove('hit'), 1000); fresh = st ? st.darts.length - 1 : -1; }
  let fresh = -1; new ResizeObserver(() => { if (st) { layFrame(); light(); } }).observe($('hero'));
  const light = () => { const L = goals(); for (const e of frame.children) { const on = L.includes(+e.dataset.n); e.classList.toggle('aim', on); } };
  function draw() {
    if (!st) return;
    const t = G.turn(st), n = st.players.length, g = st.cfg.game, x = g === 'x01';
    $('info').textContent = x ? `${st.cfg.start}${st.cfg.legs > 1 ? `, leg ${st.leg}` : ''}` : G.NAMES[g] + (G.TRAIN.includes(g) ? ', ' + G.view(st, st.cur).sub2.toLowerCase() : '');
    const marks = v => v.marks ? `<div class="mk">${G.CRICKET.map((c, k) => `<span class="${v.marks[k] >= 3 ? 'shut' : ''}"><b>${c === 25 ? 'B' : c}</b>${MARK[Math.min(3, v.marks[k])] || '&nbsp;'}</span>`).join('')}</div>` : '';
    const legs = p => x && st.cfg.legs > 1 ? `<span class="legs" role="img" aria-label="${p.legs} van ${st.cfg.legs} legs">${Array.from({ length: st.cfg.legs }, (_, k) => `<i class="${k < p.legs ? 'w' : ''}"></i>`).join('')}</span>` : '';
    { const i = st.cur, p = st.players[i], v = G.view(st, i), last = g === 'fin' ? '' : st.turns.filter(q => q.p === i).slice(-3).map(q => q.bust ? 'x' : q.scored).join(', '), chips = v.line && (x || (g === 'fin' && v.line !== 'Kan niet meer')) && t.status === 'open' ? v.line.split(' ') : v.line ? [v.line] : [];
      $('hero').style.setProperty('--c', COL[i]);
      $('hero').querySelector('.in').innerHTML = `<div class="nm"><span>${esc(p.name)}</span>${legs(p)}</div><div class="rem${String(v.big).length > 3 ? ' w' : ''}">${esc(v.big)}</div>${marks(v)}<div class="ft"><div class="out">${chips.map(c => `<b>${esc(c)}</b>`).join('')}</div><div class="av">${esc(v.sub)}${last ? `<br>laatst ${esc(last)}` : ''}</div></div>`; }
    const O = st.players.map((_, k) => (st.cur + k) % n).slice(1); $('others').hidden = !O.length; $('others').dataset.n = O.length;
    $('others').innerHTML = O.map(i => { const p = st.players[i], v = G.view(st, i); return `<div class="pl" style="--c:${COL[i]}"><div class="nm"><span>${esc(p.name)}</span>${legs(p)}</div><div class="av">${esc(v.sub)}</div><div class="rem">${esc(v.big)}</div>${marks(v)}</div>`; }).join('');
    layFrame(); light();
    for (const b of $('turn').querySelectorAll('button')) {
      const i = +b.dataset.i, d = st.darts[i];
      b.className = (d ? 'has' : '') + (d && d.doubt ? ' ask' : '') + (sel === i ? ' sel' : '') + (d && fresh === i ? ' new' : '');
      b.innerHTML = d ? `${d.t && thumbs[d.t] ? `<img alt="" src="${thumbs[d.t]}">` : ''}<span>${E.label(d)}</span>` : '<small>pijl ' + (i + 1) + '</small>'; b.disabled = !d;
      b.setAttribute('aria-label', d ? `Pijl ${i + 1}: ${E.label(d)}, tik om te wijzigen` : `Pijl ${i + 1}`);
    }
    fresh = -1;
    $('sum').innerHTML = sel >= 0 ? '<small>kies wat<br>het was</small>' : g === 'dbl' ? `${t.hits}<small>raak</small>` : `${t.total}<small>deze beurt</small>`;
    for (const b of $('mods').children) b.setAttribute('aria-pressed', +b.dataset.m === mod);
    $('nums').querySelector('[data-n="25"]').disabled = mod === 3;
    $('next').classList.toggle('hot', t.status !== 'open'); $('undo').disabled = !past.length; { const off = mute || set.voice === 'off'; if ($('mute').dataset.s !== String(off)) { $('mute').dataset.s = off; $('mute').innerHTML = off ? ICON.off : ICON.on; $('mute').setAttribute('aria-label', off ? 'Stem staat uit' : 'Stem staat aan'); } }
    const pin = (d, i) => d.x === undefined ? '' : `<g><circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="9.5" fill="#fff" stroke="#060827" stroke-width="3"/><text x="${d.x.toFixed(1)}" y="${(d.y + 4.8).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="700" fill="#060827">${i + 1}</text></g>`;
    $('bsvg').querySelector('.pins').innerHTML = st.darts.map(pin).join('');
    arm(); drawWire(); drawAsk(); drawStatus();
  }
  function setTab(t) {
    tab = t; $('keys').hidden = t !== 'keys'; $('board').hidden = t !== 'board'; $('cam').classList.toggle('away', t !== 'cam' && !eye.cal);
    for (const b of $('tabs').querySelectorAll('[data-t]')) b.setAttribute('aria-selected', b.dataset.t === t);
  }
  $('tabs').addEventListener('click', e => { if (e.target.dataset.t) { setTab(e.target.dataset.t); if (e.target.dataset.t === 'cam' && !eye.on) startCam(); draw(); } });
  $('mods').addEventListener('click', e => { if (e.target.dataset.m) { mod = +e.target.dataset.m; draw(); } });
  $('nums').addEventListener('click', e => { const n = +e.target.dataset.n; if (!n) return; const d = n === 50 ? { m: 2, n: 25 } : { m: mod, n }; mod = 1; dart(d); });
  $('bsvg').addEventListener('click', e => {
    const m = $('bsvg').firstElementChild.getScreenCTM(); if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); if (Math.hypot(p.x, p.y) > 212) return;
    const c = V.scoreAt(p.x, p.y, [6.6, 15.9, 98, 108, 161, 171]); dart({ m: c.m, n: c.n, x: p.x, y: p.y });
  });
  $('turn').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const i = +b.dataset.i; clearTimeout(timer); sel = sel === i ? -1 : i; if (sel >= 0 && tab === 'cam') setTab('keys'); draw(); });
  $('miss').addEventListener('click', () => dart({ m: 0, n: 0 }));
  $('next').addEventListener('click', () => { if (seeing() && eye.count) setWait(true); commit(); }); /* niets in het bord: meteen door, niet wachten op leeghalen */
  $('undo').addEventListener('click', undo);
  $('mute').addEventListener('click', () => { if (set.voice === 'off') { set.voice = 'ref'; mute = false; store({ set }); } else mute = !mute; if (mute) for (const s of playing) try { s.stop(); } catch { /* al klaar */ } if (!mute) unlock().then(() => speak([180])); draw(); });
  $('quit').addEventListener('click', () => { clearTimeout(timer); stopCam(); save(); if (!over()) D.put(st.rec); show('setup'); drawSetup(); });
  $('form').addEventListener('submit', e => { e.preventDefault(); begin(true); });
  $('startPlain').addEventListener('click', () => begin(false));
  $('again').addEventListener('click', () => { st = G.create(st.cfg); st.rec = D.start(st); past = []; thumbs = {}; save(); show('game'); draw(); wake(); });
  $('fresh').addEventListener('click', () => { stopCam(); store({ st: null, past: [] }); show('setup'); drawSetup(); });
  $('statsBtn').addEventListener('click', () => S.show({ name: set.names[0].trim() || 'Speler 1' }));
  $('gstats').addEventListener('click', () => S.show({ rec: st.rec, id: st.rec.legs.some(l => l.T.length) ? st.rec.id : null, name: st.players[st.cur].name }));
  $('doneStats').addEventListener('click', () => S.show({ id: st.rec.id, only: true }));
  $('resume').addEventListener('click', () => { const o = load(); if (!o.st) return; st = o.st; if (!st.cfg.game) st.cfg.game = 'x01'; if (!st.rec) st.rec = D.start(st); past = o.past || []; show('game'); unlock(); setTab(o.cam ? 'board' : 'keys'); draw(); wake(); if (o.cam) startCam(); });
  async function wake() { try { await navigator.wakeLock.request('screen'); } catch { /* niet toegestaan: scherm kan uitgaan */ } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && st && st.rec && !over() && !$('game').hidden) D.put(st.rec); if (document.visibilityState === 'visible' && st && !$('game').hidden) { wake(); if (eye.on) { eye.seenAt = Math.min(eye.seenAt || 0, performance.now() - 1000); if (eye.out) eye.sent = Math.max(eye.sent, performance.now() - 5000); if (video.paused) video.play().catch(() => {}); } } });

  /* vraag bij twijfel */
  function drawAsk() {
    const i = st.darts.map(d => !!(d.doubt && d.alt && d.alt.length)).lastIndexOf(true); $('ask').hidden = i < 0; if (i < 0) return;
    const d = st.darts[i]; $('ask').innerHTML = `<p>Pijl ${i + 1} is?</p>` + [d, ...d.alt].map((c, k) => `<button type="button" data-i="${i}" data-k="${k}">${c.del ? 'Geen' : E.label(c)}</button>`).join('');
  }
  $('ask').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i, k = +b.dataset.k, d = st.darts[i]; if (!d) return;
    const c = k ? d.alt[k - 1] : d; if (d.cam) tell({ type: 'hand', id: d.cam }); if (k) slip(d, c.del ? null : c); keep(); clearTimeout(timer); if (c.del) { st = JSON.parse(JSON.stringify(st)); st.darts.splice(i, 1); save(); draw(); return; } const n = { ...d, m: c.m, n: c.n }; delete n.doubt; delete n.alt; st = G.replace(st, i, n);
    if (k) after(); else { save(); draw(); }
  });

  /* ---------- camera en herkenning ---------- */
  const video = $('video'), big = document.createElement('canvas'), tiny = document.createElement('canvas'), tm = document.createElement('canvas');
  const bx = big.getContext('2d', { willReadFrequently: true }), tx = tiny.getContext('2d', { willReadFrequently: true });
  const eye = { on: false, cal: false, watching: false, wait: false, ready: false, stream: null, run: false, lens: 0, w: null, b: null, crop: null, q: 0, hist: [], state: '', part: 0, fail: '', out: null, last: 0, sent: 0, turnBy: 0 };
  const TXT = { ready: 'Klaar, gooi maar', blocked: 'Er staat iets voor het bord', full: 'Haal je pijlen uit het bord', removing: 'Haal alle pijlen uit het bord', notempty: 'Haal eerst alle pijlen uit het bord' };
  const SIZE = 18872420;

  function worker() {
    if (eye.w) return; eye.fail = ''; eye.ready = false; const w = eye.w = new Worker('eye.js');
    w.onmessage = e => heard(e.data); w.onerror = e => { eye.fail = 'Herkenning start niet: ' + (e.message || 'onbekende fout'); eye.w = null; guide(); drawStatus(); };
    w.postMessage({ type: 'load', total: SIZE });
  }
  const tell = (m, t) => { if (eye.w) eye.w.postMessage(m, t || []); };
  function heard(m) {
    if (m.type === 'load') { eye.part = m.part; guide(); }
    else if (m.type === 'loaded') { eye.ready = true; if (eye.back && eye.b && !eye.cal) { eye.back = false; watch(); } guide(); drawStatus(); }
    else if (m.type === 'swept') { if (eye.asked && !m.n) toast('Geen nieuwe pijl gevonden. Mist er een? Tik de score zelf in.', 3500); eye.asked = false; }
    else if (m.type === 'found') { eye.out = null; if (eye.cal && m.id === eye.calId) found(m.r); }
    else if (m.type === 'state') { eye.state = m.state; drawStatus(); }
    else if (m.type === 'looked') { eye.out = null; eye.want = m.want; eye.slow = m.slow; eye.ms = m.ms; live = m.P || []; if (m.n !== eye.count) { eye.count = m.n; drawStatus(); } eye.looks = (eye.looks || 0) + 1; eye.f = m.f; eye.count = m.n; if (tab === 'cam') drawWire(); if (m.want && !m.slow && eye.run) next(0); }
    else if (m.type === 'dart') seen(m);
    else if (m.type === 'fix') fixed(m);
    else if (m.type === 'unsure') toast('Ik zie iets nieuws, maar geen pijlpunt. Mist er een pijl? Tik de score zelf in.', 4000);
    else if (m.type === 'clear') { eye.wait = false; if (m.first) gameOn(); const go = !m.first || eye.again; eye.again = false; if (go && st && st.darts.length && sel < 0) commit(); else if (st) draw(); }
    else if (m.type === 'tuned') { const c = eye.crop, x = c.x * c.k, y = c.y * c.k; eye.b.H = V.reframe(m.H, -x, -y, 1 / c.k); eye.b.L = { k: m.L.k, cx: m.L.cx / c.k + c.x, cy: m.L.cy / c.k + c.y, f: m.L.f / c.k }; drawWire(); }
    else if (m.type === 'moved') { if (eye.cal) return; toast('Camera is verschoven. Ik zoek het bord opnieuw.', 3500); calibrate(); eye.auto = true; }
    else if (m.type === 'error') { eye.out = null; eye.err = m.at + ': ' + m.text; if (m.at === 'load') { eye.fail = 'Herkenning laden mislukt. Controleer je internet en tik Opnieuw.'; eye.w.terminate(); eye.w = null; } guide(); drawStatus(); console.error(eye.err); }
  }
  /* natellen vond de punt op een andere plek dan eerst gemeld */
  function fixed(m) {
    const i = st ? st.darts.findIndex(d => d.cam === m.id) : -1; if (i < 0) return; const o = st.darts[i], d = { m: m.m, n: m.n, x: m.x, y: m.y, t: o.t, cam: m.id }; if (m.edge < 1.1 || m.vague) { d.doubt = true; d.alt = options(m); } const same = E.label(o) === E.label(d); clearTimeout(timer); keep(); st = G.replace(st, i, d);
    if (same) { save(); draw(); } else { toast(`Pijl ${i + 1} verbeterd: ${E.label(o)} wordt ${E.label(d)}`); after(); }
  }
  function seen(m) {
    if (!st || eye.wait) return; const t = ++serial, c = 72, z = Math.round(Math.sqrt(m.thumb.length / 4)), pic = new ImageData(new Uint8ClampedArray(m.thumb), z, z); raw[t] = pic; delete raw[t - 8]; tm.width = tm.height = c; tm.getContext('2d').putImageData(pic, (c - z) / 2, (c - z) / 2);
    const k = tm.getContext('2d'); k.strokeStyle = '#fff'; k.lineWidth = 2; k.beginPath(); k.arc(36, 36, 6, 0, 7); k.stroke(); thumbs[t] = tm.toDataURL('image/jpeg', .8);
    const d = { m: m.m, n: m.n, x: m.x, y: m.y, t, cam: m.id }; if (m.late) toast('Gemiste pijl alsnog geteld: ' + E.label(d)); if (m.edge < 1.1 || m.vague) { d.doubt = true; d.alt = options(m); if (m.late) d.alt = [...d.alt.slice(0, 1), { del: true }]; }
    dart(d, true);
  }
  /* speler verbetert de camera: bewaren wat er misging, met een uitsnede van het bord rond de punt */
  const raw = {};
  function slip(o, n) {
    if (!o || !st.rec || (o.cam && n && E.label(o) === E.label(n)) || (!o.cam && !seeing())) return; let b; const p = o.cam && raw[o.t];
    if (p) { tm.width = tm.height = p.width; tm.getContext('2d').putImageData(p, 0, 0); b = tm.toDataURL('image/jpeg', .7); }
    D.slip(st.rec.id, { t: Date.now(), z: o.cam ? [o.m, o.n, Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10] : null, w: n ? [n.m, n.n] : null, ...(b ? { b } : {}) });
  }
  function options(d) {
    const seen_ = [E.label(d)], out = []; for (const c of d.alt || []) { const l = E.label(c); if (!seen_.includes(l)) { seen_.push(l); out.push(c); } }
    for (const r of [1.5, 3, 4.5, 6]) for (let a = 0; a < 360; a += 15) { const c = V.scoreAt(d.x + r * Math.cos(a / 57.3), d.y + r * Math.sin(a / 57.3), eye.b.G), l = E.label(c); if (!seen_.includes(l) && out.length < 2) { seen_.push(l); out.push({ m: c.m, n: c.n }); } }
    return out;
  }
  /* Hoeveel nieuwe pijlen mag de camera nog melden */
  function setWait(v) { eye.wait = !!v; tell({ type: 'accept', left: v ? 0 : 3, wait: !!v }); }
  function arm() { if (!eye.watching) return; const t = G.turn(st), left = over() || eye.wait || t.status !== 'open' ? 0 : t.left; if (left !== eye.left || st.darts.length !== eye.n) { eye.left = left; eye.n = st.darts.length; tell({ type: 'accept', left }); } }

  function drawStatus() {
    const s = $('stat'); let t = 'Camera uit', c = 'off';
    if (eye.fail) { t = eye.fail; c = 'bad'; } else if (eye.on && !eye.ready) { t = 'Herkenning laden ' + Math.round(eye.part * 100) + '%'; c = 'busy'; }
    else if (eye.down) { t = 'Camera start opnieuw'; c = 'busy'; } else if (eye.watching) { t = TXT[eye.state] || 'Bord bekijken'; c = eye.state === 'ready' ? 'ok' : eye.state === 'full' || eye.state === 'removing' ? 'take' : 'busy'; } else if (eye.on) { t = 'Camera uitlijnen'; c = 'busy'; }
    const k = eye.watching ? eye.count || 0 : -1, h = `<span>${esc(t)}</span>${k < 0 ? '' : `<span class="see" style="flex:none" aria-label="${k} pijlen gezien">${[0, 1, 2].map(i => `<i class="${i < k ? 'on' : ''}"></i>`).join('')}${k} in bord</span><button type="button" class="re" aria-label="Kijk opnieuw naar het bord"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7"/></svg></button>`}`;
    if (s.dataset.h !== h) { s.dataset.h = h; s.innerHTML = h; } s.className = c;
  }
  $('stat').addEventListener('click', e => { if (!e.target.closest('.re') || !eye.watching) return; eye.asked = true; eye.dirty = eye.want = true; tell({ type: 'again' }); toast('Ik kijk het hele bord na', 1500); });
  function camFail(e) {
    eye.on = false; eye.watching = false; leaveCal(); $('off').hidden = false; setTab('cam'); const n = e && e.name;
    $('offText').textContent = n === 'NotFoundError' ? 'Geen camera gevonden op dit apparaat.' : n === 'NotReadableError' ? 'Camera is bezet door een andere app. Sluit die en probeer opnieuw.'
      : 'Camera niet beschikbaar. Net toestemming gegeven? Tik dan nog eens. Werkt het niet? Open deze pagina in Safari of Chrome.'; drawStatus();
  }
  /* Waakhond. Na een belletje, schermvergrendeling of appwissel kan de camera stilvallen of de herkenning gestopt zijn zonder dat de
     browser dat meldt. Dan zelf herstarten: het bord, de stand en de getelde pijlen blijven staan. */
  const freeze = why => { if (eye.down !== why) { eye.down = why; drawStatus(); } };
  async function revive() {
    if (eye.reviving || document.visibilityState === 'hidden') return; eye.reviving = true; eye.revived = performance.now();
    try {
      const old = eye.stream && eye.stream.getVideoTracks()[0], id = old && old.getSettings && old.getSettings().deviceId; if (eye.stream) eye.stream.getTracks().forEach(t => t.stop());
      eye.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(id ? { deviceId: { ideal: id } } : {}), facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
      if (!eye.on) { eye.stream.getTracks().forEach(t => t.stop()); eye.stream = null; } else { video.srcObject = eye.stream; await video.play().catch(() => {}); if (eye.zoom) await track().applyConstraints({ advanced: [{ zoom: eye.zoom }] }).catch(() => {}); eye.prev = null; eye.dirty = true; eye.black = eye.deadAt = 0; eye.seenAt = performance.now(); }
    } catch (e) { if (e && e.name === 'NotAllowedError') camFail(e); } finally { eye.reviving = false; }
  }
  function guard(t0) {
    const k = eye.stream && eye.stream.getVideoTracks()[0], dead = !k || k.readyState === 'ended' || k.muted || (eye.black && t0 - eye.black > 3000), ago = t0 - Math.max(eye.seenAt || 0, eye.revived || 0);
    if (eye.reviving) return; if (!eye.seenAt) eye.seenAt = t0;
    if (!dead) eye.deadAt = 0; else if (!eye.deadAt) eye.deadAt = t0;
    if ((dead && t0 - eye.deadAt > 1200) || ago > 2500) { freeze('cam'); if (video.paused && !dead && !eye.nudged) { eye.nudged = true; eye.seenAt = t0 - 1200; video.play().catch(() => {}); } else if (t0 - (eye.revived || 0) > 4000) { eye.nudged = false; revive(); } }
    else if (eye.down === 'cam' && !dead && t0 - eye.seenAt < 500) { eye.nudged = false; freeze(''); }
    if (eye.out && t0 - eye.sent > (eye.out === 'look' ? 8000 : 25000)) { /* herkenning antwoordt niet meer */
      eye.out = null; if (eye.w) eye.w.terminate(); eye.w = null; eye.back = eye.watching; eye.watching = false; worker(); drawStatus();
    }
  }
  async function startCam(next) {
    store({ cam: true }); eye.seenAt = eye.revived = 0; eye.down = ''; eye.back = false; worker();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return camFail();
    try {
      let pick = { facingMode: { ideal: 'environment' } };
      if (next) { const l = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); if (l.length < 2) { toast('Dit apparaat heeft maar een camera.'); return; } eye.lens = (eye.lens + 1) % l.length; pick = { deviceId: { exact: l[eye.lens].deviceId } }; }
      if (eye.stream) eye.stream.getTracks().forEach(t => t.stop());
      eye.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...pick, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
      eye.zoom = 0; eye.zoomed = false;
      video.srcObject = eye.stream; await video.play().catch(() => {}); eye.on = true; $('off').hidden = true;
            calibrate(); if (!eye.run) { eye.run = true; loop(); }
    } catch (e) { camFail(e); }
  }
  function stopCam() {
    if (eye.stream) eye.stream.getTracks().forEach(t => t.stop()); eye.stream = null; eye.on = eye.watching = eye.run = false; eye.wait = false; video.srcObject = null; leaveCal(); $('off').hidden = false; $('wire').innerHTML = ''; store({ cam: false }); drawStatus();
  }
  const dims = () => [video.videoWidth, video.videoHeight];
  function grab(x, y, w, h, W, H, c = big, g = bx) { if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } g.drawImage(video, x, y, w, h, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; }

  /* uitlijnen */
  function calibrate() { eye.cal = true; eye.watching = false; eye.calId = (eye.calId || 0) + 1; eye.b = null; eye.hist = []; eye.held = eye.auto = eye.again = false; eye.good = 0; eye.tries = 0; eye.spin = 0; $('cam').classList.add('full'); $('cam').classList.remove('away'); $('calOk').disabled = true; guide(); drawWire(); drawStatus(); }
  function leaveCal() { eye.cal = false; $('cam').classList.remove('full'); setTab(tab); }
  function found(r) {
    eye.tries++;
    if (r && r.q > .16) { const k = eye.fk; eye.b = { H: V.reframe(r.H, 0, 0, 1 / k), L: { k: r.L.k, cx: r.L.cx / k, cy: r.L.cy / k, f: r.L.f / k }, G: r.G, q: r.q, angle: r.angle, px: r.px / k }; if (eye.spin) eye.b.H = spun(eye.b.H, eye.spin); eye.miss = 0; eye.lum = lum(); eye.good = r.q > .3 ? (eye.good || 0) + 1 : 0; if (eye.auto && eye.good > 1) { eye.auto = false; watch(); eye.again = true; return; } }
    else if (!eye.held) { eye.miss = (eye.miss || 0) + 1; if (eye.miss > 2) eye.b = null; }
    zoom(); guide(); drawWire();
  }
  /* Bord klein in beeld: camera laten inzoomen als het toestel dat kan, zo ver dat het hele bord er nog ruim op past.
     Gemeten op testfoto's: vanaf 0,75 beeldpunt per mm is de herkenning even goed als dichterbij. Staat het bord er na inzoomen niet meer op, dan weer uit. */
  const track = () => eye.stream && eye.stream.getVideoTracks()[0];
  async function setZoom(z) {
    const k = track(); eye.zoomAt = performance.now(); eye.calId++; eye.b = null; eye.good = 0; eye.tries = 0;
    try { await k.applyConstraints({ advanced: [{ zoom: z }] }); eye.zoom = z; } catch { eye.zoom = 0; }
  }
  function zoom() {
    const k = track(), b = eye.b, c = eye.cal && !eye.held && k && k.getCapabilities ? k.getCapabilities().zoom : null; if (!c || !(c.max > c.min) || performance.now() - (eye.zoomAt || 0) < 1200) return;
    const now = eye.zoom || (k.getSettings && k.getSettings().zoom) || c.min, [w, h] = dims(), out = b && Array.from({ length: 24 }, (_, i) => V.toImg(b.H, b.L, ...V.pol(172, i * 15))).some(([x, y]) => x < 2 || y < 2 || x > w - 2 || y > h - 2);
    if (eye.zoom && (out || (!b && eye.tries > 3))) { const z = eye.zoom0; setZoom(z).then(() => { eye.zoom = 0; }); return; }
    if (eye.zoomed || !b || b.q <= .3 || b.px >= .95 || out) return;
    const m = Math.max(...Array.from({ length: 24 }, (_, i) => V.toImg(b.H, b.L, ...V.pol(205, i * 15))).map(([x, y]) => Math.max(Math.abs(x / w * 2 - 1), Math.abs(y / h * 2 - 1)))), f = Math.min(.92 / m, 1.6 / b.px, c.max / now);
    eye.zoomed = true; if (f > 1.15) { eye.zoom0 = now; setZoom(now * f); }
  }
  const spun = (H, d) => { const c = Math.cos(d * Math.PI / 180), n = Math.sin(d * Math.PI / 180); return [H[0] * c + H[1] * n, -H[0] * n + H[1] * c, H[2], H[3] * c + H[4] * n, -H[3] * n + H[4] * c, H[5], H[6] * c + H[7] * n, -H[6] * n + H[7] * c, H[8]]; };
  function lum() { const [w, h] = dims(), p = []; for (let i = 0; i < 20; i += 2) { const [x, y] = V.apply(eye.b.H, ...V.pol(135, i * 18 + 18)); if (x > 0 && y > 0 && x < w && y < h) p.push([x, y]); } if (!p.length) return 200; const d = grab(0, 0, w, h, 160, Math.round(160 * h / w), tiny, tx), W = 160, k = 160 / w; const v = p.map(([x, y]) => { const i = ((y * k | 0) * W + (x * k | 0)) * 4; return Math.max(d[i], d[i + 1], d[i + 2]); }).sort((a, b) => a - b); return v[v.length >> 1]; }
  function guide() {
    if (!eye.cal && !eye.fail) return; const b = eye.b, L = []; let t;
    if (eye.fail) t = eye.fail; else if (!eye.ready) t = 'Herkenning laden ' + Math.round(eye.part * 100) + '%. Zet intussen je telefoon op het statief.';
    else if (!b) t = eye.tries > 2 ? 'Bord nog niet gevonden. Zorg dat het hele bord in beeld is, met genoeg licht.' : 'Bord zoeken. Richt de camera op het hele bord.';
    else {
      const [w, h] = dims(), all = Array.from({ length: 24 }, (_, i) => V.toImg(b.H, b.L, ...V.pol(172, i * 15))).every(([x, y]) => x > 2 && y > 2 && x < w - 2 && y < h - 2);
      L.push(['Hele bord in beeld', all], ['Groot genoeg', b.px >= .75], ['Hoek goed', b.angle < 58], ['Genoeg licht', eye.lum > 85], ['Lijnen op de draden', b.q > .3]);
      const bad = L.filter(q => !q[1]).map(q => q[0]);
      t = !bad.length ? 'Bord gevonden. Staat de rode lijn bij de 20? Haal alle pijlen eruit en tik Begin.' : bad[0] === 'Hele bord in beeld' ? 'Hele bord moet in beeld.' : bad[0] === 'Groot genoeg' ? 'Bord is klein in beeld. Zet de telefoon dichterbij of tik Lens. Beginnen kan wel.' : bad[0] === 'Hoek goed' ? 'Te schuin. Zet de telefoon meer naar voren.' : bad[0] === 'Genoeg licht' ? 'Te donker. Zet een lamp op het bord.' : 'Bijna. Houd de telefoon stil of sleep de 4 punten op de draden.';
    }
    $('ctext').textContent = t; $('checks').innerHTML = L.map(([n, k]) => `<li class="${k ? 'ok' : ''}">${n}</li>`).join('');
    $('calOk').disabled = !(b && eye.ready && (b.q > .3 || eye.held)); $('retry').hidden = !eye.fail;
  }
  function watch() {
    const [w, h] = dims(), b = eye.b; if (!b || !w) return; eye.size = w + 'x' + h; const c = eye.crop = V.crop(b.H, w, h, 1180);
    eye.sw = 96; eye.sh = Math.max(24, Math.round(96 * c.dh / c.dw)); tell({ type: 'watch', H: c.H, L: { k: b.L ? b.L.k : 0, cx: c.cam.cx, cy: c.cam.cy, f: c.cam.size * .75 }, G: b.G, cal: { H: V.reframe(b.H, 0, 0, eye.fk), L: { k: b.L.k, cx: b.L.cx * eye.fk, cy: b.L.cy * eye.fk, f: b.L.f * eye.fk } } });
    eye.watching = true; eye.wait = false; eye.left = eye.n = -1; eye.state = ''; eye.prev = null; eye.out = null; eye.dirty = true; eye.quiet = 0; eye.want = true; live = []; leaveCal(); draw();
  }
  $('calOk').addEventListener('click', () => { unlock(); watch(); });
  $('find').addEventListener('click', () => { if (eye.zoom) setZoom(eye.zoom0).then(() => { eye.zoom = 0; }); eye.zoomed = false; eye.held = false; eye.spin = 0; eye.b = null; eye.tries = 0; guide(); drawWire(); });
  $('turnB').addEventListener('click', () => { if (!eye.b) return; eye.spin = (eye.spin + 36) % 360; eye.b.H = spun(eye.b.H, 36); drawWire(); });
  $('lens').addEventListener('click', () => startCam(true)); $('camOn').addEventListener('click', () => startCam()); $('retry').addEventListener('click', () => { eye.fail = ''; worker(); guide(); });
  $('camSkip').addEventListener('click', () => { store({ cam: false }); setTab('keys'); draw(); });
  $('calNo').addEventListener('click', () => { stopCam(); setTab('keys'); draw(); });
  $('adjust').addEventListener('click', () => { if (eye.on) calibrate(); else startCam(); });
  $('shot').addEventListener('click', () => { const [w, h] = dims(); if (!w) return; const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(video, 0, 0); $('photo').src = c.toDataURL('image/jpeg', .92); $('photoText').textContent = `Houd de foto ingedrukt en bewaar hem.${eye.ms ? ` Kijktijd ${Math.round(eye.ms)} ms, beeld ${w} bij ${h}.` : ''}`; $('photoBox').hidden = false; });
  $('photoX').addEventListener('click', () => { $('photoBox').hidden = true; });

  /* Hoofdlus: kijkt 20 keer per seconde of er iets beweegt. Zodra het 0,1 seconde stil is gaat er een beeld naar het oog.
     Ook zonder beweging en ook als er elders iets blijft bewegen gaan er beelden door, dus een pijl hoeft nooit te wachten. */
  let tick = 0; const next = ms => { clearTimeout(tick); tick = setTimeout(loop, ms); };
  function loop() {
    if (!eye.on) { eye.run = false; return; }
    const t0 = performance.now();
    try {
      const [w, h] = dims(); if (video.currentTime !== eye.gt) { eye.gt = video.currentTime; eye.seenAt = t0; } guard(t0);
      if (w && video.readyState >= 2 && eye.ready) {
        if (eye.cal) {
          if (!eye.out && !eye.held && !eye.drag && !(eye.b && eye.b.q > .3 && t0 - eye.sent < 1500)) {
            const k = eye.fk = Math.min(1, 1280 / Math.max(w, h)), W = Math.round(w * k), Hh = Math.round(h * k), d = grab(0, 0, w, h, W, Hh); eye.out = 'find'; eye.sent = t0; tell({ type: 'find', id: eye.calId, w: W, h: Hh, buf: d.buffer }, [d.buffer]);
          }
        } else if (eye.watching && eye.size !== w + 'x' + h) calibrate();
        else if (eye.watching && !$('game').hidden) {
          const c = eye.crop;
          if (video.currentTime !== eye.vt || t0 - (eye.sampled || 0) > 160) { /* alleen nieuwe beelden tellen */
            const d = grab(c.x, c.y, c.w, c.h, eye.sw, eye.sh, tiny, tx), n = eye.sw * eye.sh, g = new Uint8Array(n), p = eye.prev; for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] + 2 * d[j + 1] + d[j + 2]) >> 2; eye.prev = g; { let s = 0; for (let i = 0; i < n; i += 7) s += g[i]; if (s / (n / 7) > 4) eye.black = 0; else if (!eye.black) eye.black = t0; } eye.sampled = t0; eye.vt = video.currentTime; eye.calm = (eye.calm || 0) + 1;
            if (p && p.length === n) {
              let m = 0, k = 0; for (let i = 0; i < n; i++) m += g[i] - p[i]; m /= n; for (let i = 0; i < n; i++) if (Math.abs(g[i] - p[i] - m) > 14) k++;
              eye.floor = eye.floor === undefined ? k : Math.min(k, eye.floor * .99 + k * .01 + .01);
              if (k > eye.floor * 2 + Math.max(4, n * .001)) { eye.moved = t0; eye.calm = 0; eye.dirty = true; if (!eye.busy) eye.busy = t0; } else if (t0 - eye.moved > 250) eye.busy = 0;
            }
          }
          const still = (eye.calm > 1 && t0 - (eye.moved || 0) >= 60) || (eye.busy && t0 - eye.busy > 1800), ago = t0 - eye.last;
          if (!eye.out && ((still && (eye.dirty || (eye.want && ago > (eye.slow ? 300 : 0)))) || (eye.dirty && ago > 90) || ago > 700)) {
            if (still) eye.dirty = false; const f = grab(c.x, c.y, c.w, c.h, c.dw, c.dh); eye.out = 'look'; eye.sent = eye.last = t0; tell({ type: 'frame', still: !!still, w: c.dw, h: c.dh, buf: f.buffer }, [f.buffer]);
          }
        }
      }
    } catch (e) { console.error(e); }
    next(Math.max(6, 32 - (performance.now() - t0)));
  }

  function drawWire() {
    const s = $('wire'), [w, h] = dims(), b = eye.b; if (!w || !b || !eye.on) { s.innerHTML = ''; return; }
    s.setAttribute('viewBox', `0 0 ${w} ${h}`); const I = (x, y) => V.toImg(b.H, b.L, x, y), at = (r, a) => I(...V.pol(r, a)).map(v => v.toFixed(1)).join(' '); let o = '';
    for (const r of b.G) o += `<path d="M${Array.from({ length: 60 }, (_, i) => at(r, i * 6)).join('L')}Z"/>`;
    for (let a = 9; a < 360; a += 18) o += `<path d="M${at(b.G[1], a)}L${at(b.G[5], a)}"/>`;
    o += `<path class="top" d="M${at(172, 0)}L${at(206, 0)}"/>`; const u = Math.max(w, h);
    if (eye.cal) V.ANCHORS.forEach((p, i) => { const [x, y] = I(...p); o += `<circle class="h" cx="${x}" cy="${y}" r="${u / 34}"/><circle cx="${x}" cy="${y}" r="${u / 400}" fill="#fff"/>`; });
    else { for (const p of live) { const [x, y] = I(p.x, p.y); o += `<circle class="d" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${u / 120}"/>`; } }
    s.innerHTML = o;
  }
  const wire = $('wire'), toVid = e => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(wire.getScreenCTM().inverse()); return [p.x, p.y]; };
  wire.addEventListener('pointerdown', e => {
    if (!eye.cal || !eye.b) return; const [x, y] = toVid(e), P = V.ANCHORS.map(p => V.toImg(eye.b.H, eye.b.L, ...p)); let b = 0; P.forEach((p, i) => { if (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(P[b][0] - x, P[b][1] - y)) b = i; });
    if (Math.hypot(P[b][0] - x, P[b][1] - y) > Math.max(...dims()) / 9) return; eye.drag = { P, b, dx: P[b][0] - x, dy: P[b][1] - y }; eye.held = true; wire.setPointerCapture(e.pointerId); moveDrag(e);
  });
  function moveDrag(e) {
    const g = eye.drag; if (!g) return; const [x, y] = toVid(e); g.P[g.b] = [x + g.dx, y + g.dy]; const H = V.homography(V.ANCHORS, g.P); if (H) { eye.b.H = H; eye.b.L = { ...eye.b.L, k: 0 }; drawWire(); }
    const l = $('loupe'), k = l.getContext('2d'), z = Math.max(...dims()) / 16, [a, b] = g.P[g.b]; l.hidden = false; k.fillStyle = '#000'; k.fillRect(0, 0, 264, 264); k.drawImage(video, a - z, b - z, 2 * z, 2 * z, 0, 0, 264, 264); k.strokeStyle = '#ff2e63'; k.lineWidth = 2; k.beginPath(); k.moveTo(132, 90); k.lineTo(132, 174); k.moveTo(90, 132); k.lineTo(174, 132); k.stroke();
  }
  wire.addEventListener('pointermove', moveDrag);
  /* na loslaten klikt de app de lijnen zelf op de draden */
  const endDrag = () => { if (!eye.drag) return; eye.drag = null; $('loupe').hidden = true; const [w, h] = dims(), k = eye.fk = Math.min(1, 1280 / Math.max(w, h)), W = Math.round(w * k), Hh = Math.round(h * k), d = grab(0, 0, w, h, W, Hh); eye.calId++; eye.spin = 0; tell({ type: 'find', id: eye.calId, w: W, h: Hh, buf: d.buffer, hint: V.reframe(eye.b.H, 0, 0, k) }, [d.buffer]); };
  wire.addEventListener('pointerup', endDrag); wire.addEventListener('pointercancel', endDrag);

  /* ---------- start ---------- */
  D.init(load().stats, S.refresh); drawSetup(); setTab('keys');
  window.__dart = { get st() { return st; }, eye, get live() { return live; }, get audio() { return { state: ac && ac.state, voiceState, hush: hush && !hush.paused }; }, get out() { return gain; }, get ac() { return ac; } };
}
