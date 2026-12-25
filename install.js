/* Installeren als app, delen en bijwerken. Alleen in de losse versie op een eigen webadres. */
(() => {
  const $ = id => document.getElementById(id), alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let ask = null;
  const card = (title, text, button, act) => { $('instT').textContent = title; $('instP').innerHTML = text; $('instB').hidden = !button; $('instB').textContent = button || ''; $('instB').onclick = act || null; $('inst').hidden = false; };
  const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 6.5 12 3l4 3.5M6 10H4v11h16V10h-2"/></svg>';
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; if (!alone) card('Zet deze app op je telefoon', 'Volledig scherm, eigen icoon, werkt ook zonder internet.', 'Installeer', async () => { ask.prompt(); const r = await ask.userChoice; if (r.outcome === 'accepted') $('inst').hidden = true; }); });
  addEventListener('appinstalled', () => { $('inst').hidden = true; });
  if (!alone && ios) card('Zet deze app op je telefoon', `Tik op Deel ${SHARE}, kies "Zet op beginscherm" en tik op Voeg toe. Open hem daarna via het icoon.`);
  /* delen met anderen */
  const url = location.href.split(/[?#]/)[0].replace(/index\.html$/, '');
  $('share').addEventListener('click', async () => {
    try { if (navigator.share) await navigator.share({ title: 'Dart scorebord', text: 'Darts scoren met je camera', url }); else { await navigator.clipboard.writeText(url); $('share').textContent = 'Link gekopieerd'; setTimeout(() => { $('share').textContent = 'Deel deze app'; }, 2500); } } catch { /* geannuleerd */ }
  });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  /* offline werken en bijwerken */
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller; let again = false;
  const fresh = w => card('Nieuwe versie klaar', 'Bijwerken duurt een seconde. Je statistieken blijven staan.', 'Werk bij', () => { again = true; w.postMessage('nu'); });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && again) location.reload(); });
  addEventListener('load', async () => {
    try {
      const r = await navigator.serviceWorker.register('sw.js'); if (r.waiting && had) fresh(r.waiting);
      r.addEventListener('updatefound', () => { const w = r.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) fresh(w); }); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
    } catch { /* zonder offline-kopie werkt de app ook */ }
  });
})();
