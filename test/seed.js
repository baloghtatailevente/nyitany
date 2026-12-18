'use strict';
// Tesztadat felvétele az API-n keresztül (reszponzív ellenőrzéshez).
const BASE = process.env.BASE || 'http://localhost:3998';
let COOKIE = '';
async function call(m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Nyitany': '1', ...(COOKIE ? { Cookie: COOKIE } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (sc.length) COOKIE = sc.map((s) => s.split(';')[0]).join('; ');
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(m + ' ' + p + ' → ' + r.status + ' ' + JSON.stringify(d));
  return d;
}
(async () => {
  await call('POST', '/api/login', { email: 'admin@example.hu', password: 'titkos-jelszo-1' });
  const ev = await call('POST', '/api/events', { name: 'Szalagavató bál 2026', date: '2026-12-20', venue: 'Városháza díszterme, Nagy Lajos király útja 12.', time: '18:00', cap: 120 });
  const eid = ev.id;
  const e = await call('GET', '/api/events/' + eid);
  const tts = e.tts.map((t) => t.id);
  const menu = ['Hagyományos', 'Vegetáriánus'];
  const first = ['Szabó', 'Kovács', 'Nagy', 'Tóth', 'Horváth', 'Varga', 'Kiss', 'Molnár', 'Németh', 'Farkas', 'Balogh', 'Papp'];
  const given = ['Eszter', 'Márk', 'Bence', 'Anna', 'Dóra', 'Levente', 'Zsófia', 'Gergő', 'Réka', 'Ádám'];
  let n = 0;
  for (let i = 0; i < 14; i++) {
    const size = 1 + (i % 4);
    const guests = [];
    for (let k = 0; k < size; k++) {
      const name = first[(i + k) % first.length] + ' ' + given[(i * 3 + k) % given.length];
      const a = { menu: menu[(i + k) % 2] };
      if (k === 0) { a.email = `vendeg${i}@example.hu`; a.tel = '+36 30 123 45' + String(10 + i); }
      guests.push({ name, ticketTypeId: tts[(i + k) % tts.length], answers: a });
      n++;
    }
    const r = await call('POST', `/api/events/${eid}/registrations`, { guests });
    if (i % 3 === 0) await call('POST', `/api/registrations/${r.id}/payments`, { amount: 10000, method: 'Átutalás' });
    if (i % 5 === 1) await call('POST', `/api/registrations/${r.id}/cancel`, {});
  }
  await call('POST', `/api/events/${eid}/autoseat`, {});
  // fájltár: egy mappa és néhány fájl (a reszponzív ellenőrzés így a kijelölést is látja)
  const dir = await call('POST', `/api/events/${eid}/folders`, { name: 'Zenék a nyitótánchoz' });
  for (const [name, folder] of [['Forgatókönyv – végleges változat 2026.txt', null], ['Ültetési terv.csv', null], ['Keringő.txt', dir.id]]) {
    const r = await fetch(`${BASE}/api/events/${eid}/files?name=${encodeURIComponent(name)}${folder ? '&folder=' + folder : ''}`, { method: 'POST', headers: { 'Content-Type': 'text/plain', 'X-Nyitany': '1', Cookie: COOKIE }, body: name });
    if (!r.ok) throw new Error('feltöltés: ' + r.status);
  }
  await call('POST', '/api/users', { name: 'Beléptető Bea', email: 'bea@example.hu', password: 'belepteto-jelszo', role: 'user' });
  console.log(JSON.stringify({ eid, slug: e.slug, guests: n }));
})();
